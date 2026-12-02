"""Monta a prancha R6/R7 a partir das capturas do build (Pillow, somente para a evidência local)."""

import json
from pathlib import Path
import shutil
import sys

from PIL import Image, ImageDraw

capturas, referencias, saida = (Path(pasta) for pasta in sys.argv[1:])
saida.mkdir(parents=True, exist_ok=True)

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

    pagina = Image.open(capturas / f"portal-{largura}.png").convert("RGB")
    assert pagina.size == (largura, altura)
    faixa, separador = 44, 16
    prancha = Image.new(
        "RGB", (largura * 2 + separador, altura + faixa), "#FAF7F2"
    )
    desenho = ImageDraw.Draw(prancha)
    desenho.text((12, 17), f"REFERENCIA {referencia} | {largura} px", fill="#252D1C")
    desenho.text(
        (largura + separador + 12, 17),
        f"BUILD LOCAL | {largura} px | DADOS FICTICIOS",
        fill="#252D1C",
    )
    prancha.paste(modelo, (0, faixa))
    prancha.paste(pagina, (largura + separador, faixa))
    prancha.save(saida / f"comparativo-{largura}.webp", quality=93)
    with Image.open(capturas / f"regioes-{largura}.png") as nativo:
        nativo.save(saida / f"recorte-nativo-{largura}.webp", lossless=True)

for nome in ("portal-320", "portal-768", "teclado-390"):
    with Image.open(capturas / f"{nome}.png") as pagina:
        pagina.save(saida / f"{nome}.webp", lossless=True)

dados = json.loads((capturas / "medidas.json").read_text())
assert len(dados["medidas"]) == 4
shutil.copyfile(capturas / "medidas.json", saida / "medidas.json")
