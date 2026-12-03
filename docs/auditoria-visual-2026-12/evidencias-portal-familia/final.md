# Portal da família · rodada final

A rodada visual e os focais da revisão Spec no produto `6c1d393f` estão nas [pranchas R6/R7 e nos comparativos antes/depois](pranchas.md). A prova conectada de `20f492df` com o #184 permanece registrada separadamente.

Rodada de 02/12/2026. Frontend `20f492df5a2da7b6464c02ce48ce651514be2056` do #182, sobre a main `5c13ec41`. A prova conectada de Plano usa o servidor `76d8829c0d7b565fe72213524d9b63289299fcad` do #184, checkout local ainda fora da main no momento da prova. A linha de base `a8cf62db` e o servidor anterior `d6b41199` têm resultados separados. Node 22.23.5, Chromium 159.0.8154.6 e dados exclusivamente fictícios. [Linha de base e provas do servidor anterior](README.md) · [R6 original](../referencias/R6.png) · [R7 original](../referencias/R7.png)

## Plano familiar · contraste no laboratório

| Prova | Servidor anterior `d6b41199` | Servidor corrigido `76d8829c` |
| --- | --- | --- |
| Dedicada, caso vinculado | Plano respondeu 401 com o vínculo confirmado. | GET retornou 200 com o único objetivo público, na versão 1. O portal exibiu a descrição no Chromium. |
| Gerenciada, mesmo caso | Plano respondeu 200 e trouxe o objetivo público. | GET retornou 200, com a mesma projeção da dedicada e objetivo visível no portal após escolher a pessoa. |
| Objetivo que passou a privado | A prova anterior separou objetivo público e interno. | Um segundo objetivo foi semeado com versão 1 pública e versão 2 privada. Nenhuma versão desse objetivo entrou na lista familiar. |
| Caso alheio ou família sem vínculo | As negativas do feed e da marca foram registradas na base. | Plano retornou 403 para o outro caso da dedicada e para a conta sem vínculo. |
| Revogação na sessão dedicada | — | Com outro vínculo ainda vigente, o mesmo cookie manteve a sessão em 200, o Plano do caso revogado retornou 403 e o do outro caso retornou 200. Depois de revogar o último vínculo, sessão e Plano retornaram 401 sem dados. |

O roteador local trata o wildcard de Netlify como literal. Para testar a reconfirmação e a negativa individuais, o adaptador da prova mapeia `/api/familiar/pacientes/:paciente_id` ao handler real que já declara esse wildcard. O adaptador só carrega com a origem e a API em loopback e as integrações externas simuladas. As primeiras tentativas do build `3c76af86` sem esse mapeamento receberam 404 no vínculo pela pilha local. A fixture desse build exercitou separadamente o 401 isolado do Plano, com feed ainda operável quando sessão e vínculo reconfirmaram. [Prova real anterior](a8cf62db/http.txt) · [Primeiro build com fixture](3c76af86/fontes-fixture.json)

## Jornada conectada

Chromium executou o build do #182 a 1440 × 900 em loopback com Auth local, handlers Netlify em processo e PostgreSQL descartável. A família gerenciada sem vínculo viu a orientação neutra. A conta gerenciada com dois vínculos ficou na seleção até o clique. A sessão dedicada abriu a única pessoa. Nas três entradas houve zero tentativas de chamadas de equipe e do Diário. Nas telas que aguardavam a escolha de uma pessoa houve zero chamadas de feed ou Plano.

- **Marca e paginação.** A chegada fez GET e deixou a contagem de marcas em zero. A sessão dedicada leu 20 publicações e mais 3 com o cursor. Após clique explícito, o POST real respondeu 200 e gravou. A prova descartou a resposta no Chromium e o botão de nova tentativa reenviou o mesmo corte só após outro clique. O banco confirmou uma marca e um evento de auditoria. A conta gerenciada continuou com seus próprios novos e fez a segunda marca por ação explícita. A prova HTTP anterior cobre também a independência do outro caso e a rejeição de cursor reapresentado em outra família ou caso.
- **Revogação.** Na conta gerenciada, a perda de um vínculo manteve a sessão em 200 e fez a reconfirmação da pessoa retornar 403. A Ficha saiu e o outro vínculo permaneceu na lista. A prova atualizou a fixture por SQL e disparou o evento de retorno à aba para percorrer a reconfirmação real do frontend. A operação administrativa de revogar e a troca física de foco entre janelas ficaram fora desse percurso.
- **Flag fechada.** A prova fechou a flag do feed no banco. A rota foi consultada e a tela abriu os dados no modo compatível, sem ação de visto. A aba legada do Plano ainda carregou o objetivo publicado com resposta 200 na conta dedicada.
- **Sem consulta auditada.** A contagem de consultas do Diário no PostgreSQL ficou inalterada durante a rodada. O script observa requisições desde o início de cada sessão e aceita o GET familiar do Plano, servido sob o prefixo de pacientes.

