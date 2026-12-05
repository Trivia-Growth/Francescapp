"""Pranchas referência × antes × depois da Administração (redesign 3.1–3.4).

Uso: python3 -I comparar.py <pasta-antes> <pasta-depois> <saida>
As referências vêm de ../referencias e são conferidas pelo prefixo do SHA-256.
Equipe, Acessos, Auditoria e Financeiro usam a coleção de R4 (desktop) e a lista de R9
(celular); Configuração usa o formulário de R11 (desktop e telefone), como manda
referencias-visuais.md: as imagens não têm telas próprias para estas rotas."""
from argparse import ArgumentParser
from hashlib import sha256
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

PASTA_REF = Path(__file__).resolve().parent.parent / "referencias"
HASHES = {"R4": "47724f85e907fae7", "R9": "4126945c696b13d8", "R11": "d32072bf79b4e46c"}
RECORTES = {
    ("colecao", 1440): ("R4", None),
    ("colecao", 390): ("R9", (1319, 22, 1515, 460)),
    ("formulario", 1440): ("R11", (800, 580, 1366, 978)),
    ("formulario", 390): ("R11", (1370, 584, 1532, 978)),
}
TELAS = {
    "equipe": "colecao",
    "acessos": "colecao",
    "auditoria": "colecao",
    "financeiro": "colecao",
    "configuracao": "formulario",
}
FONTE = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 16)
ALTURA_MAX = {1440: 1400, 390: 1700}


def abrir(arquivo):
    with Image.open(arquivo) as foto:
        return foto.convert("RGB")


def referencia(nome, recorte, largura):
    arquivo = PASTA_REF / f"{nome}.png"
    if not sha256(arquivo.read_bytes()).hexdigest().startswith(HASHES[nome]):
        raise ValueError(f"Origem inesperada para {arquivo.name}")
    foto = abrir(arquivo)
    if recorte:
        foto = foto.crop(recorte)
    escala = largura / foto.width
    return foto.resize((largura, round(foto.height * escala)), Image.LANCZOS)


def ajustar(foto, largura):
    if foto.width != largura:
        foto = foto.resize((largura, round(foto.height * largura / foto.width)), Image.LANCZOS)
    return foto.crop((0, 0, largura, min(foto.height, ALTURA_MAX[largura])))


def prancha(destino, largura, colunas):
    passo = largura + 16
    altura = 42 + max(f.height for _, f in colunas)
    imagem = Image.new("RGB", (passo * len(colunas) - 16, altura), "#FAF7F2")
    desenho = ImageDraw.Draw(imagem)
    for indice, (rotulo, foto) in enumerate(colunas):
        x = indice * passo
        desenho.text((x + 9, 12), rotulo, fill="#252D1C", font=FONTE)
        imagem.paste(foto, (x, 42))
    imagem.save(destino, quality=86, optimize=True)


def main():
    argumentos = ArgumentParser()
    argumentos.add_argument("antes", type=Path)
    argumentos.add_argument("depois", type=Path)
    argumentos.add_argument("saida", type=Path)
    argumentos.add_argument("--rotulo-antes", default="antes (main)")
    argumentos.add_argument("--rotulo-depois", default="depois")
    lidos = argumentos.parse_args()
    lidos.saida.mkdir(parents=True, exist_ok=True)
    for tela, modulo in TELAS.items():
        for largura in (1440, 390):
            nome, recorte = RECORTES[(modulo, largura)]
            colunas = [(f"{nome} · referência", referencia(nome, recorte, largura))]
            for rotulo, pasta in ((lidos.rotulo_antes, lidos.antes), (lidos.rotulo_depois, lidos.depois)):
                arquivo = pasta / f"{tela}-{largura}.png"
                if arquivo.exists():
                    colunas.append((rotulo, ajustar(abrir(arquivo), largura)))
            prancha(lidos.saida / f"{tela}-comparativo-{largura}.jpg", largura, colunas)


if __name__ == "__main__":
    main()
