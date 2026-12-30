"""Procedural stadium crowd + fight sound effects.

Everything here is synthesized, so the pipeline works with no downloads. Drop real
recordings into commentary/assets/crowd/ to replace any sound (see README.md):
  bed*.wav  cheer*.wav  roar*.wav  ooh*.wav  gasp*.wav  boo*.wav  applause*.wav
"""
import glob
import os
import random

import numpy as np
from scipy import signal

SR = 48000
ASSET_DIR = os.path.join(os.path.dirname(__file__), 'assets', 'crowd')
rng = np.random.default_rng()


# ---------- helpers ----------
def _t(dur):
    return np.arange(int(dur * SR)) / SR


def _bp(x, lo, hi, order=2):
    sos = signal.butter(order, [lo, min(hi, SR / 2 - 100)], btype='band', fs=SR, output='sos')
    return signal.sosfilt(sos, x)


def _lp(x, f, order=2):
    return signal.sosfilt(signal.butter(order, f, btype='low', fs=SR, output='sos'), x)


def _hp(x, f, order=2):
    return signal.sosfilt(signal.butter(order, f, btype='high', fs=SR, output='sos'), x)


def _pink(n):
    w = rng.standard_normal(n)
    b = [0.049922035, -0.095993537, 0.050612699, -0.004408786]
    a = [1, -2.494956002, 2.017265875, -0.522189400]
    return signal.lfilter(b, a, w)


def _smooth_rand(n, rate_hz, lo=0.0, hi=1.0):
    """Slowly wandering random envelope."""
    k = max(2, int(n / SR * rate_hz) + 2)
    pts = rng.uniform(lo, hi, k)
    return np.interp(np.linspace(0, k - 1, n), np.arange(k), pts)


def _norm(x, peak=1.0):
    m = np.max(np.abs(x)) or 1.0
    return x / m * peak


def _env(n, attack, release, sustain_level=1.0):
    a = int(attack * SR); r = int(release * SR)
    e = np.ones(n) * sustain_level
    if a: e[:a] = np.linspace(0, 1, a) ** 1.5 * sustain_level
    if r: e[-r:] *= np.linspace(1, 0, r) ** 2
    return e


def _stereo(mono, pan=0.0):
    l = np.cos((pan + 1) * np.pi / 4); r = np.sin((pan + 1) * np.pi / 4)
    return np.stack([mono * l, mono * r], 1)


def reverb(st, decay=1.4, wet=0.35, predelay=0.02):
    """Cheap stadium reverb: convolve with decaying stereo noise."""
    n = int(decay * SR)
    t = np.arange(n) / SR
    ir = rng.standard_normal((n, 2)) * np.exp(-t * 6.9 / decay)[:, None]
    ir = _lp(ir.T, 5000).T
    ir[: int(predelay * SR)] = 0
    ir /= np.sqrt((ir ** 2).sum(0))
    wetsig = np.stack([signal.fftconvolve(st[:, c], ir[:, c])[: len(st)] for c in range(2)], 1)
    return st * (1 - wet) + wetsig * wet * 1.2


def _formant_voice(dur, f0, f0_end, vowel, jitter=0.03):
    """One crowd 'voice': a sawtooth glottal source through vowel formants."""
    formants = {
        'ah': [(730, 1.0), (1090, 0.5), (2440, 0.25)],
        'oo': [(320, 1.0), (800, 0.35), (2240, 0.1)],
        'eh': [(530, 1.0), (1840, 0.5), (2480, 0.25)],
        'oh': [(500, 1.0), (850, 0.45), (2600, 0.15)],
        'ee': [(280, 1.0), (2250, 0.45), (2900, 0.25)],
    }[vowel]
    n = int(dur * SR)
    f = np.linspace(f0, f0_end, n) * (1 + jitter * _smooth_rand(n, 6, -1, 1))
    ph = np.cumsum(f / SR)
    src = 2 * (ph % 1) - 1 + 0.15 * rng.standard_normal(n)
    out = sum(g * _bp(src, fc * 0.85, fc * 1.15) for fc, g in formants)
    return out


def _from_assets(kind, dur=None):
    files = glob.glob(os.path.join(ASSET_DIR, f'{kind}*.wav'))
    if not files:
        return None
    import soundfile as sf
    x, sr = sf.read(random.choice(files), always_2d=True)
    if sr != SR:
        from scipy.signal import resample_poly
        x = resample_poly(x, SR, sr, axis=0)
    if x.shape[1] == 1:
        x = np.repeat(x, 2, 1)
    x = x[:, :2]
    if dur:
        n = int(dur * SR)
        if len(x) < n:  # loop with crossfade
            reps = int(np.ceil(n / len(x))) + 1
            x = np.concatenate([x] * reps)
        x = x[:n] * _env(n, 0.3, 0.8)[:, None]
    return _norm(x, 0.9)


