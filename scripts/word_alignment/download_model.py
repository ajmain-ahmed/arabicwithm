"""Fetch only the public Arabic alignment checkpoint, pinned to its resolved commit."""
import json
import os
from pathlib import Path

root = Path('artifacts/whisperx')
root.mkdir(parents=True, exist_ok=True)
os.environ['HF_HOME'] = str((root / 'hf-cache').resolve())
os.environ['HF_HUB_DISABLE_TELEMETRY'] = '1'
from huggingface_hub import HfApi, snapshot_download

model = 'jonatasgrosman/wav2vec2-large-xlsr-53-arabic'
revision = 'af46c2d8531b8dcbb5e23b952f739b372c2e5d2d'
info = HfApi().model_info(model, revision=revision)
files = {entry.rfilename for entry in info.siblings}
weights = 'model.safetensors' if 'model.safetensors' in files else 'pytorch_model.bin'
folder = snapshot_download(model, revision=info.sha, allow_patterns=[weights, 'config.json', 'preprocessor_config.json', 'tokenizer_config.json', 'special_tokens_map.json', 'vocab.json'], max_workers=2)
result = {'model': model, 'revision': info.sha, 'path': folder, 'weights': weights}
(root / 'model.json').write_text(json.dumps(result, indent=2), encoding='utf-8')
print(json.dumps(result))
