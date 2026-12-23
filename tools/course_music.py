"""Render relaxed, seamlessly looping lounge tracks for each golf course.

Uses NumPy and macOS afconvert, matching the warm, sparse style of abendrunde.py
so club hits, bounces and cup rattles always sit cleanly on top.
"""
from pathlib import Path
import subprocess
import tempfile
import wave
import numpy as np

RATE = 44100
PUBLIC_DIR = Path(__file__).resolve().parents[1] / "apps/web/public"


def render_track(
    filename: str,
    bpm: float,
    bars: int,
    changes: list[tuple[int, list[int]]],
    melody: list[list[tuple[float, int]]],
    *,
    seed: int,
    timbre: str,
    ambience: str,
    ambience_level: float = 0.018,
    bitrate: str = "88000",
    target_peak: float = 0.72,
) -> Path:
    beat_sec = 60.0 / bpm
    total_samples = round(bars * 4 * beat_sec * RATE)
    mix = np.zeros((total_samples, 2), dtype=np.float64)
    rng = np.random.default_rng(seed)

    def add_note(beat: float, key: int, level: float, pan: float, decay: float, brightness: float = 1.0) -> None:
        length = min(total_samples, round(6 * decay * RATE))
        t = np.arange(length, dtype=np.float64) / RATE
        freq = 440.0 * (2.0 ** ((key - 69) / 12.0))
        phase = 2.0 * np.pi * freq * t

        if timbre == "wood":
            # Warm electric piano / soft wooden vibraphone blend.
            tone = (
                np.sin(phase + 0.30 * brightness * np.exp(-7.0 * t) * np.sin(2.001 * phase))
                + 0.28 * np.sin(phase * 1.0012)
                + 0.16 * np.sin(2.0 * phase) * np.exp(-3.6 * t)
                + 0.05 * np.sin(3.0 * phase) * np.exp(-8.5 * t)
            )
            attack = 1.0 - np.exp(-85.0 * t)
        elif timbre == "coast":
            # Brighter sunlit Rhodes with gentle shimmer harmonic.
            tone = (
                np.sin(phase + 0.50 * brightness * np.exp(-9.0 * t) * np.sin(2.003 * phase))
                + 0.34 * np.sin(phase * 1.0016)
                + 0.18 * np.sin(2.0 * phase) * np.exp(-2.2 * t)
                + 0.06 * np.sin(4.0 * phase) * np.exp(-6.5 * t)
            )
            attack = 1.0 - np.exp(-115.0 * t)
        else:
            # Mellow felt piano / dune ambient keys with soft slow attack.
            tone = (
                np.sin(phase + 0.18 * brightness * np.exp(-5.0 * t) * np.sin(2.0008 * phase))
                + 0.36 * np.sin(phase * 0.9991)
                + 0.10 * np.sin(2.0 * phase) * np.exp(-4.5 * t)
            )
            attack = 1.0 - np.exp(-42.0 * t)

        tone *= level * attack * np.exp(-t / decay)
        pan_c = max(-0.92, min(0.92, pan))
        start = round(beat * beat_sec * RATE)
        idx = (start + np.arange(length)) % total_samples
        mix[idx, 0] += tone * np.sqrt(1.0 - pan_c)
        mix[idx, 1] += tone * np.sqrt(1.0 + pan_c)

    for bar in range(bars):
        bass, keys = changes[bar % len(changes)]
        base = bar * 4
        # Warm anchored bass note (plus gentle octave lift on flowing bars).
        add_note(base, bass, 0.34, 0.0, 0.95 if timbre != "coast" else 0.76, 0.4)
        if bar % 4 in (0, 2):
            off = 2.5 if timbre == "coast" else 2.62
            add_note(base + off, bass + 12, 0.12, 0.04, 0.42, 0.5)
        if timbre == "coast" and bar % 2 == 1:
            add_note(base + 3.5, bass + 7, 0.10, -0.05, 0.30, 0.4)

        # Spread chord voicings with subtle humanization.
        for i, key in enumerate(keys):
            spread = 0.055 if timbre != "felt" else 0.085
            pan = -0.38 + i * 0.24
            decay = 1.15 if timbre != "coast" else 0.92
            add_note(base + spread * i + rng.uniform(-0.01, 0.01), key, 0.125, pan, decay, 0.9)
            if timbre == "coast" and bar % 4 != 3:
                add_note(base + 1.5 + 0.5 * i, key + 12, 0.052, -0.28 + i * 0.18, 0.32, 1.1)
            elif timbre == "wood" and bar % 4 in (1, 2):
                add_note(base + 2.0 + 0.35 * i, key + 12, 0.048, -0.22 + i * 0.16, 0.46, 0.85)
            elif timbre == "felt" and bar >= len(changes) and bar % 2 == 0 and i in (0, 2):
                add_note(base + 2.25 + 0.18 * i, key + 12, 0.052, 0.22 - i * 0.14, 1.35, 0.5)

        # Sparse melodic phrases; second chorus leaves breathing space.
        phrase = melody[bar % len(melody)]
        for offset, key in phrase:
            if bar < len(changes) or bar % 4 in (0, 1, 2):
                mel_decay = 0.92 if timbre == "felt" else 0.72
                add_note(base + offset + rng.uniform(-0.02, 0.02), key, 0.19, 0.26, mel_decay, 1.15)
        if bar >= len(changes) and bar % 4 == 3:
            add_note(base + 1.5, keys[-1] + 12, 0.13, -0.24, 1.15, 0.7)

    # Soft stereo ping-pong delay / warm room tail (circular so the loop stays seamless).
    delays = (
        [(0.21, 0.085), (0.42, 0.065), (0.84, 0.08), (1.33, 0.045)]
        if timbre != "coast"
        else [(0.19, 0.08), (0.38, 0.065), (0.69, 0.095), (1.18, 0.05)]
    )
    tail = np.zeros_like(mix)
    for delay_sec, gain in delays:
        tail += gain * np.roll(mix[:, ::-1], round(delay_sec * RATE), axis=0)
    mix += tail

    # Ultra-subtle circular ambience bed (breeze / distant surf) matching the course.
    if ambience != "none" and ambience_level > 0:
        t_full = np.arange(total_samples, dtype=np.float64) / RATE
        # Periodic brown/pink-ish noise constructed in frequency domain for seamless loop.
        noise_l = rng.standard_normal(total_samples)
        noise_r = rng.standard_normal(total_samples)
        freqs = np.fft.rfftfreq(total_samples, 1.0 / RATE)
        cutoff = 420.0 if ambience == "waves" else 620.0 if ambience == "breeze" else 520.0
        shaping = 1.0 / (1.0 + (freqs / cutoff) ** 2)
        shaping[0] = 0.0
        bed_l = np.fft.irfft(np.fft.rfft(noise_l) * shaping, n=total_samples)
        bed_r = np.fft.irfft(np.fft.rfft(noise_r) * shaping, n=total_samples)
        bed_l /= np.max(np.abs(bed_l)) + 1e-9
        bed_r /= np.max(np.abs(bed_r)) + 1e-9
        cycles = 6.0 if ambience == "waves" else 4.0
        lfo_l = 0.55 + 0.45 * np.sin(2.0 * np.pi * cycles * t_full / (total_samples / RATE))
        lfo_r = 0.55 + 0.45 * np.sin(2.0 * np.pi * cycles * t_full / (total_samples / RATE) + 0.65)
        mix[:, 0] += bed_l * lfo_l * ambience_level
        mix[:, 1] += bed_r * lfo_r * ambience_level

    peak = float(np.max(np.abs(mix)))
    if peak > 0:
        mix *= target_peak / peak

    out_path = PUBLIC_DIR / filename
    with tempfile.TemporaryDirectory() as tmp:
        wav_path = Path(tmp) / "track.wav"
        with wave.open(str(wav_path), "wb") as out:
            out.setparams((2, 2, RATE, 0, "NONE", ""))
            out.writeframes((mix * 32767).astype("<i2").tobytes())
        subprocess.run(
            ["afconvert", "-f", "m4af", "-d", "aac ", "-b", bitrate, str(wav_path), str(out_path)],
            check=True,
        )
    return out_path