Os dados do feed e as regras de publicação são reais nessa pilha. Google e Agenda externos usam adaptadores simulados. [Trilha conectada](20f492df/conectada.txt) · [Suíte SQL #178](a8cf62db/sql.txt)

## Navegador e orçamento

Matriz com `VITE_FFCM_LISTA_CASOS_RICA=false` nos dois builds. Três contextos Chromium novos por largura, família dedicada com um vínculo e 300 ms por resposta da API, incluindo a sessão. Assets carregaram no tempo do disco local. O título e a aba do Plano são marcos comuns. Os atalhos e a publicação são específicos do novo Portal. A ida abriu o Plano por comando explícito. A volta clicou a seção inicial na Ficha, no mesmo documento. [Medições da base](a8cf62db/medidas.json)

| Marcador | Base 390 | Portal 390 | Base 1440 | Portal 1440 |
| --- | ---: | ---: | ---: | ---: |
| Título e aba do Plano a frio | 980 (949–1.070) | 997 (986–1.076) | 988 (961–993) | 1.016 (980–1.022) |
| Primeiro atalho do Portal a frio | — | 1.030 (1.009–1.108) | — | 1.040 (1.003–1.051) |
| Primeira publicação acionável a frio | — | 1.347 (1.325–1.434) | — | 1.353 (1.317–1.372) |
| Título e aba do Plano na volta | 3 (1–10) | 8 (8–10) | 9 (2–14) | 9 (0–13) |
| Primeira publicação acionável na volta | — | 381 (364–382) | — | 373 (373–381) |

Mediana em ms (mín–máx). O título e a ação comum variaram +17 ms em 390 e +28 ms em 1440 na entrada. A primeira publicação ficou na primeira dobra nas seis amostras, com topo em 590 px a 390 × 844 e 617 px a 1440 × 900. A espera do feed e a do Plano foram exercitadas de forma independente em 390 e 1440. A fonte disponível apareceu enquanto a outra aguardava. A fixture também passou por Portal vazio, erro, 401 isolado do Plano e 404 do caminho compatível. [Matriz do Portal](20f492df/medidas.json) · [Smoke com fontes retidas](20f492df/smoke.json)

| Percurso | Base | Portal |
| --- | --- | --- |
| Frio, família dedicada com um vínculo | 3 GETs. Sessão, carteira e dados da pessoa. | 4 GETs. Sessão, carteira, feed e Plano. |
| Frio, gerenciada com zero ou vários, até decisão | 2 GETs. Sessão e carteira. | 2 GETs. Sessão e carteira. |
| Selecionar uma pessoa na conta de vários vínculos | 1 GET dos dados. | 1 GET de feed e 1 de Plano. |
| Ida ao Plano pela aba | 1 GET do Plano. | 1 GET do Plano. |
| Volta à seção inicial | 1 GET dos dados. | 1 GET de feed e 1 de Plano. |

As duas fontes novas foram lidas após escolher a pessoa e publicaram independentes. O próprio Plano continua com sua leitura ao abrir a seção. Nenhuma chegada ou volta enviou POST de visto. As trilhas tiveram zero chamadas de equipe e zero GET do Diário antes de ação explícita. A marca e a paginação foram verificadas separadamente em HTTP/Chromium.

### D8

| JS gzip -9, OFF | Base `a8cf62db` | Portal `20f492df` | Delta |
| --- | ---: | ---: | ---: |
| Inicial com preloads | 224,91 KiB | 226,49 KiB | +1,58 KiB |
| Chunks adicionais na entrada familiar | 10,17 KiB | 13,08 KiB | +2,91 KiB |
| Total adicional até voltar do Plano | 17,13 KiB | 20,06 KiB | +2,92 KiB |

O inicial ficou 47,39 KiB acima da referência histórica de 179,1 KiB. O JavaScript do Portal foi observado no custo adicional da rota, e os arquivos e bytes estão na matriz. Os valores valem para o build local e as flags medidas. Os tempos usam a fixture HTTP e mostram a faixa desta amostra, sem reproduzir rede ou CPU de aparelho. [Critério D8](../../../openspec/changes/archive/2026-12-01-migrar-interface-para-react/design.md#d8--peso-do-pacote)

### CSP e Trusted Types

A varredura oficial `scripts/prova-celular/trusted-types-producao.mjs`, executada com o build `20f492df` em `web/dist`, percorreu 19 seções da Ficha e 13 áreas administrativas, exigiu Trusted Types e exerceu a recuperação de carteira inválida após nova tentativa. O smoke específico do Portal também verificou Trusted Types em suas fixtures de fonte independente, erro, vazio e caminho compatível, sem outras violações antes da sonda. As duas execuções terminaram com código 0. [Gate CSP](20f492df/csp.txt) · [Smoke do Portal](20f492df/smoke.json)

## Abertura local

Com o build compilado em uma worktree própria, rode o [roteiro clicável por perfil](README.md#roteiro-clicável) com `gerenciado normal` ou `dedicado normal`. O launcher imprime o endereço de loopback e usa sessão fictícia, marcas em memória e fontes simuladas. Nenhuma credencial do laboratório é necessária para clicar na demonstração. [Smoke da demonstração](20f492df/manual.txt)

Para repetir a matriz, passe o build do candidato em `build` e rode na worktree de prova:

```sh
scripts/local/com-trava.sh playwright scripts/local/guarda-local.sh \
  node --experimental-strip-types scripts/prova-celular/portal-familia-chromium.mjs \
  "$build" "$TMPDIR/portal-candidato" 20f492df5a2da7b6464c02ce48ce651514be2056 candidato
```

Para a prova conectada, use o checkout privado de servidor `76d8829c` e acrescente `FFCM_PROVA_PORTAL_BROWSER=1 FFCM_PROVA_PORTAL_PLANO_DEDICADO=1` ao `env -i` do [launcher](README.md#reprodução-da-linha-de-base). Auth, handlers e PostgreSQL são locais. Google e Agenda externos usam adaptadores simulados.

## Revalidação após a revisão de audiência e da marca

Com o build de produto `6c1d393f`, Chromium 159 e 300 ms por resposta da API, a primeira publicação apareceu na primeira dobra nas seis visitas. A 390 px, o primeiro atalho ficou disponível em 1.003 ms e a publicação em 1.319 ms (medianas), com seu topo em 491 px. A 1440 px, as medianas foram 980 e 1.297 ms e o topo ficou em 489 px. Cada visita fria fez quatro GETs. Passaram também as quatro verificações da seleção de pessoa em sessões com zero ou vários vínculos.

O JavaScript inicial mediu 226,78 KiB gzip, com 13,52 KiB adicionais na chegada e 27,81 KiB adicionais acumulados até voltar do Plano. As medidas usam as mesmas larguras e a mesma fixture de latência da linha de base. [Amostras, requisições e módulos carregados](6c1d393f/medidas.json)

A repetição conectada com o servidor `76d8829c` do #184 passou com código 0. As duas modalidades familiares leram o Plano público. O reenvio explícito do mesmo corte após a perda da resposta resultou em uma marca e um evento de auditoria. A perda de um vínculo recusou o caso e a perda do último vínculo dedicado encerrou a sessão. Abrir o Portal fez zero consultas ao Diário. A primeira tentativa parou antes do login porque a porta Edge estava ocupada pelo laboratório do Turno. A repetição usou a faixa 569xx em loopback e uma rede e banco descartáveis próprios, com os mesmos handlers e asserções. Google e Agenda permaneceram simulados. [Trilha HTTP, Chromium e banco](6c1d393f/conectada.txt)
