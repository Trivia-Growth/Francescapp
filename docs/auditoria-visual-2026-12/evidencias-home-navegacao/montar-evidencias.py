from argparse import ArgumentParser
from hashlib import sha256
import json
from pathlib import Path
from statistics import median

from PIL import Image, ImageDraw, ImageFont


REFERENCIAS = (
    ("R8", "profissional-chegada-1440", None,
     "180035b96fbdeab57d4051c421b472d60fdefbc99492260044b63e8ba2161167"),
    ("R9", "profissional-chegada-390", (1080, 44, 1284, 462),
     "4126945c696b13d835ab6257b76f3879871eba8790ac584c81703053d155ee5a"),
    ("R7", "familia-chegada-1440", None,
     "ed5d01420bc146aec910e843f5884734debb285be00259449341db1a382107cb"),
    ("R6", "familia-chegada-390", (49, 120, 848, 1674),
     "59386bc1d63383d29bb4a8e190acf8c7f1e93e55a8b61e1f06ffe49149d64f11"),
)
ETAPAS = ("home-fria", "casos-fria", "casos-quente", "retorno-quente")


def montar_paineis(referencias, provas, destino):
    fonte = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 16)
    for ref, captura, recorte, sha in REFERENCIAS:
        largura = int(captura.rsplit("-", 1)[1])
        arquivo = referencias / f"{ref}.png"
        if sha256(arquivo.read_bytes()).hexdigest() != sha:
            raise ValueError(f"SHA-256 divergente para {arquivo}")
        with Image.open(arquivo) as imagem:
            original = imagem.convert("RGB")
        if recorte:
            original = original.crop(recorte)
        original = original.resize(
            (largura, round(original.height * largura / original.width)), Image.Resampling.LANCZOS
        )
        colunas = [(ref + " · original", original)]
        for prova in provas:
            visual = prova / "visual"
            sha_prova = json.loads((visual / "interacoes.json").read_text())["sha"][:8]
            with Image.open(visual / f"{captura}.png") as imagem:
                app = imagem.convert("RGB")
            if app.width != largura:
                raise ValueError(f"{captura} tem largura inesperada em {visual}")
            colunas.append((f"{sha_prova} · Chromium · {largura} px", app))
        passo = largura + 16
        painel = Image.new("RGB", (passo * len(colunas) - 16, 44 + max(
            imagem.height for _, imagem in colunas
        )), "#FAF7F2")
        rotulos = ImageDraw.Draw(painel)
        for indice, (rotulo, imagem) in enumerate(colunas):
            x = indice * passo
            painel.paste(imagem, (x, 44))
            rotulos.text((x + 10, 12), rotulo, fill="#252D1C", font=fonte)
        painel.save(destino / f"{ref}-{captura}.jpg", quality=92, optimize=True)

        # Sobreposição no topo, limitada à área em comum e com os eixos originais preservados.
        for rotulo, app in colunas[1:]:
            caixa = (0, 0, largura, min(app.height, original.height))
            mistura = Image.blend(original.crop(caixa), app.crop(caixa), .5)
            mistura.save(destino / f"{ref}-sobreposicao-{rotulo.split()[0]}.jpg",
                         quality=92, optimize=True)


def resumo(valores):
    return f"{median(valores):.1f} ({min(valores):.1f}–{max(valores):.1f})"


