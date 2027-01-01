"""Local, sample-only alignment of existing Arabic text. Never edits source data.

Dry-run is the default. --run is bounded to at most three manifest entries.
No paid endpoint, YouTube downloader, database credentials or production writer.
"""
import argparse
import hashlib
import importlib.metadata
import json
import math
import re
import time
import unicodedata
from pathlib import Path

PIPELINE_VERSION = 'awm-whisperx-ar-v1'
MARKS = re.compile(r'[\u0640\u064b-\u065f\u0670\u06d6-\u06ed]')


def speech_form(text):
    return ''.join(c for c in MARKS.sub('', unicodedata.normalize('NFKC', text)) if c.isalpha() or c.isnumeric()).lower()


def slots(text):
    return [m.group() for m in re.finditer(r'\S+', text) if speech_form(m.group())]


def digest_file(path):
    value = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            value.update(chunk)
    return value.hexdigest()


def source_revision(source):
    text = re.sub(r'\s+', ' ', ' '.join(s['text'] for s in source['segments'])).strip()
    return hashlib.md5((source['youtube_id'] + '\n' + text).encode()).hexdigest()


def cache_key(source, audio_sha256, model_revision):
    # Reuse identical media/text across Watch/library representations. Original
    # text remains part of the identity, including its diacritics and word order.
    value = [PIPELINE_VERSION, source['youtube_id'], source_revision(source), audio_sha256, model_revision, 'whisperx-3.8.6']
    return hashlib.sha256(json.dumps(value, ensure_ascii=False).encode()).hexdigest()


def validate_source(source):
    if not re.fullmatch(r'[A-Za-z0-9_-]{11}', source.get('youtube_id', '')):
        raise ValueError('invalid_video_id')
    if source.get('authorised') is not True or not source.get('permission_reference'):
        raise ValueError('audio_permission_missing')
    if source.get('language') != 'ar':
        raise ValueError('unsupported_language_for_this_pilot')
    if not source.get('segments') or any(not isinstance(s.get('text'), str) for s in source['segments']):
        raise ValueError('original_text_missing')
    if source_revision(source) != source.get('source_revision'):
        raise ValueError('source_revision_mismatch')


def validate_words(original, actual, start, end):
    expected = slots(original)
    if len(expected) != len(actual):
        raise ValueError('alignment_word_count_mismatch')
    result, previous = [], start
    for raw, aligned in zip(expected, actual):
        if speech_form(raw) != speech_form(aligned.get('word', '')):
            raise ValueError('alignment_text_mismatch')
        begin, finish, score = aligned.get('start'), aligned.get('end'), aligned.get('score')
        if any(not isinstance(v, (float, int)) or isinstance(v, bool) or not math.isfinite(v) for v in [begin, finish, score]):
            raise ValueError('missing_acoustic_evidence')
        if begin < previous or finish <= begin or finish > end + .001 or not 0 <= score <= 1:
            raise ValueError('invalid_acoustic_interval')
        # Keep EXACT original strings. Normalisation is only a working view.
        result.append({'text': raw, 'start': begin, 'end': finish, 'score': score})
        previous = finish
    return result


def atomic_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix('.tmp')
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False), encoding='utf-8')
    temporary.replace(path)