# ---------- crowd ----------
def bed(dur):
    """Continuous stadium murmur, stereo."""
    a = _from_assets('bed', dur)
    if a is not None:
        return a
    n = int(dur * SR)
    out = np.zeros((n, 2))
    for _ in range(36):  # many distant chattering talkers
        c = rng.uniform(350, 2600)
        v = _bp(_pink(n), c * 0.8, c * 1.25) * _smooth_rand(n, rng.uniform(1.5, 4), 0, 1) ** 2
        out += _stereo(v, rng.uniform(-0.9, 0.9))
    for _ in range(10):  # murmured vowels
        seg = _formant_voice(dur, rng.uniform(100, 230), rng.uniform(100, 230),
                             random.choice(['ah', 'eh', 'oh']), 0.08)
        out += _stereo(seg * _smooth_rand(n, 3, 0, 1) ** 3 * 0.3, rng.uniform(-0.8, 0.8))
    out += _stereo(_lp(_pink(n), 250) * 0.6, 0)  # room rumble
    out = _hp(out.T, 120).T
    return _norm(reverb(out, 1.6, 0.45), 0.5)


def cheer(dur=2.5, intensity=1.0, whistles=True, claps=True, vowel_mix=('ah', 'eh', 'oh')):
    a = _from_assets('roar' if intensity > 1.2 else 'cheer', dur)
    if a is not None:
        return a * min(1.0, intensity)
    n = int(dur * SR)
    out = np.zeros((n, 2))
    body = _bp(_pink(n), 300, 5000) * _env(n, 0.12, dur * 0.6)
    out += _stereo(body, 0) * 0.8
    for _ in range(int(28 * intensity) + 10):  # yelling voices with rising pitch
        on = rng.uniform(0, 0.35)
        d = max(0.3, dur - on - rng.uniform(0, 0.8))
        f0 = rng.uniform(140, 420)
        v = _formant_voice(d, f0, f0 * rng.uniform(1.05, 1.4), random.choice(vowel_mix), 0.05)
        v *= _env(len(v), rng.uniform(0.05, 0.25), d * 0.6)
        seg = np.zeros(n); i = int(on * SR); seg[i:i + len(v)] = v[: n - i]
        out += _stereo(seg * rng.uniform(0.2, 0.6), rng.uniform(-0.9, 0.9))
    if whistles:
        for _ in range(int(3 * intensity) + 1):
            on = rng.uniform(0, dur * 0.5); d = rng.uniform(0.4, 1.0)
            tt = _t(d); f = rng.uniform(2200, 3400)
            w = np.sin(2 * np.pi * np.cumsum(f * (1 + 0.04 * np.sin(2 * np.pi * 6 * tt) + 0.1 * tt)) / SR)
            w *= _env(len(w), 0.04, 0.2) * 0.25
            seg = np.zeros(n); i = int(on * SR); seg[i:i + len(w)] = w[: n - i]
            out += _stereo(seg, rng.uniform(-0.7, 0.7))
    if claps:
        out += applause(dur, density=60 * intensity) * 0.6
    out = _hp(out.T, 140).T
    return _norm(reverb(out, 1.5, 0.35), 0.9 * min(1.0, intensity))


def applause(dur=3.0, density=80):
    a = _from_assets('applause', dur)
    if a is not None:
        return a
    n = int(dur * SR)
    out = np.zeros((n, 2))
    nclaps = int(density * dur)
    clap = _bp(rng.standard_normal(int(0.012 * SR)), 900, 4500) * np.exp(-np.linspace(0, 8, int(0.012 * SR)))
    for _ in range(nclaps):
        i = int(rng.uniform(0, n - len(clap)))
        g = rng.uniform(0.2, 1.0); p = rng.uniform(-1, 1)
        out[i:i + len(clap)] += _stereo(clap * g, p)
    out *= _env(n, 0.1, min(1.2, dur * 0.5))[:, None]
    return _norm(out, 0.7)


def ooh(dur=1.4):
    a = _from_assets('ooh', dur)
    if a is not None:
        return a
    n = int(dur * SR)
    out = np.zeros((n, 2))
    for _ in range(34):
        on = rng.uniform(0, 0.12)
        f0 = rng.uniform(110, 300)
        v = _formant_voice(dur - on, f0 * 1.06, f0 * 0.82, random.choice(['oo', 'oo', 'oh']), 0.03)
        v *= _env(len(v), 0.15, (dur - on) * 0.6)
        seg = np.zeros(n); i = int(on * SR); m = min(len(v), n - i); seg[i:i + m] = v[:m]
        out += _stereo(seg * rng.uniform(0.3, 0.7), rng.uniform(-0.9, 0.9))
    out = _hp(out.T, 100).T
    return _norm(reverb(out, 1.5, 0.4), 0.8)


