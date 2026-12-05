# Detalhe da equipe · revalidação em a593be2b

Rodada de 02/12/2026. Frontend `a593be2bad47b2679e80c4b29876c2726c77b01a`, backend local `d6b41199430147e7367d3247e405a151a038d0c5`, Node 22.23.5 e Chromium 159.0.8154.6. A passagem conectada usou a Carteira rica ON. A medição comparativa e a varredura de CSP usaram OFF. [Comparativos existentes de R5/R9/R13](visual-647f09f6/README.md) · [Prova anterior](README.md#prova-de-autorização-e-gravação)

## Roteiro para Lucas

Com Node 22 e as dependências do lockfile instaladas, execute na raiz da worktree do #181. A demonstração usa pessoas fictícias e imprime o endereço local para abrir no navegador.

```sh
umask 077
mkdir -p "$HOME/.cache"
export TMPDIR=$(mktemp -d "$HOME/.cache/detalhe-demo.XXXXXXXX")
build_off="$TMPDIR/detalhe-final"
VITE_FFCM_LISTA_CASOS_RICA=false scripts/local/com-trava.sh build-web scripts/local/guarda-local.sh pnpm run build:web --outDir "$build_off"
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/detalhe-francescato-manual.mjs \
  "$build_off" case_manager etapa-incerta
```

1. Abra o endereço de loopback impresso. Entre em **Pessoas acompanhadas** e abra a primeira pessoa. Na Visão, confirme **Sem etapa registrada**, o andamento de 1 de 2 objetivos e **Ver histórico de etapas**.
2. Em **Alterar etapa**, escolha **Diagnóstico**, informe um motivo fictício e salve. Ao aparecer **Conferir a mesma solicitação**, mude para outra aba e volte. Aguarde a Ficha reaparecer. O histórico volta fechado. A etapa e o motivo da intenção continuam disponíveis, e a nova tentativa depende do clique.
3. Clique **Conferir a mesma solicitação**. A etapa deve aparecer como **Diagnóstico**. Abra **Ver histórico de etapas** e confira uma mudança. Em **Ver histórico completo**, use Enter para abrir a Linha do tempo com foco no título da Ficha. Ctrl+clique abre o endereço em outra guia.
4. Reinicie com `administrador normal` para editar uma etapa desde a Visão. Em `profissional normal`, confira a leitura sem **Alterar etapa**. Abra o endereço fictício sem vínculo impresso no terminal. A Ficha não abre. Em `familia normal`, o vínculo abre a projeção familiar sem editor ou histórico de etapas.
5. Em `administrador etapas-fechadas`, as regiões de Etapa e Andamento ficam fora da Visão. `expirar-sessao` no terminal simula um 401 ao revalidar. Encerre cada sessão fictícia com Ctrl+C.

A apresentação grava apenas em memória. A negativa real foi exercitada separadamente na pilha descartável. [Demonstração conferida em Chromium](a593be2b/manual-off.txt) · [Roteiro completo do laboratório](README.md#reproduzir)

## Percurso conectado

| Prova | Resultado |
| --- | --- |
| Escrita e resposta perdida | O POST autorizado do CM chegou ao handler, confirmou a transição no PostgreSQL e respondeu 200 na versão 1. O navegador perdeu essa resposta depois do commit, por interceptação de transporte. |
| Volta à aba | O Chromium recebeu os eventos de aba oculta e visível do roteiro. A Ficha foi recolhida e o retorno confirmou sessão, vínculo e a etapa atual com 200. A etapa retornou versão 1 com `pode_alterar: true`. O cookie permaneceu igual e o motivo pendente só voltou ao DOM acessível com a autorização confirmada. O navegador continuou com um POST até a ação manual. |
| Recusa da fonte de Andamento | O progresso anterior de 1/2 saiu do DOM acessível, e o histórico voltou fechado. Uma negativa 403 injetada apenas na fonte de Andamento iniciou outra consulta de vínculo real, com resposta retida. Durante essa espera o editor reapareceu habilitado, sem os dados antigos do Andamento ou o histórico aberto. Após liberar o vínculo 200, o Andamento mostrou a negativa local. |
| Mesma intenção | O retry explícito enviou o mesmo corpo e a mesma chave, retornou 200 na versão 1 e manteve uma única transição ligada ao evento de auditoria original. O banco também registrou o evento permitido da solicitação de replay, totalizando dois eventos de solicitação e uma única gravação. |
| Negativas e revogação | Outra intenção com versão antiga retornou 409. Sem sessão, as leituras retornaram 401. Vínculo revogado, outro caso e escrita sem alçada retornaram 403. A família autorizada recebeu só a etapa na leitura HTTP. Com a flag do servidor fechada, os recursos de Etapas retornaram 404. O Chromium perdeu a Ficha após revogação real, com sessão 200 e cookie mantido. |
| Carteira rica ON | O candidato abriu a busca rica do #177 com POST autorizado 200. A jornada entrou na Ficha, voltou com foco na mesma linha e retirou a Ficha após a revogação. A Ficha familiar ficou sem editor, histórico interno ou pedidos às rotas de Etapas. |

O evento de visibilidade foi induzido no DOM do Chromium. A sessão, os vínculos, a audiência da Etapa, as requisições de replay e a auditoria vieram dos handlers e do PostgreSQL reais do laboratório. Somente a negativa da fonte de Andamento foi simulada. As duas execuções conectadas saíram com código 0 e encerraram a pilha. O servidor é o mesmo da [suíte SQL registrada anteriormente](sql.txt). Auth, Edge e banco rodaram em loopback. Google e Agenda externa usaram os adaptadores fictícios. [Ciclo e auditoria](a593be2b/conectada.txt) · [Prova focada com Carteira ON](a593be2b/on.txt)

## Consumo com 300 ms por resposta

Três contextos por combinação, com o perfil administrativo e o build OFF. O atraso vale para cada resposta de API, inclusive sessão. Assets usam o tempo local. A entrada é o link direto para a Visão. **Ida ao Plano** mede a ativação desse painel até a saída da Visão. A volta usa o histórico do navegador e começa logo após ativar a seção, com os módulos já carregados. Os GETs abaixo contam os pedidos iniciados. A disponibilidade do editor de Etapa só é comparável entre os builds do #181.

| Build | Largura | Título a frio | Atalho do Plano a frio | Resposta de Etapa a frio | Editor de Etapa a frio | Ida ao Plano | Atalho do Plano na volta | Editor de Etapa na volta |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Main `cd1a1143` | 390 | 966 (948–1.018) | 985 (966–1.033) | — | — | 72 (68–86) | 27 (19–29) | — |
| Main `cd1a1143` | 1440 | 981 (966–992) | 1.001 (984–1.008) | — | — | 75 (68–86) | 29 (28–31) | — |
| `a638ba82` | 390 | 966 (963–1.027) | — | 1.293 (1.287–1.352) | 1.309 (1.304–1.369) | — | — | 342 (339–348) |
| `a638ba82` | 1440 | 975 (962–981) | — | 1.300 (1.285–1.305) | 1.316 (1.302–1.327) | — | — | 343 (342–345) |
| `a593be2b` | 390 | 989 (973–1.329) | 1.020 (1.002–1.364) | 1.316 (1.301–1.666) | 1.335 (1.321–1.685) | 79 (77–84) | 41 (29–46) | 352 (335–355) |
| `a593be2b` | 1440 | 976 (966–978) | 1.009 (995–1.010) | 1.304 (1.292–1.307) | 1.310 (1.309–1.325) | 80 (73–82) | 45 (32–46) | 340 (339–354) |

Tempos em ms, mediana (mín–máx). O título em `a638ba82` é a marca de publicação da casca da Ficha da série anterior. O atalho comum do Plano mediu +35 ms a 390 px e +8 ms a 1440 px no candidato contra a main. Na série do editor, a amostra mais lenta a 390 px recebeu a resposta de Etapa em 1.666 ms e liberou o editor em 1.685 ms. As faixas mostram a variação do laboratório com três amostras por célula. A prova não isola CPU de aparelho ou rede externa. [Main](a593be2b/medir-main-off.json) · [Série anterior](medir-candidato.json) · [Candidato](a593be2b/medir-candidato-off.json)

| Build | Frio | Ida ao Plano | Volta à Visão | Fontes por caso na Visão |
| --- | ---: | ---: | ---: | ---: |
| `cd1a1143` | 12 GETs | 2 GETs | 4 GETs | 4 |
| `a638ba82` | 17 GETs | — | 9 GETs | 9 |
| `a593be2b` | 17 GETs | 2 GETs | 9 GETs | 9 |

A entrada fria inclui sete GETs da sessão e da casca mais um catálogo de responsáveis. Os quatro GETs por caso da main foram pendências, dados administrativos do paciente, plano e anamnese. O candidato acrescentou uma leitura para cada fonte de Etapa, Andamento, Linha do tempo, Rede e Documentos. Os dois GETs da ida consultaram o plano do caso e o catálogo de campos extras do plano. O retorno à Visão revalidou as fontes da seção, dispensando sessão, catálogo e sondagens compartilhadas na mesma navegação. Diário e histórico de etapas tiveram zero GETs nas fases medidas antes da decisão explícita.

### D8 e CSP

| Build OFF | JS inicial em gzip -9 | Saldo sobre 179,1 KiB | Adicional na Visão | Adicional até a volta do Plano |
| --- | ---: | ---: | ---: | ---: |
| Main `cd1a1143` | 220,65 KiB | +41,55 KiB | 12,62 KiB | 19,14 KiB |
| `a638ba82` | 224,04 KiB | +44,94 KiB | 17,42 KiB | 27,86 KiB |
| `a593be2b` | 224,91 KiB | +45,81 KiB | 17,86 KiB | 28,29 KiB |

No candidato, o inicial subiu 0,87 KiB desde `a638ba82` e 4,25 KiB desde a main. Os scripts adicionais da Visão aumentaram 0,43 KiB desde a série anterior. O orçamento usa scripts e preloads do HTML no inicial e chunks observados no percurso da Ficha no adicional. [Critério D8](../../../openspec/changes/archive/2026-12-01-migrar-interface-para-react/design.md#d8--peso-do-pacote)

A varredura oficial OFF passou de novo. Trusted Types recusou atribuição direta de HTML e a varredura cobriu 19 seções da Ficha e 13 áreas administrativas sem violações inesperadas, além da recusa e recuperação da Carteira inválida. O smoke focal em 390 e 1440 px atravessou o editor, cancelamento de histórico e da prévia, o Diário por ação e os links nativos de Histórico, incluindo foco no título na mesma guia e navegação em nova guia. [CSP](a593be2b/csp-off.txt) · [Smoke](a593be2b/smoke-off.json)

## Reprodução local

Siga os [comandos de build](README.md#reproduzir) nas worktrees dos SHAs indicados. Use `VITE_FFCM_LISTA_CASOS_RICA=false` para as duas medições. No checkout privado de servidor, passe o build candidato ON e adicione `FFCM_LISTA_CASOS_RICA=true FFCM_PROVA_DETALHE_CICLO=1` ao `env -i` do launcher. O perfil da passagem com Carteira rica usa o backend da mesma árvore. Para repetir só essa passagem, troque a segunda variável por `FFCM_PROVA_DETALHE_NAVEGACAO=1`.

```sh
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types "$roteiros/detalhe-francescato.mjs" \
  "$build_off" "$TMPDIR/medir" a593be2bad47b2679e80c4b29876c2726c77b01a medir

scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types "$roteiros/detalhe-francescato.mjs" \
  "$build_main_off" "$TMPDIR/medir-main" cd1a11431b9af84b4cf7f8b4c2adfad858dc3a0f medir-main
```

A varredura `trusted-types-producao.mjs` usa o build OFF em `web/dist` de um checkout privado do candidato, sob a mesma guarda e trava de Chromium. Cada evidência acima registra a árvore usada e os comandos bem-sucedidos saíram com código 0.