def main() -> None:
    # Castrop-Rauxel: warm woodland stroll in F major / D minor (68 BPM, 24 bars ≈ 84.7 s).
    castrop_changes = [
        (41, [53, 57, 60, 64]),  # Fmaj7
        (40, [52, 55, 60, 64]),  # C/E
        (38, [50, 53, 57, 60]),  # Dm7
        (36, [52, 55, 58, 62]),  # C9sus / Gm7-ish
        (34, [53, 57, 58, 62]),  # Bbmaj7
        (33, [52, 55, 57, 60]),  # Am7
        (31, [50, 53, 55, 58]),  # Gm7
        (36, [52, 55, 58, 60]),  # C7
        (41, [53, 57, 60, 62]),  # F6/9
        (38, [50, 53, 57, 64]),  # Dm9
        (34, [50, 53, 57, 58]),  # Bbmaj7
        (36, [50, 55, 57, 60]),  # C6sus4
    ]
    castrop_melody = [
        [(0.5, 69), (2.0, 72), (3.5, 69)],
        [(1.0, 67), (2.5, 64)],
        [(0.5, 65), (1.75, 69), (3.0, 72)],
        [],
        [(0.5, 70), (2.0, 69), (3.25, 65)],
        [(1.0, 64), (2.75, 60)],
        [(0.5, 62), (1.5, 65), (3.0, 67)],
        [(2.0, 64)],
        [(0.0, 69), (1.5, 72), (3.0, 74)],
        [(1.0, 72), (2.5, 69)],
        [(0.5, 65), (2.25, 67), (3.5, 69)],
        [(1.5, 64)],
    ]

    # Pebble Beach: sunlit coastal breeze in G major / E minor (76 BPM, 24 bars ≈ 75.8 s).
    pebble_changes = [
        (43, [55, 59, 62, 66]),  # Gmaj7
        (42, [54, 57, 62, 66]),  # D/F#
        (40, [52, 55, 59, 62]),  # Em7
        (38, [50, 57, 59, 64]),  # D6/9
        (36, [52, 55, 59, 62]),  # Cmaj9
        (35, [50, 54, 59, 62]),  # Bm7
        (33, [52, 55, 57, 60]),  # Am7
        (38, [50, 54, 57, 60]),  # D7
        (43, [55, 59, 62, 64]),  # G6
        (40, [52, 55, 59, 66]),  # Em9
        (36, [52, 55, 59, 64]),  # Cmaj7
        (38, [52, 55, 57, 62]),  # D9sus
    ]
    pebble_melody = [
        [(0.0, 71), (1.5, 74), (3.0, 71)],
        [(0.5, 69), (2.5, 66)],
        [(1.0, 67), (2.0, 71), (3.25, 74)],
        [(1.5, 69)],
        [(0.5, 71), (2.0, 72), (3.5, 74)],
        [(1.0, 71), (2.5, 66)],
        [(0.5, 64), (1.5, 67), (2.75, 69)],
        [(2.5, 66)],
        [(0.0, 71), (1.75, 74), (3.0, 76)],
        [(0.75, 74), (2.5, 71)],
        [(1.0, 67), (2.25, 71), (3.5, 69)],
        [(2.0, 66)],
    ]

    # Marine Golf Club Sylt: calm Nordic dunes in Eb major / C minor (66 BPM, 24 bars ≈ 87.3 s).
    sylt_changes = [
        (39, [51, 55, 58, 62]),  # Ebmaj7
        (38, [50, 55, 58, 63]),  # Eb/D
        (36, [48, 51, 55, 58]),  # Cm7
        (34, [50, 53, 56, 60]),  # Bb9sus
        (32, [51, 55, 56, 60]),  # Abmaj7
        (31, [50, 53, 55, 58]),  # Gm7
        (29, [48, 51, 53, 56]),  # Fm7
        (34, [48, 53, 56, 58]),  # Bb7sus
        (39, [51, 55, 58, 60]),  # Eb6
        (36, [48, 51, 55, 62]),  # Cm9
        (32, [48, 51, 55, 56]),  # Abmaj7
        (34, [50, 53, 55, 58]),  # Bb6
    ]
    sylt_melody = [
        [(1.0, 67), (3.0, 70)],
        [(0.5, 65), (2.5, 63)],
        [(1.5, 63), (3.0, 67)],
        [],
        [(0.5, 68), (2.5, 67)],
        [(1.5, 62), (3.0, 65)],
        [(0.5, 60), (2.25, 63), (3.5, 65)],
        [],
        [(0.5, 67), (2.0, 70), (3.5, 72)],
        [(1.5, 70)],
        [(1.0, 63), (2.75, 67)],
        [(2.0, 65)],
    ]

    outputs = [
        render_track(
            "castrop-wald.m4a",
            bpm=68,
            bars=24,
            changes=castrop_changes,
            melody=castrop_melody,
            seed=101,
            timbre="wood",
            ambience="breeze",
            ambience_level=0.016,
        ),
        render_track(
            "pebble-kueste.m4a",
            bpm=76,
            bars=24,
            changes=pebble_changes,
            melody=pebble_melody,
            seed=202,
            timbre="coast",
            ambience="waves",
            ambience_level=0.024,
        ),
        render_track(
            "sylt-duenen.m4a",
            bpm=66,
            bars=24,
            changes=sylt_changes,
            melody=sylt_melody,
            seed=303,
            timbre="felt",
            ambience="wind",
            ambience_level=0.022,
        ),
    ]
    for path in outputs:
        print(f"Rendered {path.name} ({path.stat().st_size / 1024:.0f} kB)")


if __name__ == "__main__":
    main()
