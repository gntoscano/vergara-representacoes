"""Mixa narração + "whooshes" nos zooms + trilha ambiente sintetizada -> build/mix.wav

Uso: python -I mix.py   (numpy e soundfile)
Tudo é gerado aqui, sem bancos de áudio externos, para não haver questão de direitos.
"""
import json
import subprocess
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).parent
B = ROOT / "build"
SR = 48000

tl = json.loads((B / "timeline.json").read_text(encoding="utf-8"))
S = {s["id"]: s for s in tl["scenes"]}
n = int(tl["duration"] * SR)
voz, sr = sf.read(B / "narracao.wav", dtype="float32")
assert sr == SR
voz = np.pad(voz, (0, max(0, n - len(voz))))[:n]
rng = np.random.default_rng(3)


def whoosh(dur, subindo=True):
    """ruído filtrado com varredura de frequência e envelope suave"""
    m = int(dur * SR)
    ruido = rng.standard_normal(m).astype(np.float32)
    espec = np.fft.rfft(ruido)
    f = np.fft.rfftfreq(m, 1 / SR)
    espec *= np.exp(-((np.log(f + 1) - np.log(900)) ** 2) / 1.2)
    base = np.fft.irfft(espec, m)
    # varredura: mistura de passa-baixa móvel
    t = np.linspace(0, 1, m)
    env = np.sin(np.pi * t) ** 2 * (t if subindo else 1 - t) ** 0.3
    w = base * env
    return w / (np.abs(w).max() + 1e-9)


def pad(total):
    """acorde ambiente lento (Lá maior com nona), bem baixo"""
    t = np.arange(total) / SR
    out = np.zeros(total, dtype=np.float32)
    for f, a in [(110, 1.0), (164.81, 0.7), (220, 0.6), (277.18, 0.45), (493.88, 0.18)]:
        for det in (-0.6, 0.6):
            out += a * np.sin(2 * np.pi * (f + det) * t + rng.random() * 6.28).astype(np.float32)
    lfo = 0.75 + 0.25 * np.sin(2 * np.pi * 0.08 * t)
    fade = np.minimum(1, t / 2.0) * np.minimum(1, (t[-1] - t) / 1.5)
    out *= lfo * fade
    return out / np.abs(out).max()


fx = np.zeros(n, dtype=np.float32)
eventos = [("s03", 0.0, 1.5), ("s04", 0.0, 0.9), ("s05", 0.0, 1.0), ("s06", 0.1, 2.6),
           ("s08", 0.0, 0.7), ("s10", 0.0, 1.1), ("s12", 0.0, 1.7)]
for cid, off, dur in eventos:
    i0 = int((S[cid]["start"] + off - 0.15) * SR)
    w = whoosh(dur)
    i1 = min(n, i0 + len(w))
    fx[i0:i1] += w[: i1 - i0]

mix = voz * 1.0 + fx * 0.16 + pad(n) * 0.045
mix = mix / max(1e-6, np.abs(mix).max()) * 0.95
tmp = B / "mix_bruto.wav"
sf.write(tmp, mix, SR)
# normaliza para o padrão de redes sociais (-14 LUFS)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(tmp), "-af", "loudnorm=I=-14:TP=-1.5:LRA=11", "-ar", str(SR), str(B / "mix.wav")], check=True)
tmp.unlink()
print("ok:", B / "mix.wav")
