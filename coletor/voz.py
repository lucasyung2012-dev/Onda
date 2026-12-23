# =============================================================
# voz.py — Lê um roteiro em voz alta com o Kokoro (modelo livre, licença
# Apache 2.0). Roda na própria máquina do GitHub: sem chave e sem custo.
#   python coletor/voz.py roteiro.txt saida.wav pf_dora
# Precisa de KOKORO (pasta com kokoro-v1.0.int8.onnx e voices-v1.0.bin).
# Vozes do Brasil: pf_dora, pm_alex, pm_santa.
# =============================================================
import os
import re
import sys

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

roteiro, saida, voz = sys.argv[1:4]
pasta = os.environ.get("KOKORO", "kokoro")
modelo = Kokoro(f"{pasta}/kokoro-v1.0.int8.onnx", f"{pasta}/voices-v1.0.bin")
partes, taxa = [], 24000


def silencio(segundos):
    return np.zeros(int(taxa * segundos), dtype=np.float32)


with open(roteiro, encoding="utf-8") as arquivo:
    paragrafos = [p.strip() for p in arquivo.read().split("\n") if p.strip()]

for paragrafo in paragrafos:
    # Duas ou três frases por vez: a entonação fica natural e o pedaço cabe no modelo
    bloco = ""
    blocos = []
    for frase in re.split(r"(?<=[.!?…])\s+", paragrafo):
        if bloco and len(bloco) + len(frase) > 260:
            blocos.append(bloco)
            bloco = ""
        bloco = f"{bloco} {frase}".strip()
    blocos.append(bloco)
    for b in filter(None, blocos):
        audio, taxa = modelo.create(b, voice=voz, speed=1.0, lang="pt-br")
        partes += [audio, silencio(0.12)]
    partes.append(silencio(0.45))  # respiro entre os assuntos

if not partes:
    sys.exit("roteiro vazio")
sf.write(saida, np.concatenate(partes), taxa)
