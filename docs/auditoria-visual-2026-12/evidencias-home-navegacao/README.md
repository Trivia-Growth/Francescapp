# Home e navegação · prova na base e no integrado

Código de produto medido em `6743aee95f8a79e87bd24b70c5ca8b60003b6210` (#150). Recorte do item 1 do plano por tela e do feedback de Lucas de 02/12. O pedido foi alinhar cabeçalho e conteúdo, trazer a busca para o cabeçalho e mostrar mais destinos úteis na lateral. A tabela de pessoas e a composição do portal familiar pertencem a entregas seguintes. [Estado do OpenSpec](../../../openspec/changes/redesign-experiencia-francescato/estado.md) · [Gabarito](../gabarito-visual.html)

Rodada comparável no SHA de produto `ebbc8e77eda7c1b31f404101728aeeda2db2c4ea`. A mesma versão de Chromium, o mesmo script de matriz e a mesma fixture foram usados nos dois builds.

## Comparação na mesma largura útil

| Visita | Original, tela da base e tela integrada |
| --- | --- |
| Profissional, 1440 × 900 | [R8 e Home](R8-profissional-chegada-1440.jpg) · Sobreposição [base](R8-sobreposicao-6743aee9.jpg) e [integrado](R8-sobreposicao-ebbc8e77.jpg) |
| Profissional, 390 × 844 | [R9 e Home](R9-profissional-chegada-390.jpg) · Sobreposição [base](R9-sobreposicao-6743aee9.jpg) e [integrado](R9-sobreposicao-ebbc8e77.jpg) |
| Família, 1440 × 900 | [R7 e chegada](R7-familia-chegada-1440.jpg) · Sobreposição [base](R7-sobreposicao-6743aee9.jpg) e [integrado](R7-sobreposicao-ebbc8e77.jpg) |
| Família, 390 × 844 | [R6 e chegada](R6-familia-chegada-390.jpg) · Sobreposição [base](R6-sobreposicao-6743aee9.jpg) e [integrado](R6-sobreposicao-ebbc8e77.jpg) |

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

### O que mudou no integrado

- **Cabeçalho e lateral.** O campo de busca de 464 × 44 px começa em x=267,7, no mesmo eixo do banner no desktop. A Conta termina em x=1.408,3, alinhada ao fim do banner. A lateral mantém 236 px, ganha **Consultar documentos** e **Abrir agenda** para o profissional desta fixture e aponta **Administração** para Financeiro, a área permitida. Seu dia é o único ativo na Home. Pessoas acompanhadas é o único ativo após a navegação. Cormorant Garamond, DM Sans, oliva, marfim e a foto da poltrona preservam a composição da base. [Home desktop](ebbc8e77/capturas/profissional-chegada-1440.png) · [Destino ativo](ebbc8e77/capturas/profissional-casos-ativo-1440.png)
- **Celular.** A lupa acrescenta um alvo de 44 × 44 px. O menu e o banner mantêm x=16 e a distância entre o cabeçalho e o banner passa de 12 a 8 px. A primeira ação da fila em 390 px chega livre no primeiro quadro, em y=521 nas três amostras de 300 ms. Com os painéis concluídos, começa em y=577,5, ante 581,5 na base. Mais oferece as duas ações adicionadas à lateral, além dos destinos anteriores, e recupera o foco após Escape. [Home 390](ebbc8e77/capturas/profissional-chegada-390.png) · [Mais profissional](ebbc8e77/capturas/profissional-mais-390.png)
- **320 px.** A chegada, a busca aberta e Mais couberam sem excesso horizontal. **Abrir casos** permanece na primeira dobra. A primeira pessoa da fila começa em y=707,3 e exige rolagem. Os subtítulos dos dois atalhos partidos no meio das palavras já aparecem assim na base. As caixas da marca e da lupa se sobrepõem em 3,2 px. Na captura, há espaço entre os desenhos, e a lupa manteve toque e foco. [Home 320](ebbc8e77/capturas/profissional-chegada-320.png) · [Busca aberta 320](ebbc8e77/capturas/profissional-busca-aberta-320.png)
- **Família.** A busca faz parte da casca de equipe. A família chegou à ficha autorizada com Meu acompanhamento ativo e os mesmos três GETs familiares nas três larguras. Em Mais, viu Plano de cuidado, Orientações, Relatórios do cuidado e Como funciona. O acesso direto a Configuração devolveu à Carteira, sem consulta administrativa. No profissional, o roteador manteve o fragmento e abriu Financeiro, sem consulta a Configuração. [Mais familiar 320](ebbc8e77/capturas/familia-mais-320.png) · [Chegadas e negativas](ebbc8e77/interacoes.json)

### Busca e rede

| Estado | 1440 px | 390 px |
| --- | --- | --- |
| Aberta, com escopo e destinos | [Captura](ebbc8e77/capturas/profissional-busca-aberta-1440.png) | [Captura](ebbc8e77/capturas/profissional-busca-aberta-390.png) |
| Nenhum destino encontrado | [Captura](ebbc8e77/capturas/profissional-busca-vazia-1440.png) | [Captura](ebbc8e77/capturas/profissional-busca-vazia-390.png) |
| Fechada com foco restaurado | [Captura](ebbc8e77/capturas/profissional-busca-foco-restaurado-1440.png) | [Captura](ebbc8e77/capturas/profissional-busca-foco-restaurado-390.png) |

A prova passou em seis visitas de perfil e largura. Nas **22 etapas de interação com a busca**, as janelas de 600 ms contaram **zero pedidos** ao abrir, digitar, tentar Configuração, fechar ou reabrir e filtrar. A seleção de Pessoas acompanhadas por teclado no desktop e por toque nas duas larguras móveis fez somente `GET /api/pacientes` e `GET /api/pacientes/resumo`, com 200. O desktop também carregou a imagem estática de Casos. O resultado abriu a página e a busca fechou. [Pedidos por interação e navegação](ebbc8e77/interacoes.json)

A primeira tentativa móvel percorreu a página inteira com Tab a partir de Mais e passou pela fila. O foco nos links de caso antecipou quatro chunks estáticos de Pendências e disparou a asserção de rede da prova. A repetição começou no botão de menu e percorreu a sequência real de Tab até a lupa, isolando a abertura da busca. A captura de Mais passou a esperar o realce nativo do toque se dissipar. Os ajustes foram no roteiro de medição.

## Consumo e tempo

Builds reais servidos pelo Vite preview em loopback. Chromium **159.0.8154.6**, Node **22.23.5**, perfil **Profissional**, `francescato-fixture.mjs` (blob `fa2189f3`) com cache HTTP desativado e Service Worker bloqueado. A matriz da fatia 1 terminou com código 0 nos dois SHAs, com **78 contextos e 154 fases por SHA**. A série normal usa contextos novos e **três amostras por largura e atraso** (0, 300 e 1.200 ms por API). [Ambiente da base](6743aee9/ambiente.json) · [Série completa da base](6743aee9/serie.md) · [Pedidos e quadros da base](6743aee9/serie.jsonl)

Tempos em ms no formato **base → integrado**, com mediana e intervalo. A contagem é de GETs da API, separada dos recursos do build.

| Etapa com 300 ms por chamada | 390 px | 1440 px | GETs nos dois SHAs |
| --- | ---: | ---: | ---: |
| Home fria até a primeira ação da fila | 939,7 (934,0–986,7) → 942,7 (929,6–954,7) | 953,9 (943,9–960,2) → 962,0 (934,9–989,8) | 8 |
| Casos frio até a primeira linha | 922,6 (913,3–933,3) → 958,4 (957,1–963,0) | 935,2 (931,6–943,5) → 947,1 (931,6–965,5) | 7 |
| Home → Casos, linha disponível | 61,9 (61,6–62,5) → 61,4 (61,0–94,3) | 61,0 (45,0–61,2) → 61,6 (45,1–62,0) | 2 |
| Ficha → mesma lista, linha disponível | 46,5 (46,1–46,5) → 62,2 (46,3–78,4) | 45,3 (37,1–46,1) → 45,2 (42,5–45,9) | 4 |

A Home inicia a página de pendências abertas **32,5–43,7 ms** após o fim do GET de sessão. A sessão dura **305,2–308,0 ms** no transporte desta amostra, a página **324,5–333,8 ms** e o primeiro quadro da ação vem **6,9–23,9 ms** depois do corpo da página. A primeira linha de Casos vem **2,2–14,1 ms** depois do corpo da lista geral. No retorno a lista retida permite agir com os GETs de atualização ainda em voo. A referência histórica de **720–725 ms** e a banda aceita de **924–990 ms** pertencem à régua de Casos frio. Home tem seu próprio marco e seu próprio recorte de dados. [Série anterior](../evidencias-fatia-1/revisao-visual/README.md#tempos-frios-e-quentes)

No integrado, o GET de sessão na Home durou **306,3–316,9 ms**, a página de pendências iniciou **33,7–38,8 ms** após a confirmação e levou **324,1–343,3 ms**. O primeiro quadro da fila veio **10,0–22,3 ms** depois do corpo. A linha de Casos surgiu **4,3–17,5 ms** depois do corpo da lista geral. O trecho sequencial de confirmação do perfil permanece no caminho crítico. A mediana de Casos frio subiu **35,8 ms** no celular nesta série. A maior amostra de retorno foi **78,4 ms**, acima da banda móvel histórica de 45–63 ms, com a atualização em voo e a mesma contagem de GETs. Os três pontos por combinação mostram a variação observada. [Ambiente integrado](ebbc8e77/ambiente.json) · [Série comparável](ebbc8e77/serie.md) · [Amostras](ebbc8e77/serie.jsonl)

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

1. Na entrada `/_francescato`, confira se o início do cabeçalho acompanha o eixo do conteúdo. Confira o estado ativo de **Seu dia**, **Consultar documentos** e **Abrir agenda** na lateral do desktop e em **Mais** no celular. Em 390 px, a primeira ação da fila deve ficar disponível na primeira dobra com o centro livre. A 320 px, confira **Abrir casos** na dobra e role para alcançar a primeira pessoa. Abra Mais, confira a folha e use Escape para voltar ao acionador.
2. No integrado, use Tab para chegar ao campo **Buscar destinos** no desktop, ou ao botão de mesmo nome no celular. No botão, Enter abre o campo. Digite **Pessoas acompanhadas** e confira o resultado. Digite `zzz-destino-inexistente` e confira o estado vazio. `Configuração` também deve ficar sem resultado no perfil profissional. Escape fecha os resultados e devolve foco visível. No celular, abra e feche pelo ícone de busca e pelo **Fechar busca**. Repita a 320 px para conferir o encaixe do campo e da folha.
3. No painel Rede, aguarde a Home terminar, limpe a lista e repita abrir, digitar e fechar. As interações da busca devem gerar zero GET. Selecione o destino da lista de pessoas. Confira a navegação e somente as leituras permitidas do destino. Confira o novo ativo único. A busca deve fechar e reabrir vazia ao voltar a Seu dia.
4. Digite `/#administracao/configuracao` no mesmo endereço de loopback com a sessão profissional. Configuração deve permanecer indisponível, sem consulta ao endpoint. A fixture já permite Financeiro, que pode ser a área acessível usada pelo roteador como alternativa.
5. Encerre o servidor e repita o comando com `familia normal`. Abra a entrada, aguarde **Meu acompanhamento** e confira o vínculo fictício e **Ver plano**. A barra e Mais oferecem destinos da família. A entrada direta em Configuração deve deixar a administração oculta. Na aba Rede, a chegada e a negativa só podem usar API familiar. O roteiro confirma a projeção sob as respostas da fixture. [Prova conectada da fatia 1](../evidencias-fatia-1/autorizacao-integrada/README.md)

## Repetir a coleta no integrado

Use o checkout isolado do SHA de produto enviado pela coordenação com os dois roteiros de evidência presentes. Crie outro diretório de temporários em disco home e rode o mesmo build do roteiro manual. A matriz preserva as séries de 0, 300 e 1.200 ms. A prova visual usa 300 ms, uma visita por perfil e largura. Execute com `--base` em `6743aee9` e preserve os diretórios `matriz/` e `visual/` sob `$prova_base`. Use `--integrado` no SHA novo. O gerador precisa de Python, Pillow e DejaVu Sans.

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

As provas exercitam a interface e as respostas da fixture em loopback. O aceite visual continua com Lucas. Os artefatos registram os SHAs de produto medidos, a escala e o perfil de cada captura.
