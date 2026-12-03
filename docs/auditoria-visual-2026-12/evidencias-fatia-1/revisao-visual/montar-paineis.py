from argparse import ArgumentParser
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

cli = ArgumentParser(description='Compara fotos do mesmo build com os originais do gabarito.')
cli.add_argument('prova', type=Path, help='Diretório com as saídas matriz/ e interacoes/')
cli.add_argument('referencias', type=Path, help='Pasta dos PNGs originais do solicitante')
cli.add_argument('saida', type=Path, help='Pasta de destino dos painéis')
args = cli.parse_args()
shas = {
    json.loads((args.prova / serie / 'ambiente.json').read_text())['sha']
    for serie in ('matriz', 'interacoes')
}
if len(shas) != 1:
    cli.error('Matriz e interações precisam usar o mesmo SHA.')
sha = shas.pop()[:7]
args.saida.mkdir(parents=True, exist_ok=True)

amostras = [
    ('home-390', 'matriz', 'home-390', 22, 'R9 · Seu dia', (1067, 10, 1296, 476)),
    ('home-1440', 'matriz', 'home-1440', 21, 'R8 · Home', None),
    ('casos-390', 'matriz', 'casos-390', 26, 'R13 · Casos no telefone', (432, 655, 633, 1018)),
    ('casos-1440', 'interacoes', 'casos-administrador-1440', 17, 'R4 · Gestão de Casos', None),
    ('familia-390', 'interacoes', 'familia-com-vinculo-390', 19, 'R6 · Família no telefone', (32, 36, 867, 1724)),
    ('familia-1440', 'interacoes', 'familia-com-vinculo-1440', 20, 'R7 · Família no desktop', None),
    ('retorno-390', 'interacoes', 'retorno-paginado-390', 22, 'R9 · Casos no telefone', (1300, 10, 1520, 476)),
    ('retorno-1440', 'interacoes', 'retorno-paginado-1440', 17, 'R4 · Lista de Casos', None),
]

def comparar(ref, app, texto, app_rotulo, destino):
    largura = app.width
    gap = 20
    cabecalho = 48
    painel = Image.new('RGB', (2 * largura + gap, cabecalho + max(ref.height, app.height)), '#FAF7F2')
    painel.paste(ref, (0, cabecalho))
    painel.paste(app, (largura + gap, cabecalho))
    anotacao = ImageDraw.Draw(painel)
    fonte = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 17)
    for x, txt in [(10, texto), (largura + gap + 10, app_rotulo)]:
        anotacao.text((x, 15), txt, font=fonte, fill='#252D1C')
    painel.save(destino, quality=91, optimize=True)

for nome, pasta, captura, arquivo, ref_rotulo, recorte in amostras:
    width = int(nome.rsplit('-', 1)[1])
    ref = Image.open(args.referencias / f'{arquivo}.png').convert('RGB')
    if recorte:
        ref = ref.crop(recorte)
    ref = ref.resize((width, round(ref.height * width / ref.width)), Image.Resampling.LANCZOS)
    app = Image.open(args.prova / pasta / f'{captura}.jpg').convert('RGB')
    if app.width != width:
        cli.error(f'{captura} precisa ter {width} px de largura.')
    situacao = ' · Página 2' if nome.startswith('retorno') else ''
    comparar(ref, app, ref_rotulo, f'{sha} · {width} px{situacao}', args.saida / f'{nome}.jpg')
    if nome == 'home-1440':
        comparar(ref.crop((224, 60, 1024, 590)), app.crop((236, 68, 1036, 598)),
                 'R8 · Boas-vindas e ações', f'{sha} · Recorte sem ampliação', args.saida / 'detalhe-home.jpg')
    if nome == 'casos-1440':
        comparar(ref.crop((206, 70, 1006, 600)), app.crop((266, 78, 1066, 608)),
                 'R4 · Título, filtros e tabela', f'{sha} · Recorte sem ampliação', args.saida / 'detalhe-casos.jpg')
