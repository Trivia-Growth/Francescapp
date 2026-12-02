# Home e navegação · linha de base

Código de produto medido em `6743aee95f8a79e87bd24b70c5ca8b60003b6210` (#150). Recorte do item 1 do plano por tela e do feedback de Lucas de 02/12. O pedido foi alinhar cabeçalho e conteúdo, trazer a busca para o cabeçalho e mostrar mais destinos úteis na lateral. A tabela de pessoas e a composição do portal familiar pertencem a entregas seguintes. [Estado do OpenSpec](../../../openspec/changes/redesign-experiencia-francescato/estado.md) · [Gabarito](../gabarito-visual.html)

## Comparação na mesma largura útil

| Visita | Referência e tela real da base |
| --- | --- |
| Profissional, 1440 × 900 | [R8 e Home](R8-profissional-chegada-1440.jpg) · [Sobreposição a 50%](R8-sobreposicao-6743aee9.jpg) |
| Profissional, 390 × 844 | [R9 e Home](R9-profissional-chegada-390.jpg) · [Sobreposição a 50%](R9-sobreposicao-6743aee9.jpg) |
| Família, 1440 × 900 | [R7 e chegada](R7-familia-chegada-1440.jpg) · [Sobreposição a 50%](R7-sobreposicao-6743aee9.jpg) |
| Família, 390 × 844 | [R6 e chegada](R6-familia-chegada-390.jpg) · [Sobreposição a 50%](R6-sobreposicao-6743aee9.jpg) |

Os arquivos do checkout coincidem byte a byte com os originais em `~/.orca/bots/devinho/reports/francescapp-redesign-referencias`. O gerador verifica os hashes completos, redimensiona a referência proporcionalmente e conserva a captura do Chromium no tamanho nativo. As sobreposições alinham as origens e usam a área comum. A moldura e a barra de status do aparelho foram retiradas dos recortes móveis. R9 é especificamente o telefone **Home (Equipe)** no alto do mosaico. [Registro dos originais](../../../openspec/changes/redesign-experiencia-francescato/referencias-visuais.md) · [Gerador e coordenadas](montar-evidencias.py)

| Ref. | Arquivo do dono → checkout | SHA-256 |
| --- | --- | --- |
| R8 | `21.png` → `referencias/R8.png` | `180035b96fbdeab57d4051c421b472d60fdefbc99492260044b63e8ba2161167` |
| R9 | `22.png` → `referencias/R9.png` | `4126945c696b13d835ab6257b76f3879871eba8790ac584c81703053d155ee5a` |
| R7 | `20.png` → `referencias/R7.png` | `ed5d01420bc146aec910e843f5884734debb285be00259449341db1a382107cb` |
| R6 | `19.png` → `referencias/R6.png` | `59386bc1d63383d29bb4a8e190acf8c7f1e93e55a8b61e1f06ffe49149d64f11` |

### O que a base mostra

- **Desktop.** Em 1440 px, a lateral mede 236 px, a barra mede 68 px e o banner começa em x=267,7 e y=68. A marca textual já divide o eixo esquerdo do banner. R8 põe a busca nesse eixo e contém mais destinos. A base deixa nesse lugar a marca textual, com Avisos e Conta agrupados à direita. A lateral profissional mostra Seu dia, Pessoas acompanhadas, Administração e Como funciona. [Chegada profissional em 1440](6743aee9/capturas/profissional-chegada-1440.png)
- **Celular.** Em 390 px, menu e banner começam em x=16. A primeira pessoa da fila começa em y=581,5 e o centro do link está livre. Em 320 × 740, o atalho **Abrir casos** está na primeira dobra, enquanto a primeira pessoa começa em y=711,3 e exige rolagem. Nas seis combinações de perfil e largura, o documento não teve excesso horizontal. As duas gavetas de 320 px também couberam e **Mais** recuperou o foco após Escape. [Home 320](6743aee9/capturas/profissional-chegada-320.png) · [Mais profissional](6743aee9/capturas/profissional-mais-390.png) · [Mais familiar](6743aee9/capturas/familia-mais-390.png)
- **Cores e fontes.** O Chromium carregou Cormorant Garamond e DM Sans. A saudação mede 42 px no desktop e 32 px no celular. A casca usa marfim `#FAF7F2`, papel `#FDFBF7` e oliva `#252D1C`. A borda do painel da fila usa `#E7E1D7`. O ativo desktop usa `#7D6634` com texto `#FDFBF7`, contraste de texto de 5,32:1 na cor plana. O ativo profissional móvel usa superfície `#F1E7D6` com sublinhado, enquanto o familiar mantém oliva e dourado. A bancada usa o contraste das cores computadas e as capturas para ler as superfícies com imagem. [Medições computadas](6743aee9/interacoes.json)
- **Família e perfis.** A chegada com vínculo mostra a ficha de Dados, com **Ver plano**, e usa três GETs, todos familiares. R6 e R7 orientam a ordem visual do portal familiar futuro. O teste de Configuração na mesma sessão deixou a seção fora da interface e sem GET administrativo. A família caiu na Carteira. O profissional viu Financeiro, já permitido pela audiência da fixture, com o fragmento solicitado preservado. [Chegada familiar em 390](6743aee9/capturas/familia-chegada-390.png) · [Rede da negativa](6743aee9/interacoes.json)

## Consumo e tempo da base

Build real servido pelo Vite preview em loopback. Chromium **159.0.8154.6**, Node **22.23.5**, perfil **Profissional**, `francescato-fixture.mjs` (blob `fa2189f3`) com cache HTTP desativado e Service Worker bloqueado. A matriz da fatia 1 terminou com código 0 em **78 contextos e 154 fases**. A série normal usa contextos novos e **três amostras por largura e atraso** (0, 300 e 1.200 ms por API). A busca de destinos ainda está ausente na base. [Ambiente](6743aee9/ambiente.json) · [Série completa do recorte](6743aee9/serie.md) · [Pedidos e quadros por amostra](6743aee9/serie.jsonl)

| Etapa com 300 ms por chamada | 390 px, mediana (intervalo) | 1440 px, mediana (intervalo) | GETs |
| --- | ---: | ---: | ---: |
| Home fria até a primeira ação da fila | 939,7 (934,0–986,7) ms | 953,9 (943,9–960,2) ms | 8 |
| Casos frio até a primeira linha | 922,6 (913,3–933,3) ms | 935,2 (931,6–943,5) ms | 7 |
| Home → Casos, linha disponível | 61,9 (61,6–62,5) ms | 61,0 (45,0–61,2) ms | 2 |
| Ficha → mesma lista, linha disponível | 46,5 (46,1–46,5) ms | 45,3 (37,1–46,1) ms | 4 |

A Home inicia a página de pendências abertas **32,5–43,7 ms** após o fim do GET de sessão. A sessão dura **305,2–308,0 ms** no transporte desta amostra, a página **324,5–333,8 ms** e o primeiro quadro da ação vem **6,9–23,9 ms** depois do corpo da página. A primeira linha de Casos vem **2,2–14,1 ms** depois do corpo da lista geral. No retorno a lista retida permite agir com os GETs de atualização ainda em voo. A referência histórica de **720–725 ms** e a banda aceita de **924–990 ms** pertencem à régua de Casos frio. Home tem seu próprio marco e seu próprio recorte de dados. [Série anterior](../evidencias-fatia-1/revisao-visual/README.md#tempos-frios-e-quentes)

## Como Lucas testa no mesmo fixture

Em um checkout local do SHA a testar, com o Node e as dependências do lockfile, gere o build uma vez. O servidor manual imprime o endereço `127.0.0.1` para abrir no Chromium. Use 1440 × 900 e 390 × 844. Para conferir a menor largura, repita a 320 × 740.

```sh
umask 077
prova=$(mktemp -d "$HOME/.cache/home-navegacao.XXXXXX")
export TMPDIR="$prova"
scripts/local/com-trava.sh build-web scripts/local/guarda-local.sh \
  pnpm run build:web --outDir "$prova/build"
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/francescato-manual.mjs \
  "$prova/build" profissional normal
```

1. Na entrada `/_francescato`, confira se o início do cabeçalho acompanha o eixo do conteúdo. Confira o estado ativo de **Seu dia**, os destinos da lateral no desktop e **Mais** no celular. Em 390 px, a primeira ação da fila deve ficar disponível na primeira dobra com o centro livre. A 320 px confira pelo menos **Abrir casos** na dobra. Abra Mais, confira a folha e use Escape para voltar ao acionador.
2. No integrado, abra a busca do cabeçalho com Tab e Enter. O foco vai ao campo, cujo texto indica que a busca é por destinos. Digite o nome da página **Pessoas acompanhadas** e confira o resultado. Digite `zzz-destino-inexistente` e confira o estado vazio. `Configuração` também deve ficar sem resultado no perfil profissional. Escape fecha e devolve foco visível. No celular, abra e feche por toque. Repita a 320 px para conferir o encaixe do campo e da folha.
3. No painel Rede, aguarde a Home terminar, limpe a lista e repita abrir, digitar e fechar. As interações da busca devem gerar zero GET. Selecione o destino da lista de pessoas. Confira a navegação e somente as leituras permitidas do destino. Confira o novo ativo único. A busca deve fechar e reabrir vazia ao voltar a Seu dia.
4. Digite `/#administracao/configuracao` no mesmo endereço de loopback com a sessão profissional. Configuração deve permanecer indisponível, sem consulta ao endpoint. A fixture já permite Financeiro, que pode ser a área acessível usada pelo roteador como alternativa.
5. Encerre o servidor e repita o comando com `familia normal`. Abra a entrada, aguarde **Meu acompanhamento** e confira o vínculo fictício e **Ver plano**. A barra e Mais oferecem destinos da família. A entrada direta em Configuração deve deixar a administração oculta. Na aba Rede, a chegada e a negativa só podem usar API familiar. O roteiro confirma a projeção sob as respostas da fixture. [Prova conectada da fatia 1](../evidencias-fatia-1/autorizacao-integrada/README.md)

## Repetir a coleta no integrado

Use o checkout isolado do SHA de produto enviado pela coordenação com os dois roteiros de evidência presentes. Crie outro diretório de temporários em disco home e rode o mesmo build do roteiro manual. A matriz preserva as séries de 0, 300 e 1.200 ms. A prova visual usa 300 ms, uma visita por perfil e largura. Em `--base`, ela verifica a ausência da busca. Use `--integrado` para os controles novos.

```sh
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/francescato.mjs \
  "$prova/build" "$prova/matriz"
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/home-navegacao-francescato.mjs \
  "$prova/build" "$prova/visual" --integrado
python3 docs/auditoria-visual-2026-12/evidencias-home-navegacao/montar-evidencias.py \
  docs/auditoria-visual-2026-12/referencias "$prova_base" "$prova/paineis" --integrado "$prova"
```

Ao receber o SHA integrado, conferir a interface em Chromium e registrar os ajustes observados entre capturas, com a busca aberta, vazia e com foco restaurado, fotos de Mais e os GETs por interação e navegação. O aceite da fatia depende dessa rodada no SHA entregue.
