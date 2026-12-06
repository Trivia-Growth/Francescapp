# Estado — bff-ficha

**Atualizado em:** 06/12/2026 · **Branch:** `claude/bff-ficha-edge` (fatia 1, Edge, PR #282; o banco entrou pelo #279) · **Por:** Claude (worker Orca, item 32)

## Onde está

Fatia 1 completa no código: banco (#279), Edge (#282) e front (branch `claude/bff-ficha-front`): a Visão lê a primeira dobra num pedido e os blocos de baixo sob demanda, com as rotas por bloco como reserva quando a tela responde 404. Interruptor `ffcm.telas.ficha.perfis` segue vazio; nada em produção.

## Última tarefa concluída

- `tasks.md` 4.1, 4.2, 5.1 e 5.2 (front).
- `web/tela-ficha-cliente.test.ts` 11 de 11 (resposta de outro caso recusada; recusa da primeira dobra vale para os blocos sem pedir `/blocos`; fechar a ficha cancela a fila; um pedido compartilhado; uma leitura pela tela por bloco; 404 vale para a sessão; `sem_permissao`, `erro` e `indisponivel`; 403 da tela inteira; blocos de uma rolagem num pedido; `/blocos` não sai com a primeira dobra em 404; cancelar um bloco não cancela os outros).
- `web/integracao-visao-acesso.test.ts`: com a tela ligada, a Visão faz 1 pedido de tela e 1 de blocos e nenhuma rota de bloco antiga; os demais testes de integração da Ficha passam com a tela em 404 (dublês de 5 arquivos ensinados a responder 404 em `/api/telas/*`), inclusive "confirma a Gestão sem remontar a Visão".
- Medição local (`scripts/e2e-conectado/medir-telas.sh`, Administradora, Ficha, mediana de 5, build do web, Edge `api`, todos os interruptores ligados): antes (`main` `f1189475`) 11 pedidos, 3 níveis, 89 transações, 931 ms; depois (tela ligada) 7 pedidos, 3 níveis, 56 transações, 871 ms; todos 200.
- Prova conectada (`FFCM_MEDIDA_ROTEIRO=tela-ficha.mjs`, mesma pilha): Administradora e Profissional vinculado em 390 e 1440, abrir a Visão, rolar até o fim e voltar à aba. Ligada: 13–14 pedidos, 1 de tela, 2–3 de blocos, nenhuma rota de bloco antiga, nenhum bloco em erro; desligada: 21 pedidos (inclui o 404 da tela) e as rotas por bloco. Texto da Visão idêntico com e sem a tela nas 4 combinações; capturas das 8 combinações guardadas fora do repositório. Negativos: Profissional em P32 e vínculo revogado voltam à carteira sem o nome nem a Visão. `TELA_FICHA_CONECTADA_OK`.
- Integração da Visão montada com a tela ligada (`integracao-visao-acesso.test.ts`): 403 da tela derruba a Visão uma vez pela confirmação de vínculo, sem rota de bloco; Documentos `sem_permissao` tira o atalho de anexar sem pedir a rota; bloco `erro` mostra o erro só nele e a nova tentativa vai à rota dele. Suíte web inteira antes da revisão: 199 arquivos, 1339 testes.
- Revisão independente (subagente, diff `origin/main...5cbef0ab`): PASS com ressalvas, sem vazamento entre casos ou sessões. Tratado: composição atrasada de outra abertura não troca o adaptador; marca de 404 por conta e limpa ao esquecer a sessão; `/blocos` não sai depois de recusa da primeira dobra; temporizador cancelado ao fechar; conferência de `paciente_id` no cliente; testes de integração dos três cenários; negativos da prova esperam a volta à carteira e exigem nenhum 200 da tela; escopo de 4.2, 5.1 e 5.2 descrito nas tarefas. Limitações registradas: CM e Financeiro sem conta conectada nesta rodada (cobertos pela prova SQL); orçamento por etapa na Edge e tamanho da resposta não medidos separadamente; um segundo leitor simultâneo do mesmo bloco vai à rota.
- Achado e corrigido pela prova: bloco Plano recusado sem a linha `ffcm.plano.ativo` (migration `20261214420000`, renumerada após o #285; caso novo em `tela_ficha_producao.sql`, `verificar:base-producao` rc=0).

## Correção de 06/12/2026: seções em espera permanente

- Sintoma em produção (tela ligada): "Linha do tempo do acompanhamento" e "Situação e responsável" em esqueleto, embora a tela respondesse 200 com os blocos `ok`. Reproduzido localmente (pilha, navegador): o defeito não é do adaptador — com a tela ligada e desligada o resultado é idêntico. Um bloco que a rolagem pula (salto ao fim, rolagem rápida, captura da página inteira) passa de abaixo para acima da vista sem cruzá-la, o `IntersectionObserver` nunca avisa e o bloco fica em espera.
- Correção em `web/visao-caso.tsx` (alternativa restrita, decisão da coordenação): o bloco lê quando a rolagem para (`scrollend`, ou 150 ms sem rolagem) e ele está na vista ou acima dela; durante uma rolagem em curso nada é lido. Testes jsdom (três falham na `main`): salto com parada pela pausa, salto com `scrollend`, e rolagem que não para não lê, nem com o bloco cruzando a vista. Prova conectada `TELA_FICHA_CONECTADA_OK`: Administradora, CM responsável e Profissional, 390 e 1440, rolagem gradual, rápida, salto ao fim, tecla End e link; toda seção sai da espera com os dados da tela, sem rota de bloco antiga.
- Rodada vermelha (primeira versão, com o código da `main`): a prova conectada falha já na rolagem rápida (Administradora 390: "situacao" e "historico" em espera). A primeira versão (`rootMargin` acima da vista) foi trocada pela alternativa restrita depois da revisão independente; menores tratadas (texto dos 300 px no design, limpeza do CM simulado pelo id).
- Revisão independente da versão final: PASS com ressalvas. Tratado: teste de que a rolagem que para com o bloco abaixo da vista não lê, pela pausa e por `scrollend` (a mutação que tira a conferência de posição falha nos dois); prazo de reserva de 1 s quando o `scrollend` não vem depois de um `scroll`; limpeza do CM simulado em `finally`. Limitações: um bloco montado no meio de uma rolagem lê se já nasce na vista (como antes); a prova conectada mostra que as seções saem da espera, e o lado "não lê durante a rolagem" fica provado no jsdom (com a tela ligada os pedidos não se distinguem por bloco).
- `medir-telas.sh` deixa de ligar `FFCM_TOKEN_LOCAL` (#281): na pilha o token é HS256 e a verificação local ES256 recusava toda sessão (401).

## Próximo passo

- Revisão independente, `verificar:pr` e PR pronto.
- Ligar o interruptor por perfil em produção só com autorização, depois do release de banco (três migrations da tela).

## Dívida registrada

- **Unificação das projeções (aceita pela coordenação em 06/12/2026, com condição).** A tela repete a regra e a projeção de cada bloco das rotas antigas. Guarda: `supabase/tests/tela_ficha_producao.sql` (paridade por perfil e bloco) e `tela_ficha_matriz_producao.sql` rodam em todo PR e push no job `verificar-banco` da CI (passo "Ensaio sobre o esquema de produção", `verificar:base-producao`, que executa todas as provas `*_producao.sql`, não só as do diff). Mudança numa rota antiga sem a mesma mudança na tela quebra o build. Pagar na etapa "autenticação num lugar só": uma função de projeção por bloco, chamada pela rota e pela tela.

## Bloqueadores

- Nenhum para este PR. Release de banco (migrations `20261214150000` e `20261214300000`) no próximo lote, com autorização.
- Verificação local do token (15 min) depende de ligar as chaves assimétricas do Auth em produção (autorização do dono).

## Decisões vigentes nesta mudança

- Dono, 06/12/2026: BFF = Edge `api`, uma chamada por tela; token de 15 min validado localmente com renovação; revogação pode levar até 15 min.
- Coordenação, 06/12/2026: uma admissão de sessão no banco por pedido (revogação imediata na tela); família na mesma rota, fatia 2; auditoria por paridade, sem registro extra.
- Implementação: ver design, "Ajustes da implementação (fatia 1, servidor)".

## Pendente de confirmação do solicitante

- Nenhuma.
