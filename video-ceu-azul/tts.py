"""Gera a narração cena a cena com Kokoro (TTS local e gratuito) e monta build/timeline.json.

Uso:
  python -I tts.py --modelos /caminho/com/kokoro-v1.0.onnx-e-voices-v1.0.bin

O Kokoro não devolve o tempo de cada palavra. Por isso cada frase (trecho entre
pontuações) é sintetizada separada, o silêncio das pontas é recortado e o tempo
da frase é dividido entre as palavras na proporção das sílabas.
"""
import argparse
import json
import re
import subprocess
from pathlib import Path

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

ROOT = Path(__file__).parent
BUILD = ROOT / "build"
SR_OUT = 48000

# pausa antes das cenas que abrem com um zoom grande (s)
PAUSA_ZOOM = {"s04": 0.40, "s06": 0.35, "s10": 0.45, "s12": 0.45, "s13": 0.35}
PAUSA_CENA = 0.22
PAUSA_VIRGULA = 0.14
PAUSA_PONTO = 0.30
LEAD_VISUAL = 0.25   # a imagem muda um pouco antes da fala
INICIO = 0.20
CAUDA = 1.2


def silabas(palavra):
    """Contagem aproximada de sílabas: grupos de vogais."""
    grupos = re.findall(r"[aeiouáéíóúâêôãõàü]+", palavra.lower())
    return max(1, len(grupos))


def frases(texto):
    """Divide a fala em trechos, guardando a pontuação final de cada um."""
    partes = re.findall(r"[^,.?!;:]+[,.?!;:]?", texto)
    return [p.strip() for p in partes if p.strip()]


def aparar(audio, sr, limiar=0.012):
    """Remove o silêncio das pontas; devolve o áudio e um pequeno respiro."""
    env = np.convolve(np.abs(audio), np.ones(int(sr * 0.01)) / int(sr * 0.01), mode="same")
    voz = np.where(env > limiar)[0]
    if len(voz) == 0:
        return audio
    ini = max(0, voz[0] - int(sr * 0.02))
    fim = min(len(audio), voz[-1] + int(sr * 0.04))
    return audio[ini:fim]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--modelos", required=True)
    args = ap.parse_args()
    m = Path(args.modelos)
    kokoro = Kokoro(str(m / "kokoro-v1.0.onnx"), str(m / "voices-v1.0.bin"))

    roteiro = json.loads((ROOT / "roteiro.json").read_text(encoding="utf-8"))
    voz, vel = roteiro["voz"], float(roteiro["velocidade"])
    BUILD.mkdir(parents=True, exist_ok=True)

    trilha = []          # pedaços de áudio (np.float32) em SR do modelo
    sr_modelo = None
    t = INICIO
    trilha_ini = None
    cenas = []

    def silencio(seg):
        return np.zeros(int(round(seg * sr_modelo)), dtype=np.float32)

    for idx, c in enumerate(roteiro["cenas"]):
        if idx > 0:
            pausa = PAUSA_ZOOM.get(c["id"], PAUSA_CENA)
            trilha.append(silencio(pausa))
            t += pausa
        cena_ini = t
        palavras = []
        trechos = frases(c["fala"])
        for j, tr in enumerate(trechos):
            audio, sr = kokoro.create(tr, voice=voz, speed=vel, lang="pt-br")
            if sr_modelo is None:
                sr_modelo = sr
                trilha.append(silencio(INICIO))
            audio = aparar(audio.astype(np.float32), sr)
            dur = len(audio) / sr
            tokens = tr.split()
            pesos = np.array([silabas(w) + 0.35 for w in tokens], dtype=float)
            # a última palavra da frase costuma ser alongada
            pesos[-1] *= 1.15
            fronteiras = np.concatenate([[0], np.cumsum(pesos) / pesos.sum()]) * dur
            for k, w in enumerate(tokens):
                palavras.append({"w": w, "t0": round(t + fronteiras[k], 3), "t1": round(t + fronteiras[k + 1], 3)})
            trilha.append(audio)
            t += dur
            if j < len(trechos) - 1:
                p = PAUSA_PONTO if tr[-1] in ".?!" else PAUSA_VIRGULA
                trilha.append(silencio(p))
                t += p
        cenas.append({"id": c["id"], "fala": c["fala"], "audio": round(cena_ini, 3),
                      "audioDur": round(t - cena_ini, 3), "words": palavras})
        print(f"{c['id']}: {t - cena_ini:5.2f}s")

    total = t + CAUDA
    trilha.append(silencio(CAUDA))
    onda = np.concatenate(trilha)
    onda = onda / max(1e-6, np.abs(onda).max()) * 0.89
    tmp = BUILD / "narracao_modelo.wav"
    sf.write(tmp, onda, sr_modelo)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(tmp), "-ar", str(SR_OUT), str(BUILD / "narracao.wav")], check=True)
    tmp.unlink()

    for i, c in enumerate(cenas):
        c["start"] = 0.0 if i == 0 else round(c["audio"] - LEAD_VISUAL, 3)
    for i, c in enumerate(cenas):
        c["end"] = cenas[i + 1]["start"] if i + 1 < len(cenas) else round(total, 3)

    tl = {"duration": round(total, 3), "fps": 30, "scenes": cenas}
    (BUILD / "timeline.json").write_text(json.dumps(tl, ensure_ascii=False, indent=1), encoding="utf-8")
    (BUILD / "timeline.js").write_text("window.TIMELINE = " + json.dumps(tl, ensure_ascii=False) + ";\n", encoding="utf-8")
    print(f"total: {total:.2f}s")


if __name__ == "__main__":
    main()