def gasp(dur=0.9):
    a = _from_assets('gasp', dur)
    if a is not None:
        return a
    n = int(dur * SR)
    out = np.zeros((n, 2))
    for _ in range(20):
        on = rng.uniform(0, 0.08)
        b = _bp(rng.standard_normal(n), rng.uniform(900, 1800), rng.uniform(2500, 5500))
        e = np.zeros(n); i = int(on * SR); m = n - i
        e[i:] = np.concatenate([np.linspace(0, 1, int(m * 0.25)) ** 0.7, np.exp(-np.linspace(0, 5, m - int(m * 0.25)))])
        out += _stereo(b * e * rng.uniform(0.3, 1), rng.uniform(-0.9, 0.9))
    return _norm(reverb(out, 1.2, 0.4), 0.6)


def boo(dur=1.8):
    a = _from_assets('boo', dur)
    if a is not None:
        return a
    n = int(dur * SR)
    out = np.zeros((n, 2))
    for _ in range(30):
        f0 = rng.uniform(90, 200)
        v = _formant_voice(dur, f0, f0 * 0.95, 'oo', 0.04) * _env(n, 0.25, dur * 0.5)
        out += _stereo(v * rng.uniform(0.3, 0.7), rng.uniform(-0.9, 0.9))
    return _norm(reverb(_hp(out.T, 90).T, 1.5, 0.4), 0.7)


def laugh(dur=1.6):
    n = int(dur * SR)
    out = np.zeros((n, 2))
    for _ in range(18):
        f0 = rng.uniform(150, 350); rate = rng.uniform(4.5, 6.5)
        v = _formant_voice(dur, f0, f0 * 0.9, random.choice(['ah', 'eh']), 0.04)
        pulses = (0.5 + 0.5 * np.sin(2 * np.pi * rate * _t(dur) + rng.uniform(0, 6))) ** 3
        out += _stereo(v * pulses * _env(n, 0.05, dur * 0.6) * rng.uniform(0.3, 0.7), rng.uniform(-0.9, 0.9))
    return _norm(reverb(out, 1.3, 0.35), 0.6)


CROWD = {
    'cheer': lambda: cheer(2.4, 1.0),
    'smallcheer': lambda: cheer(1.7, 0.65, whistles=False),
    'roar': lambda: cheer(4.0, 1.6),
    'ooh': lambda: ooh(1.5),
    'gasp': lambda: gasp(0.9),
    'boo': lambda: boo(1.8),
    'laugh': lambda: laugh(1.6),
    'applause': lambda: applause(3.0),
}


# ---------- fight SFX ----------
def impact(heavy=False):
    d = 0.35 if heavy else 0.22
    tt = _t(d)
    f = np.linspace(140 if heavy else 180, 40, len(tt))
    thump = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt * (9 if heavy else 14))
    click = _bp(rng.standard_normal(len(tt)), 1500, 7000) * np.exp(-tt * 60)
    crunch = _bp(rng.standard_normal(len(tt)), 300, 2500) * np.exp(-tt * 25) * 0.5
    x = np.tanh((thump + click * 0.6 + crunch) * (2.2 if heavy else 1.6))
    return _stereo(_norm(x, 0.95 if heavy else 0.8), 0)


def clank():
    d = 0.4; tt = _t(d)
    x = sum(np.sin(2 * np.pi * f * tt) * np.exp(-tt * k) * g for f, k, g in
            [(920, 12, 1), (1430, 15, 0.7), (2310, 20, 0.5), (3170, 28, 0.3)])
    x += _bp(rng.standard_normal(len(tt)), 2000, 8000) * np.exp(-tt * 70) * 0.5
    return _stereo(_norm(x, 0.55), 0)


def whoosh():
    d = 0.25; n = int(d * SR)
    x = _bp(rng.standard_normal(n), 600, 3500) * np.sin(np.linspace(0, np.pi, n)) ** 2
    return _stereo(_norm(x, 0.3), 0)


def bell():
    d = 2.2; tt = _t(d)
    x = sum(np.sin(2 * np.pi * f * tt) * np.exp(-tt * k) * g for f, k, g in
            [(520, 1.6, 1), (1240, 2.2, 0.6), (1960, 3, 0.4), (2890, 4, 0.25), (4100, 6, 0.15)])
    x[: int(0.6 * SR)] += np.concatenate([x[: int(0.3 * SR)] * 0, x[: int(0.3 * SR)]])  # ding-ding
    return reverb(_stereo(_norm(x, 0.6), 0), 1.2, 0.3)


def ko_boom():
    d = 1.6; tt = _t(d)
    f = np.linspace(90, 30, len(tt))
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt * 3)
    x += _lp(rng.standard_normal(len(tt)), 900) * np.exp(-tt * 5) * 0.8
    return reverb(_stereo(_norm(np.tanh(x * 2.5), 1.0), 0), 2.0, 0.4)
