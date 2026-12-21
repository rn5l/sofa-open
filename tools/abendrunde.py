"""Render the original Sofa Open lounge loop offline (NumPy and macOS afconvert)."""
from pathlib import Path
import subprocess
import tempfile
import wave
import numpy as np

RATE = 44100
BEAT = 60 / 72
# Two 16-bar choruses. Bass and close piano voicings in D major.
CHANGES = [
    (38, [54, 57, 61, 64]), (37, [52, 57, 59, 64]),
    (35, [50, 54, 57, 61]), (33, [52, 54, 57, 62]),
    (31, [50, 54, 57, 59]), (30, [49, 52, 57, 61]),
    (28, [50, 54, 55, 59]), (33, [49, 52, 55, 59]),
    (38, [54, 57, 59, 64]), (42, [52, 57, 61, 64]),
    (43, [54, 57, 59, 62]), (40, [50, 55, 59, 62]),
    (35, [50, 54, 57, 61]), (30, [52, 57, 61, 64]),
    (31, [50, 54, 57, 59]), (33, [50, 52, 55, 59]),
]
# Sparse, syncopated responses leave room for the golf sounds.
MELODY = [
    [(1.5, 69), (2.55, 73), (3.5, 71)], [(0, 69), (2.5, 64)],
    [(1, 66), (1.55, 69), (2.6, 73)], [],
    [(0.55, 71), (2, 69), (3.5, 66)], [(0.55, 64), (2.5, 61)],
    [(1.5, 62), (2.5, 66), (3.55, 67)], [(0.55, 64)],
    [(0, 66), (1.55, 69), (3, 76)], [(1, 73), (2.5, 69)],
    [(1.5, 71), (2.5, 69), (3.5, 66)], [(0, 67), (2, 64)],
    [(1, 62), (1.55, 66), (2.5, 69)], [(0.5, 64)],
    [(0, 62), (1.5, 59), (2.55, 62)], [(2, 64), (3.55, 61)],
]
mix = np.zeros((round(128 * BEAT * RATE), 2))
rng = np.random.default_rng(42)


def note(beat, key, level, pan, decay):
    t = np.arange(round(6 * decay * RATE)) / RATE
    phase = 2 * np.pi * 440 * 2 ** ((key - 69) / 12) * t
    # Soft tine attack with decaying upper partials and a slightly detuned body.
    tone = (np.sin(phase + 0.45 * np.exp(-8*t) * np.sin(2.002*phase))
            + 0.32 * np.sin(phase*1.0014) + 0.13 * np.sin(2*phase) * np.exp(-2*t))
    tone *= level * (1 - np.exp(-100*t)) * np.exp(-t/decay)
    start = round(beat * BEAT * RATE)
    idx = (start + np.arange(len(t))) % len(mix)
    mix[idx] += tone[:, None] * np.sqrt([1 - pan, 1 + pan])


for bar in range(32):
    bass, keys = CHANGES[bar % 16]
    base = bar * 4
    note(base, bass, 0.36, 0, 0.78)
    if bar % 4 != 3:
        note(base + 2.56, bass + 12, 0.14, 0, 0.34)
    for i, key in enumerate(keys):
        note(base + 0.04*i, key, 0.13, -0.32 + i*0.16, 0.97)
        if bar % 4 != 3:
            note(base + 1.53 + 0.51*i, key+12, 0.066, -0.36, 0.36)
    for offset, key in MELODY[bar % 16]:
        if bar < 16 or bar % 4 in (1, 2):
            note(base + offset + rng.uniform(-0.02, 0.02), key, 0.21, 0.24, 0.69)
    if bar >= 16 and bar % 4 == 0:
        note(base + 2, keys[1]+12, 0.17, 0.26, 1.18)

for delay, gain in [(0.17, .08), (.31, .06), (.625, .095), (1.25, .045)]:
    mix += gain * np.roll(mix[:, ::-1], round(delay*RATE), axis=0)
mix *= 0.75 / np.max(np.abs(mix))
target = Path(__file__).resolve().parents[1] / 'apps/web/public/abendrunde.m4a'
with tempfile.TemporaryDirectory() as tmp:
    wav = Path(tmp) / 'abendrunde.wav'
    with wave.open(str(wav), 'wb') as out:
        out.setparams((2, 2, RATE, 0, 'NONE', ''))
        out.writeframes((mix * 32767).astype('<i2').tobytes())
    subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac ', '-b', '112000', str(wav), str(target)], check=True)
