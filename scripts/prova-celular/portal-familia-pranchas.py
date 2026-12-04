"""Monta a prancha R6/R7 a partir das capturas do build (Pillow, somente para a evidência local)."""

import json
from pathlib import Path
import shutil
import sys

from PIL import Image, ImageDraw

argumentos = sys.argv[1:]
acompanhamento = argumentos[:1] == ["--acompanhamento"]
if acompanhamento:
    argumentos = argumentos[1:]
capturas, referencias, saida, *base = (Path(pasta) for pasta in argumentos)
prefixo_pagina, prefixo_regioes = (
    ("acompanhamento", "acompanhamento-regioes") if acompanhamento else ("portal", "regioes")
)
saida.mkdir(parents=True, exist_ok=True)

def prancha_comparativa(esquerda, direita, rotulo, destino):
    largura, altura = direita.size
    faixa, separador = 44, 16
    prancha = Image.new(
        "RGB", (largura * 2 + separador, altura + faixa), "#FAF7F2"
    )
    desenho = ImageDraw.Draw(prancha)
    desenho.text((12, 17), rotulo, fill="#252D1C")
    desenho.text(
        (largura + separador + 12, 17),
        f"BUILD LOCAL | {largura} px | DADOS FICTICIOS",
        fill="#252D1C",
    )
    prancha.paste(esquerda, (0, faixa))
    prancha.paste(direita, (largura + separador, faixa))
    prancha.save(destino, quality=93)


for largura, altura, referencia, recorte in (
    (390, 844, "R6", (50, 55, 851, 1685)),
    (1440, 900, "R7", None),
):
    modelo = Image.open(referencias / f"{referencia}.png").convert("RGB")
    if recorte:
        modelo = modelo.crop(recorte)
    altura_modelo = round(modelo.height * largura / modelo.width)
    modelo = modelo.resize((largura, altura_modelo), Image.Resampling.LANCZOS)
    modelo = modelo.crop((0, 0, largura, min(altura, altura_modelo)))

    pagina = Image.open(capturas / f"{prefixo_pagina}-{largura}.png").convert("RGB")
    assert pagina.size == (largura, altura)
    prancha_comparativa(
        modelo, pagina, f"REFERENCIA {referencia} | {largura} px",
        saida / f"comparativo-{largura}.webp",
    )
    if base:
        with Image.open(base[0] / f"portal-{largura}.png") as anterior:
            assert anterior.size == pagina.size
            prancha_comparativa(
                anterior, pagina, f"ANTES DA REVISAO SPEC | {largura} px | DADOS FICTICIOS",
                saida / f"antes-depois-{largura}.webp",
            )
    with Image.open(capturas / f"{prefixo_regioes}-{largura}.png") as nativo:
        nativo.save(saida / f"recorte-nativo-{largura}.webp", lossless=True)

if acompanhamento:
    sys.exit(0)

for nome in ("portal-320", "portal-768", "teclado-390"):
    with Image.open(capturas / f"{nome}.png") as pagina:
        pagina.save(saida / f"{nome}.webp", lossless=True)

dados = json.loads((capturas / "medidas.json").read_text())
assert len(dados["medidas"]) == 4
shutil.copyfile(capturas / "medidas.json", saida / "medidas.json")
