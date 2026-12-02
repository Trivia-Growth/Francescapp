from argparse import ArgumentParser
from hashlib import sha256
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


REFERENCIAS = [
    ("R4", 1440, None, "47724f85e907fae7"),
    ("R9", 390, (1319, 22, 1515, 460), "4126945c696b13d8"),
    ("R13", 390, (448, 668, 621, 1008), "3f90c0c5d458a0d1"),
]
FONTE = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 16)


def abrir(arquivo):
    with Image.open(arquivo) as foto:
        return foto.convert("RGB")


def salvar_painel(destino, largura, colunas):
    passo = largura + 16
    imagem = Image.new(
        "RGB", (passo * len(colunas) - 16, 42 + max(f.height for _, f in colunas)), "#FAF7F2"
    )
    desenho = ImageDraw.Draw(imagem)
    for indice, (rotulo, foto) in enumerate(colunas):
        x = indice * passo
        desenho.text((x + 9, 12), rotulo, fill="#252D1C", font=FONTE)
        imagem.paste(foto, (x, 42))
    imagem.save(destino, quality=88, optimize=True)


def comparar(base, atual, pasta, saida, sobrepor, referencias):
    for ref, largura, recorte, hash_esperado in referencias:
        arquivo = pasta / f"{ref}.png"
        if not sha256(arquivo.read_bytes()).hexdigest().startswith(hash_esperado):
            raise ValueError(f"Origem inesperada para {arquivo.name}")
        referencia = abrir(arquivo)
        if recorte:
            referencia = referencia.crop(recorte)
        referencia = referencia.resize(
            (largura, round(referencia.height * largura / referencia.width)), Image.Resampling.LANCZOS
        )
        perfil = "administrador" if ref == "R4" else "profissional"
        colunas = [(f"{ref} · original", referencia)]
        for rodada in [base, atual] if atual else [base]:
            imagem = abrir(rodada / f"{perfil}-{largura}.jpg")
            nome = rodada.name
            if nome in ("on", "off"):
                nome = f"{rodada.parent.name} {nome.upper()}"
            colunas.append((f"{nome} · {perfil}", imagem))
        salvar_painel(saida / f"{ref}-casos-{largura}.jpg", largura, colunas)
        if sobrepor and atual:
            produto = colunas[-1][1]
            limite = min(produto.height, referencia.height)
            caixa = (0, 0, largura, limite)
            Image.blend(referencia.crop(caixa), produto.crop(caixa), 0.5).save(
                saida / f"{ref}-sobreposicao.jpg", quality=85, optimize=True
            )


parser = ArgumentParser()
parser.add_argument("base", type=Path)
parser.add_argument("--atual", type=Path)
parser.add_argument("--sobrepor", action="store_true")
parser.add_argument("--r4-1586", action="store_true")
parser.add_argument("--saida", type=Path, required=True)
argumentos = parser.parse_args()
argumentos.saida.mkdir(parents=True, exist_ok=True)
referencias = [("R4", 1586, *REFERENCIAS[0][2:])] if argumentos.r4_1586 else REFERENCIAS
comparar(
    argumentos.base, argumentos.atual, Path(__file__).resolve().parent.parent / "referencias",
    argumentos.saida, argumentos.sobrepor, referencias,
)
