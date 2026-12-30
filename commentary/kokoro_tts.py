"""Fast TTS worker for commentate.py --fast. Runs in commentary/.kokoro-env (numpy 2 + onnxruntime),
kept apart from the Chatterbox env (numpy 1 + torch).

stdin: JSON list of {"text", "voice", "speed", "out"}; writes one 24 kHz mono WAV per job.
"""
import json
import os
import sys

import soundfile as sf
from kokoro_onnx import Kokoro

HERE = os.path.dirname(os.path.abspath(__file__))
jobs = json.load(sys.stdin)
k = Kokoro(os.path.join(HERE, 'models', 'kokoro-v1.0.onnx'), os.path.join(HERE, 'models', 'voices-v1.0.bin'))
for j in jobs:
    samples, sr = k.create(j['text'], voice=j['voice'], speed=float(j.get('speed', 1.0)), lang='en-us')
    sf.write(j['out'], samples, sr)
    print(f'      tts: {j["text"]}', flush=True)
