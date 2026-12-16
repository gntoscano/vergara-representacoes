# Vídeo: "Por que o céu é azul?" (estilo zoom em escala)

Vídeo vertical 1080×1920, 30 fps, ~59 s. Tudo gerado por código: narração, animação, legenda e som.

## Como funciona

| Arquivo | Papel |
|---|---|
| `roteiro.json` | Falas cena a cena, voz e velocidade. **Editar o texto aqui.** |
| `tts.py` | Narração com Kokoro (TTS local e gratuito, voz `pm_alex`) → `build/narracao.wav` + `build/timeline.json` (início de cada cena e de cada palavra). |
| `engine.js` | Desenha cada quadro a partir do tempo. A régua "largura da tela" é a câmera: Terra, ondas e moléculas seguem a escala real. |
| `mix.py` | Narração + whooshes nos zooms + trilha ambiente sintetizada, normalizado a −14 LUFS → `build/mix.wav`. |
| `render.mjs` | Abre o motor no Chromium (Playwright), captura os quadros e monta o MP4 com ffmpeg → `out/ceu-azul.mp4`. |

## Refazer

```bash
npm install                                     # fontes (Baloo 2, JetBrains Mono)
pip install kokoro-onnx soundfile               # numa venv
# modelos do Kokoro (releases do GitHub thewh1teagle/kokoro-onnx, model-files-v1.0):
#   kokoro-v1.0.onnx e voices-v1.0.bin numa pasta, ex.: ./modelos
python -I tts.py --modelos ./modelos
python -I mix.py
node render.mjs                                 # vídeo completo
node render.mjs --stills 1,10,30                # quadros soltos para revisar
```

Vozes pt-BR disponíveis no Kokoro: `pm_alex`, `pm_santa`, `pf_dora`.
O tempo de cada palavra é estimado por sílabas dentro de cada frase, porque o Kokoro não informa isso.
