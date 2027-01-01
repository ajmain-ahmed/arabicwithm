# Local Arabic word alignment: investigation and pilot

Verified on 1 January 2027. This is a preparation/pilot report, not a production
highlighting rollout or a completed library backfill. No paid audio API,
production migration, transcript edit or production queue claim was made.

## Recommendation

Use **local WhisperX forced alignment of the existing Arabic text** as the
primary path. Do not run its transcription CLI over the library: that would
produce new text instead of preserving the reviewed transcripts. The prepared
worker calls `load_align_model` and `align`; it never calls `load_model` or
`transcribe`. It disables timing interpolation and rejects missing acoustic
word evidence. English glosses, dictionary metadata and translations remain
in their original records.

WhisperX is BSD-2-Clause; the public Arabic checkpoint is Apache-2.0.
Sources: [WhisperX package](https://pypi.org/project/whisperx/),
[Arabic checkpoint](https://huggingface.co/jonatasgrosman/wav2vec2-large-xlsr-53-arabic).

## This Windows computer

| Item | Verified result |
| --- | --- |
| OS | Windows 11 Home, 64 bit |
| CPU | Intel i5-12400F, 6 cores / 12 threads |
| RAM | 15.9 GiB |
| GPU | RTX 4060 Ti, 8,188 MiB VRAM |
| NVIDIA driver | 616.64 |
| Initial free C: storage | 275.3 GiB |
| Python | 3.10 available; default 3.14 must not be used for this install |
| Native Windows CUDA | Tested successfully with PyTorch 2.8.0+cu128 |
| WhisperX | 3.8.6 alignment module imported; real GPU pilot completed |

The environment is isolated in `artifacts/whisperx/venv`; neither system Python
nor the website's Node dependencies were changed. WSL is not required for the
tested path. The CUDA PyTorch wheels worked with the existing driver; no global
CUDA Toolkit or driver installation was performed. Full WhisperX ASR has
additional setup requirements; this pilot uses only its alignment module.
Reserve roughly 15–25 GB for tools/model/download caches, plus retained audio.

The pinned release requires Python >=3.10 and <3.14. Use the stable release,
not the current development/pre-release branch.
[Package requirements](https://raw.githubusercontent.com/m-bain/whisperX/v3.8.6/pyproject.toml).

## Arabic MSA and dialect suitability

WhisperX has an `ar` alignment model:
`jonatasgrosman/wav2vec2-large-xlsr-53-arabic`. Its model card describes training
on Common Voice 6.1 and Arabic Speech Corpus and expects 16 kHz speech. Arabic
language support is established; equal accuracy across Egyptian, Levantine,
Gulf and Maghrebi speech is **not** established by that model card.
[Default model mapping](https://raw.githubusercontent.com/m-bain/whisperX/v3.8.6/whisperx/alignment.py),
[model training information](https://huggingface.co/jonatasgrosman/wav2vec2-large-xlsr-53-arabic).

MSA and each relevant dialect require separate listening/boundary tests. The
pilot is Arabic conversational speech, not an independently labelled dialect
benchmark. Code switching, overlapping speakers, expressive dubbing and sound
effects need their own checks. Unsupported characters and incomplete/mismatched
word outputs remain failures/review, never invented timings.

The worker removes diacritics/tatweel/punctuation only in a temporary alignment
view. Its saved word strings retain the exact original Arabic. It permits
overlapping caption display windows while requiring actual word intervals to
remain ordered and non-overlapping. Missing word endpoints are rejected;
`interpolate_method='ignore'` prevents WhisperX from filling missing times.
[Interpolation behaviour](https://raw.githubusercontent.com/m-bain/whisperX/v3.8.6/whisperx/utils.py).

## Catalogue and audio audit

The owner confirmed permission for **all** Watch/Explore sources in this
conversation. That confirmation is recorded separately from technical access.
It does not make a removed/private/403 media endpoint accessible.

| Inventory | Result |
| --- | ---: |
| Watch episodes | 140 |
| Watch representations in the existing queue | 133 |
| Ready library representations in the queue | 194 |
| Queue rows | 327 pending; 0 succeeded/review/failed/processing/stale |
| Distinct media/text revisions | 221 |
| Duplicate representations that can share an alignment | 106 |
| Public metadata available | 220 / 221 videos |
| Audio endpoints answering HTTP 200 to HEAD | 208 |
| Audio endpoints answering HTTP 403 | 12 |
| Metadata unavailable | 1 (`MWyALW90kuY`) |
| Advertised Arabic caption tracks | 173 |
| Known durations after metadata audit | 220 videos, 25.6939 hours |

HEAD checks download no audio body. They establish endpoint/header access, not
that an entire media file has been decoded successfully. A HEAD refusal alone
does not prove that an ordinary GET would fail; those 12 endpoints need further
validation. Actual audio decoding was tested on one 30-second excerpt. Prefer
private originals or owner-authorised exports when fetching fails; no access
challenge was bypassed.
All 221 inventory rows are in the ignored local `artifacts/whisperx/` reports.

The database has no video-audio asset table or audio URL fields for these video
records. The only stored audio objects found were 58 audiobook MP3s; none
matched a queued video ID. Featured `storage_path` values are artwork. Those
audiobooks are not substitutes for a video's original speech.

Seven Watch entries are outside the current queue: two have empty transcripts,
three use TikTok, one uses Instagram, and one has no video source. The existing
queue's media key is YouTube-specific. Non-YouTube source registration and a
usable provider playback clock require additional work before universal rollout.
Keep those entries on their existing segment-level behaviour.

## Existing captions

Read-only JSON checks found no stored usable word intervals in 140 episode
transcripts, 195 raw/canonical/provider transcript records, or 14,088 stored
segments. This does not mean remote caption tracks lack word starts.

Two live Arabic JSON3 auto-caption tracks were inspected:

| Video | Caption word pieces | Explicit word offsets | Explicit word ends |
| --- | ---: | ---: | ---: |
| `3S3cFw0hvLs` | 6,090 | 4,959 | 0 |
| `F-TBX4m7Omw` | 11,254 | 9,381 | 0 |

These are useful real word-start cues. Taking the next word's start as the
previous word's end would conceal silence, so they are not complete reliable
intervals. Within the inspected sample windows, ordered matching recovered all
41 original words for the first source, but only 27 of 37 for the second.
Do not overwrite curated text with auto captions or transplant timing by guess.

## OpenAI alternative

The deployed `transcript-library` Edge Function references `OPENAI_API_KEY` and
the Responses endpoint for text enrichment. It does not implement the audio
transcriptions endpoint. The local `.env.local` has no OpenAI key. Deployed
secret values/presence and audio-endpoint permissions were not read or tested.

An existing OpenAI project could be configured separately for audio uploads,
subject to its key permissions and billing. Text enrichment alone cannot derive
acoustic word boundaries. No OpenAI inference request was made in this audit.

Current official docs support word timestamps through legacy `whisper-1` with
`verbose_json` and `timestamp_granularities=['word']`. They list it as deprecated
with shutdown on **26 February 2027**. Its $0.006/minute charge would be about
**$9.25** for the currently known 25.6939 hours, before retries and missing media.
Those are ASR timings for generated text, not guaranteed alignment to AWM's
unchanged transcript. The recommended `gpt-transcribe` workflow does not support
that word-timestamp parameter. It is not a drop-in forced-alignment replacement.
[Audio guide](https://developers.openai.com/api/docs/guides/speech-to-text),
[Whisper pricing](https://developers.openai.com/api/docs/models/whisper-1).

## Installation/configuration steps

These steps describe the setup already tested here. Run PowerShell from the
repository root. Activation scripts and execution-policy changes are unnecessary.

1. Check `py -0p` and `nvidia-smi`; choose the installed Python 3.10.
2. Create an isolated environment and install the pinned GPU wheels:

   ```powershell
   py -3.10 -m venv artifacts/whisperx/venv
   $alignmentPython = Join-Path (Get-Location) 'artifacts/whisperx/venv/Scripts/python.exe'
   & $alignmentPython -m pip install --only-binary=:all: 'torch==2.8.0+cu128' 'torchaudio==2.8.0+cu128' --index-url https://download.pytorch.org/whl/cu128 --extra-index-url https://pypi.org/simple
   & $alignmentPython -m pip install -r scripts/word_alignment/requirements-windows.txt
   & $alignmentPython -m pip check
   & $alignmentPython -c "import torch; print(torch.cuda.is_available()); print(torch.cuda.get_device_name(0))"
   ```

   The PyPI dependency index is needed: a PyTorch-only index lacked a required
   dependency during the first setup attempt. Initial wheel unpacking can take
   several minutes; wait for installation to finish before testing imports.

3. Configure the portable decoder for this PowerShell process only:

   ```powershell
   & $alignmentPython -c "import imageio_ffmpeg,pathlib,shutil; p=pathlib.Path('artifacts/whisperx/tools'); p.mkdir(parents=True,exist_ok=True); shutil.copy2(imageio_ffmpeg.get_ffmpeg_exe(),p/'ffmpeg.exe')"
   $env:PATH = (Resolve-Path artifacts/whisperx/tools).Path + ';' + $env:PATH
   ```

4. Download the public Arabic model once:

   ```powershell
   & $alignmentPython scripts/word_alignment/download_model.py
   $alignmentModel = Get-Content artifacts/whisperx/model.json -Raw | ConvertFrom-Json
   ```

   The downloader pins commit `af46c2d8531b8dcbb5e23b952f739b372c2e5d2d`.
   No Hugging Face token, gated diarization model or OpenAI key is required.
   `model.json` records the exact checkpoint path/revision. Model updates should
   be deliberate and tested; ordinary reruns must not silently upgrade it.

5. Supply an authorised local speech file and exact video-time offset. Prefer
   original owner files; do not use generated speech as an alignment substitute.
   For an owner-provided recording, a bounded WAV excerpt can be made with:

   ```powershell
   & artifacts/whisperx/tools/ffmpeg.exe -ss 600 -i 'C:/authorised/source.mp4' -t 30 -vn -ac 1 -ar 16000 -acodec pcm_s16le artifacts/whisperx/source.wav
   ```

6. Export intact original captions without claiming jobs or changing data:

   ```powershell
   node --env-file=.env.local scripts/prepare-word-alignment.mts --kind=transcript --id=ff20fada-815b-4ddf-8716-98fd97f7eb31 --start=600 --end=630 --audio=artifacts/whisperx/source.wav --output=artifacts/whisperx/sample.json
   ```

   Use the actual source ID and interval. `--kind=episode` supports Watch.
   The existing server-only Supabase URL/key are needed only for this read-only
   exporter; the Python aligner itself has no database credential requirement.
   Do not place service keys in browser variables or commit them.

7. Inspect, then explicitly run a bounded offline pilot:

   ```powershell
   & $alignmentPython scripts/word_alignment/whisperx_worker.py --manifest artifacts/whisperx/sample.json
   $env:HF_HUB_OFFLINE = '1'
   $env:HF_HUB_DISABLE_TELEMETRY = '1'
   & $alignmentPython scripts/word_alignment/whisperx_worker.py --manifest artifacts/whisperx/sample.json --run --limit 1 --model $alignmentModel.path --model-revision $alignmentModel.revision
   ```

   Default is dry-run. The pilot tool permits at most three sources per invocation.
   It has no paid adapter or production writer. Output is `review`, never an
   automatic claim of reliable/succeeded production alignment.

8. Review the local audio/boundary sheet, then request approval for any full
   backfill and any necessary production schema changes. Do not enable the
   older paid-provider draft worker. Keep heavy GPU inference off Cloudflare
   Workers and Supabase Edge Functions; a trusted local process can later use
   the existing private queue after rollout prerequisites are satisfied.

## Pilot and accuracy evidence

One real 30-second Arabic speech excerpt produced **41 ordered word intervals**
from seven unchanged original captions. Alignment computation took **0.769 s**
on the RTX 4060 Ti; loading packages/model, downloading and decoding are excluded.
There were nine inter-word gaps greater than 100 ms. Original word strings and
all production content stayed unchanged. A repeated run returned `reused` and
did not repeat alignment. A second video's audio fetch timed out; it was not
aligned, and no workaround was attempted.

Mean/minimum CTC scores were 0.746 / 0.301. These are not word-boundary accuracy
percentages. No manually labelled boundary truth is available, so median/p95
timing error and dialect accuracy remain **unmeasured**. The local review page
and CSV in `artifacts/whisperx/` are ready for human assessment.

Before bulk processing, evaluate at least: clear MSA, the actual dialects used,
fast dialogue, pauses/overlaps and a speech-only Watch sample. Check onset and
end offsets against manual boundaries; seeking, pause/buffering, replay and
0.75x/1.5x playback must leave the same word active at the same media time.
Reject low-quality/unmatchable segments and retain normal segment playback.
Do not set a confidence cutoff until it is calibrated against those samples.

## Processing time and cost

The 220 measured video durations total 25.6939 hours; one source remains unknown.
The pilot's warm compute factor is 0.02564 (about 39x real time), which would
imply about 40 minutes of computation if the entire library behaved identically.
That is an extrapolation from one short sample, **not** a full-library benchmark.

For scheduling, allow roughly **1.3–6.4 GPU-hours** at 0.05–0.25 real-time factor,
plus downloads, decoding, retries, cold loading and human review. Longer or
difficult speech may exceed that planning range. The blocked media and dialect
pilot still need resolution before committing to a complete-library schedule.
Local provider fees are **$0**; electricity/storage/internet still have their
ordinary costs. For example, 150–250 W over that compute range is about
0.2–1.6 kWh, multiplied by the user's actual tariff. No cloud GPU was provisioned.

## Storage, resumability and remaining production work

The local timing cache includes video ID, exact text revision, audio SHA-256,
model commit, package and pipeline versions. Identical Watch/library sources
share an artifact. Changed audio/text/model invalidates it. Atomic per-window
checkpoints resume interrupted work without repeating completed alignment;
completed source files avoid rerunning the same unchanged audio. Failures retain
their reason and resolve on a successful retry. Cached results remain review-only.

The approved service-only queue already exists in production and remains at 327
pending. RLS is enabled; anonymous read and ordinary-user claim access are denied.
The copied migration is its **existing approved baseline**, recorded remotely as
version `20261231174650`, not a new migration to apply. Do not blindly run
`supabase db push` against the differently named source file.

The existing queue deduplicates video/text revisions. A reviewed audio-asset
registry/invalidation contract, worker lease/heartbeat handling for long jobs,
review/publish integration and non-YouTube media support remain production work.
Local audio hashing does not by itself detect an upstream YouTube edit from the
website. Any required production migration must be supplied separately for
explicit approval; none was applied during this investigation.

The shared highlight renderer, persisted preference, validated word intervals
and guarded server overlay have been brought forward for preparation and tested.
They are not newly wired into or deployed over the current production players.
The prior draft's full-page integrations remain available for a reviewed merge
after acoustic QA, preserving the newer compact Settings/text-size changes.