def resumir_matriz(prova, destino):
    matriz = prova / "matriz"
    ambiente = json.loads((matriz / "ambiente.json").read_text())
    visual = json.loads((prova / "visual" / "interacoes.json").read_text())
    if ambiente["sha"] != visual["sha"] or ambiente["chromium"] != visual["chromium"]:
        raise ValueError("A matriz e as capturas precisam usar o mesmo SHA e Chromium")
    tempos = {}
    trilha = []
    for linha in (matriz / "medicoes.jsonl").read_text().splitlines():
        registro = json.loads(linha)
        cenario = registro["cenario"]
        if cenario["extra"] != "normal":
            continue
        for fase in registro["fases"]:
            etapa = fase["etapa"]
            if etapa not in ETAPAS:
                continue
            api = [pedido for pedido in fase["requisicoes"] if pedido["tipo"] == "api"]
            sessao = next((pedido for pedido in api if pedido["caminho"] == "/api/sessao"), None)
            recorte = "abertas" if etapa == "home-fria" else "geral"
            pagina = next(pedido for pedido in api if pedido["caminho"] == "/api/pacientes"
                          and pedido["recorte"] == recorte)
            quadro = fase["marcos"]["acao"]
            trilha.append({
                "cenario": cenario, "viewport": fase["viewport"], "etapa": etapa,
                "acao": quadro, "fcp": fase["fcp"], "api": api,
            })
            chave = (fase["viewport"]["width"], cenario["atraso"], etapa)
            tempos.setdefault(chave, []).append({
                "quadro": quadro["ms"],
                "sessaoInicio": sessao["inicio"] if sessao else None,
                "sessaoFim": sessao["fim"] if sessao else None,
                "paginaInicio": pagina["inicio"],
                "paginaFim": pagina["fim"],
                "paginaAoQuadro": quadro["ms"] - pagina["fim"],
                "GET": sum(pedido["metodo"] == "GET" for pedido in api),
            })
    if len(tempos) != 2 * 3 * len(ETAPAS) or any(len(itens) != 3 for itens in tempos.values()):
        raise ValueError("Matriz incompleta: esperadas três amostras por largura, etapa e atraso")

    with (destino / "serie.jsonl").open("w") as arquivo:
        for registro in trilha:
            arquivo.write(json.dumps(registro, ensure_ascii=False) + "\n")
    (destino / "ambiente.json").write_text(json.dumps(ambiente, ensure_ascii=False, indent=2) + "\n")
    linhas = [
        "| Largura | Atraso por API | Etapa | Quadro | Sessão início | Sessão fim | Página início | Página fim | Corpo → quadro | GET API |",
        "| ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for (largura, atraso, etapa), itens in sorted(tempos.items()):
        dados = []
        for campo in itens[0]:
            valores = [item[campo] for item in itens]
            if campo == "GET":
                dados.append("–".join(str(n) for n in sorted({min(valores), max(valores)})))
            else:
                dados.append(resumo(valores) if valores[0] is not None else "—")
        linhas.append(f"| {largura} | {atraso} | {etapa} | " + " | ".join(dados) + " |")
    (destino / "serie.md").write_text(
        f"# Série Chromium · {ambiente['sha'][:8]}\n\n"
        "Mediana (mínimo–máximo) em ms, três amostras por linha. Quadro é o primeiro "
        "requestAnimationFrame com a ação disponível. Sessão e página usam os marcos "
        "de rede do Chromium, relativos à entrada ou ao clique. Em Home a página é o recorte "
        "de pendências abertas. Em Casos é a lista geral. Valor negativo no retorno indica "
        "que a ação em memória apareceu enquanto a leitura de atualização estava em voo.\n\n"
        + "\n".join(linhas) + "\n"
    )


cli = ArgumentParser(description="Compara capturas Chromium e resume a matriz Francescato.")
cli.add_argument("referencias", type=Path)
cli.add_argument("base", type=Path, help="Diretório com matriz/ e visual/")
cli.add_argument("saida", type=Path)
cli.add_argument("--integrado", type=Path, help="Diretório adicional com matriz/ e visual/")
args = cli.parse_args()
args.saida.mkdir(parents=True, exist_ok=True)
provas = [args.base]
if args.integrado:
    provas.append(args.integrado)
for prova in provas:
    visual = json.loads((prova / "visual" / "interacoes.json").read_text())
    destino = args.saida / visual["sha"][:8]
    destino.mkdir(exist_ok=True)
    resumir_matriz(prova, destino)
montar_paineis(args.referencias, provas, args.saida)
