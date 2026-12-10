#!/usr/bin/env python3
"""Synthesizes the Hosanario checkpoint/life-lost/game-over jingles (16-bit
mono WAV, 22050 Hz) into ../audio. Pure-stdlib so it runs anywhere."""
import math
import os
import struct
import wave

RATE = 22050


def tone(freq: float, ms: float, volume: float, shape: str = 'sine') -> list:
    samples = []
    count = int(RATE * ms / 1000)
    for i in range(count):
        t = i / RATE
        phase = freq * t
        if shape == 'square':
            value = 1.0 if (phase % 1.0) < 0.5 else -1.0
        elif shape == 'triangle':
            value = 4.0 * abs((phase % 1.0) - 0.5) - 1.0
        else:
            value = math.sin(2 * math.pi * phase)
        # quick attack, linear decay envelope
        envelope = min(1.0, i / (RATE * 0.005)) * (1.0 - i / count)
        samples.append(value * envelope * volume)
    return samples


def write_wav(path: str, samples: list) -> None:
    with wave.open(path, 'wb') as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(RATE)
        frames = bytearray()
        for sample in samples:
            frames += struct.pack('<h', max(-32767, min(32767, int(sample * 32767))))
        out.writeframes(bytes(frames))
    print(f'wrote {path} ({len(samples) / RATE:.2f}s)')


def sequence(notes) -> list:
    samples = []
    for freq, ms, volume, shape in notes:
        samples += tone(freq, ms, volume, shape)
    return samples


def main() -> None:
    audio_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'audio')
    # checkpoint: bright two-note ascending chime (E5 -> A5)
    write_wav(os.path.join(audio_dir, 'checkpoint.wav'), sequence([
        (659.26, 120, 0.55, 'triangle'),
        (880.0, 240, 0.6, 'triangle'),
    ]))
    # life lost: short descending sting (A4 -> E4 -> C4)
    write_wav(os.path.join(audio_dir, 'life-lost.wav'), sequence([
        (440.0, 140, 0.55, 'square'),
        (329.63, 140, 0.5, 'square'),
        (261.63, 280, 0.5, 'square'),
    ]))
    # game over: slow descending four-note figure
    write_wav(os.path.join(audio_dir, 'game-over.wav'), sequence([
        (392.0, 260, 0.5, 'triangle'),
        (329.63, 260, 0.5, 'triangle'),
        (261.63, 260, 0.5, 'triangle'),
        (196.0, 520, 0.55, 'triangle'),
    ]))


if __name__ == '__main__':
    main()
