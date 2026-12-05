from argparse import ArgumentParser
from hashlib import sha256
import json
from pathlib import Path
from statistics import median

from PIL import Image, ImageDraw, ImageFont


REFERENCIAS = {
    "R2": "f1c1b4b08dcbdc8cb9ea9c08c7cea153c7c1c10fd6e27ce33d190d7b4eb3c78d",
    "R8": "180035b96fbdeab57d4051c421b472d60fdefbc99492260044b63e8ba2161167",
    "R9": "4126945c696b13d835ab6257b76f3879871eba8790ac584c81703053d155ee5a",
    "R13": "3f90c0c5d458a0d10b8bee74d97037bde8fb93e3ac6cde22249eb2cca6764ae2",
}
ETAPAS = ("home-fria", "casos-fria", "casos-quente", "retorno-quente")
FONTE = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 17)


def abrir(arquivo):
    with Image.open(arquivo) as foto:
        return foto.convert("RGB")


def original(pasta, nome, largura, recorte=None):
    arquivo = pasta / f"{nome}.png"
    if sha256(arquivo.read_bytes()).hexdigest() != REFERENCIAS[nome]:
        raise ValueError(f"SHA-256 divergente para {arquivo.name}")
    foto = abrir(arquivo)
    if recorte:
        foto = foto.crop(recorte)
    return foto.resize((largura, round(foto.height * largura / foto.width)), Image.Resampling.LANCZOS)


def painel(destino, colunas):
    largura = colunas[0][1].width
    if any(foto.width != largura for _, foto in colunas):
        raise ValueError("A referência e as capturas precisam ter a mesma largura útil")
    passo = largura + 16
    imagem = Image.new(
        "RGB", (passo * len(colunas) - 16, max(f.height for _, f in colunas) + 44), "#FAF7F2"
    )
    desenho = ImageDraw.Draw(imagem)
    for indice, (rotulo, foto) in enumerate(colunas):
        x = indice * passo
        desenho.text((x + 10, 12), rotulo, fill="#252D1C", font=FONTE)
        imagem.paste(foto, (x, 44))
    imagem.save(destino, quality=92, optimize=True)


def imagens(referencias, base, atual, saida):
    rodadas = [base, atual] if atual else [base]
    for ref, largura, recorte in [
        ("R8", 1440, None),
        ("R2", 1440, None),
        ("R9", 390, (1080, 44, 1284, 462)),
        ("R13", 390, (90, 682, 273, 1008)),
    ]:
        rotulo = "R2/R3" if ref == "R2" else ref
        colunas = [(f"{rotulo} · original", original(referencias, ref, largura, recorte))]
        for rodada in rodadas:
            dados = json.loads((rodada / "visual/prova.json").read_text())
            foto = abrir(rodada / f"visual/home-{largura}.png")
            colunas.append((dados["sha"][:8] + f" · Home · {largura} px", foto))
        painel(saida / f"{ref}-home-{largura}.jpg", colunas)

    if not atual:
        return
    dados = json.loads((atual / "visual/prova.json").read_text())
    for largura, dobra in [(1440, 900), (390, 844)]:
        foto = abrir(atual / f"visual/home-inteira-{largura}.png")
        amostra = next(a for a in dados["amostras"] if a["chave"] == "home"
                       and a["viewport"]["width"] == largura)
        titulos = {h["id"]: h["y"] for h in amostra["composicao"]}
        acima = dobra if largura == 390 else max(0, min(dobra, titulos.get("home-metodo", dobra)) - 56)
        foto.crop((0, acima, largura, foto.height)).save(
            saida / f"home-abaixo-da-dobra-{largura}.jpg", quality=92, optimize=True
        )
        if largura == 1440 and "home-metodo" in titulos:
            trecho = max(0, titulos["home-metodo"] - 45)
            ref = original(referencias, "R2", largura, (0, 626, 1586, 992))
            painel(saida / "R2-metodo-rede-acoes-1440.jpg", [
                ("R2/R3 · Método, equipe e ações", ref),
                (dados["sha"][:8] + " · Método, rede e ações",
                 foto.crop((0, trecho, largura, foto.height))),
            ])


