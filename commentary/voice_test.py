#!/usr/bin/env python3
"""Quick listen test of the two-person booth (no video): a short exchange between commentator A and B.

  python commentary/voice_test.py
  python commentary/voice_test.py --voice-a me.m4a --voice-b friend.m4a --pitch-b -4
Writes commentary/samples/voice_test.wav and plays it. Takes a few minutes and ~3 GB of memory.
"""
import argparse
import os
import subprocess
import sys

import numpy as np
import soundfile as sf

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import commentate as C  # noqa: E402

LINES = [
    ('A', "Welcome to my arena, folks! Two AI brains, one ring, no mercy!", 0.85),
    ('B', "And I'll tell you, Opus has been studying this opponent all week.", 0.4),
    ('A', "Big kick lands! RUST is wobbling, he's really hurt!", 0.9),
    ('B', "That's exactly what Fable was afraid of. You could see it coming.", 0.45),
    ('A', "And that is a KNOCKOUT! It's all over!", 1.0),
]

ap = argparse.ArgumentParser()
ap.add_argument('--voice-a'); ap.add_argument('--voice-b')
ap.add_argument('--pitch-a', type=float, default=C.SPEAKERS['A']['pitch'])
ap.add_argument('--pitch-b', type=float, default=C.SPEAKERS['B']['pitch'])
ap.add_argument('--no-play', action='store_true')
args = ap.parse_args()

os.makedirs(C.WORK_ROOT, exist_ok=True)
C.SPEAKERS['A'].update(pitch=args.pitch_a, ref=C.prepare_reference(args.voice_a, C.WORK_ROOT, 'A'))
C.SPEAKERS['B'].update(pitch=args.pitch_b, ref=C.prepare_reference(args.voice_b, C.WORK_ROOT, 'B'))
v = C.Voice(C.SPEAKERS, os.path.join(C.WORK_ROOT, 'tts_cache'))
parts = []
for spk, text, energy in LINES:
    print(f'  {spk} [{energy:.2f}] {text}', flush=True)
    clip = v.say(text, energy, spk)
    parts += [C.C._stereo(clip, C.SPEAKERS[spk]['pan']), np.zeros((int(C.SR * 0.35), 2), np.float32)]
out = os.path.join(C.HERE, 'samples', 'voice_test.wav')
os.makedirs(os.path.dirname(out), exist_ok=True)
sf.write(out, np.concatenate(parts), C.SR)
print(f'✅ {out}')
if not args.no_play:
    subprocess.run(['afplay', out])