def execute_source(source, audio_path, output, model, metadata, whisperx, audio, model_revision):
    validate_source(source)
    audio_hash = digest_file(audio_path)
    if source.get('audio_sha256') and source['audio_sha256'] != audio_hash:
        raise ValueError('audio_fingerprint_mismatch')
    key = cache_key(source, audio_hash, model_revision)
    destination = output / (key + '.json')
    if destination.exists():
        existing = json.loads(destination.read_text(encoding='utf-8'))
        if existing.get('cache_key') == key and existing.get('status') == 'review':
            return {'state': 'reused', 'cache_key': key, 'file': str(destination)}
    offset = source.get('audio_offset_seconds', 0)
    if not isinstance(offset, (int, float)) or not math.isfinite(offset) or offset < 0:
        raise ValueError('invalid_audio_offset')
    duration = len(audio) / 16000
    words, previous_start, previous_acoustic_end = [], offset, offset
    reused_segments = 0
    started = time.perf_counter()
    for segment in source['segments']:
        start, end = segment.get('start'), segment.get('end')
        if end is None:
            raise ValueError('segment_end_unavailable')
        if any(not isinstance(v, (int, float)) or not math.isfinite(v) for v in [start, end]):
            raise ValueError('invalid_segment_window')
        if start < previous_start or end <= start or end > offset + duration + .001 or end - start > 45:
            raise ValueError('invalid_or_overlong_segment_window')
        original_words = slots(segment['text'])
        if not original_words:
            previous_start = start
            continue
        forms = [speech_form(word) for word in original_words]
        # Reject unsupported alphabet/digits instead of letting wildcard or
        # interpolated timestamps masquerade as reliable acoustic evidence.
        if any(c not in metadata['dictionary'] for word in forms for c in word):
            raise ValueError('unsupported_alignment_characters')
        window_key = hashlib.sha256(json.dumps([segment['position'], segment['text'], start, end], ensure_ascii=False).encode()).hexdigest()
        checkpoint = output / (key + '.parts') / (window_key + '.json')
        if checkpoint.exists():
            saved = json.loads(checkpoint.read_text(encoding='utf-8'))
            if saved.get('window_key') != window_key:
                raise ValueError('invalid_checkpoint')
            shifted = [{**word, 'word': word['text']} for word in saved['words']]
            reused_segments += 1
        else:
            working = [{'start': start-offset, 'end': end-offset, 'text': ' '.join(forms)}]
            result = whisperx.align(working, model, metadata, audio, metadata['device'], interpolate_method='ignore', return_char_alignments=True)
            aligned = result.get('word_segments', [])
            shifted = [{**word, **{name: word[name]+offset for name in ['start', 'end'] if isinstance(word.get(name), (int, float))}} for word in aligned]
        # Rolling captions can have overlapping display windows. Actual aligned
        # words must still remain ordered and non-overlapping across captions.
        validated = validate_words(segment['text'], shifted, max(start, previous_acoustic_end), end)
        if not checkpoint.exists():
            atomic_json(checkpoint, {'window_key': window_key, 'words': validated, 'status': 'review'})
        words.extend({**word, 'segment_position': segment['position']} for word in validated)
        previous_start, previous_acoustic_end = start, validated[-1]['end']
    seconds = time.perf_counter() - started
    payload = {'status': 'review', 'cache_key': key, 'source_revision': source_revision(source), 'audio_sha256': audio_hash, 'model_revision': model_revision, 'pipeline': PIPELINE_VERSION, 'provider': 'whisperx-3.8.6', 'language': 'ar', 'audio_seconds': duration, 'processing_seconds': seconds, 'reused_segments': reused_segments, 'words': words, 'review_required': 'Acoustic review is required before publishing. CTC scores are not calibrated boundary-accuracy probabilities.'}
    atomic_json(destination, payload)
    return {'state': 'review', 'cache_key': key, 'file': str(destination), 'words': len(words), 'processing_seconds': seconds, 'audio_seconds': duration}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--manifest', required=True, type=Path)
    parser.add_argument('--output', type=Path, default=Path('artifacts/whisperx/results'))
    parser.add_argument('--limit', type=int, choices=range(1, 4), default=1)
    parser.add_argument('--run', action='store_true')
    parser.add_argument('--model', type=Path, help='Downloaded, pinned local Arabic model snapshot')
    parser.add_argument('--model-revision', help='Exact 40-character Hugging Face commit of the snapshot')
    parser.add_argument('--device', choices=['cuda', 'cpu'], default='cuda')
    args = parser.parse_args()
    manifest = json.loads(args.manifest.read_text(encoding='utf-8-sig'))
    sources = manifest['sources'][:args.limit]
    if not args.run:
        print(json.dumps({'state': 'dry_run', 'selected': len(sources), 'audio_present': sum(bool(s.get('audio_path')) and Path(s['audio_path']).is_file() for s in sources), 'production_writes': False, 'provider_calls': 0}))
        return
    if not args.model or not args.model.is_dir() or not re.fullmatch(r'[a-f0-9]{40}', args.model_revision or ''):
        raise ValueError('pinned_local_model_snapshot_required')
    import torch
    import whisperx
    if importlib.metadata.version('whisperx') != '3.8.6':
        raise ValueError('unexpected_whisperx_version')
    if args.device == 'cuda' and not torch.cuda.is_available():
        raise ValueError('cuda_unavailable')
    model, metadata = whisperx.load_align_model('ar', args.device, model_name=str(args.model.resolve()), model_cache_only=True)
    metadata['device'] = args.device
    for source in sources:
        identity = {'source_kind': source.get('source_kind'), 'source_id': source.get('source_id')}
        try:
            validate_source(source)
            audio_path = Path(source.get('audio_path', ''))
            if not audio_path.is_file():
                raise ValueError('source_audio_unavailable')
            audio = whisperx.load_audio(str(audio_path))
            result = execute_source(source, audio_path, args.output, model, metadata, whisperx, audio, args.model_revision)
            failure_key = hashlib.sha256(json.dumps(identity, sort_keys=True).encode()).hexdigest()
            failure_path = args.output / (failure_key + '.failure.json')
            if failure_path.exists():
                previous_failure = json.loads(failure_path.read_text(encoding='utf-8'))
                atomic_json(failure_path, {**previous_failure, 'state': 'resolved', 'resolution': result['state'], 'cache_key': result['cache_key']})
            print(json.dumps({**identity, **result}), flush=True)
        except Exception as error:
            # Keep failures resumable; don't erase a completed cached result.
            record = {**identity, 'state': 'failed', 'code': str(error) if isinstance(error, ValueError) else type(error).__name__}
            failure_key = hashlib.sha256(json.dumps(identity, sort_keys=True).encode()).hexdigest()
            atomic_json(args.output / (failure_key + '.failure.json'), record)
            print(json.dumps(record), flush=True)


if __name__ == '__main__':
    main()