def performance(prova, saida):
    matriz = prova / "matriz"
    ambiente = json.loads((matriz / "ambiente.json").read_text())
    destino = saida / ambiente["sha"][:8]
    destino.mkdir(exist_ok=True)
    amostras = []
    agregados = {}
    for linha in (matriz / "medicoes.jsonl").read_text().splitlines():
        item = json.loads(linha)
        cenario = item["cenario"]
        if (cenario["atraso"], cenario["extra"]) != (300, "normal"):
            continue
        for fase in item["fases"]:
            if fase["etapa"] not in ETAPAS:
                continue
            api = [r for r in fase["requisicoes"] if r["tipo"] == "api"]
            amostras.append({
                "cenario": cenario, "viewport": fase["viewport"], "etapa": fase["etapa"],
                "marcos": fase["marcos"], "api": api,
            })
            chave = (fase["viewport"]["width"], fase["etapa"])
            agregados.setdefault(chave, []).append(
                (fase["marcos"]["acao"]["ms"], sum(r["metodo"] == "GET" for r in api))
            )
    if len(amostras) != 24 or any(len(serie) != 3 for serie in agregados.values()):
        raise ValueError("Série incompleta. São necessárias três amostras por etapa e largura.")
    (destino / "matriz-300.jsonl").write_text(
        "".join(json.dumps(x, ensure_ascii=False) + "\n" for x in amostras)
    )
    (destino / "ambiente-matriz.json").write_text(
        json.dumps(ambiente, ensure_ascii=False, indent=2) + "\n"
    )
    linhas = [
        f"# Chromium · {ambiente['sha'][:8]} · fixture a 300 ms",
        "",
        "| Largura | Etapa | Mediana em ms (mín–máx) | GETs de API por amostra |",
        "| ---: | --- | ---: | --- |",
    ]
    for (largura, etapa), serie in sorted(agregados.items()):
        tempos, gets = zip(*serie)
        linhas.append(
            f"| {largura} | {etapa} | {median(tempos):.1f} ({min(tempos):.1f}–{max(tempos):.1f}) "
            f"| {', '.join(map(str, gets))} |"
        )
    (destino / "matriz-300.md").write_text("\n".join(linhas) + "\n")


def acoes(prova, saida):
    resultado = json.loads((prova / "visual/prova.json").read_text())
    destino = saida / resultado["sha"][:8]
    destino.mkdir(exist_ok=True)
    linhas = [
        f"# Ações no build {resultado['sha'][:8]}",
        "",
        "Cada linha registra uma abertura, sem confirmar formulários. Os GETs da abertura "
        "começam no CTA e incluem o seletor quando há escolha de caso.",
        "",
        "| Largura | Ação acionada | Seletor | Destino e foco | GETs da abertura |",
        "| ---: | --- | --- | --- | ---: |",
    ]
    for item in resultado["amostras"]:
        if "cta" not in item:
            continue
        largura = item["viewport"]["width"]
        seletor = item.get("seletor", {}).get("titulo", "—")
        foco = item["destino"]["medida"].get("foco") or "—"
        gets = sum(r["metodo"] == "GET" for r in item["pedidos"])
        titulo = item["destino"]["titulo"]
        if (prova / f"visual/{item['chave']}-{largura}.png").exists():
            titulo = f"[{titulo}](capturas/{item['chave']}-{largura}.png)"
        linhas.append(f"| {largura} | {item['cta']} | {seletor} | {titulo} · `{foco}` | {gets} |")
    (destino / "acoes.md").write_text("\n".join(linhas) + "\n")


def relatar_http(prova, saida):
    arquivo = prova / "http/prova.json"
    if not arquivo.exists():
        return
    dados = json.loads(arquivo.read_text())
    if dados["falhas"]:
        raise ValueError("A prova HTTP tem falhas")
    destino = saida / dados["sha"][:8]
    destino.mkdir(exist_ok=True)
    linhas = [
        f"# Chromium sobre HTTP · {dados['sha'][:8]}",
        "",
        f"Chromium {dados['chromium']}, Node {dados['node']}. Cada visita abriu a rota real "
        "de bootstrap do servidor manual, que configurou a conta fictícia. "
        "O servidor respondeu as chamadas de API em loopback. Antes do bootstrap, "
        "a mesma origem devolveu 401 a GET /api/sessao sem cookie. "
        "As portas abaixo registram a execução e foram encerradas ao fim.",
        "",
        "| Largura | Perfil | Ação | Endereço local usado | Captura |",
        "| ---: | --- | --- | --- | --- |",
    ]
    for a in dados["amostras"]:
        largura = a["viewport"]["width"]
        chave = a["chave"]
        nome = f"negativa-{a['perfil']}" if chave == "negativa" else chave
        destino_ui = "Negativa" if chave == "negativa" else a["destino"]["titulo"]
        foto = f"http/capturas/{nome}-{largura}.png"
        linhas.append(
            f"| {largura} | {a['perfil']} | {a.get('cta', 'Negativa')} | "
            f"`{a['enderecoSessao']}` | [{destino_ui}]({foto}) |"
        )
    (destino / "http.md").write_text("\n".join(linhas) + "\n")


cli = ArgumentParser(description="Compara a Home e as três amostras por etapa sob 300 ms.")
cli.add_argument("referencias", type=Path)
cli.add_argument("base", type=Path, help="Pasta com matriz/ e visual/")
cli.add_argument("saida", type=Path)
cli.add_argument("--integrado", type=Path, help="Pasta com matriz/ e visual/")
args = cli.parse_args()
args.saida.mkdir(parents=True, exist_ok=True)
for rodada in (args.base, args.integrado):
    if rodada:
        performance(rodada, args.saida)
        acoes(rodada, args.saida)
        relatar_http(rodada, args.saida)
imagens(args.referencias, args.base, args.integrado, args.saida)
