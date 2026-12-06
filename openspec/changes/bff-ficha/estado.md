# Estado — bff-ficha

**Atualizado em:** 06/12/2026 · **Branch:** `claude/bff-ficha-edge` (fatia 1, Edge, PR #282; o banco entrou pelo #279) · **Por:** Claude (worker Orca, item 32)

## Onde está

Fatia 1 do servidor completa: banco (PR #279, na `main`) e rota na Edge (branch `claude/bff-ficha-edge`): `GET /api/telas/ficha/:paciente_id` e `.../blocos?nomes=`, atrás do interruptor `ffcm.telas.ficha.perfis` (vazio). Front (grupo 4) depois do #274. Nada em produção.

## Última tarefa concluída

- `tasks.md` 3.1 a 3.4 (rota na Edge).
- Contrato `packages/contracts/src/tela-ficha.ts`; atendimento `netlify/functions/_shared/tela-ficha.ts`; migration `20261214300000_tela_ficha_blocos_documentos.sql` (documentos em `/blocos`, cabeçalho com versão, todos os interruptores da Edge em `desligados`).
- Refatoração sem mudança de comportamento das decifras das rotas: Vitest relacionado 387 de 387.
- `tela-ficha.test.ts` 19 de 19 (depois da revisão): decifra real com a cifra do projeto e o AAD de cada rota, isolamento de bloco, `carregando` sem Drive na primeira dobra, Drive só em `/blocos`, `desligados` atestados, recusas 401/403/404/422 sem dado, entrada inválida sem chamar nada, resposta de outro caso recusada, `Server-Timing` só com `auth`, `cofre`, `banco`, `decifra`.
- `verificar:base-producao`: rc=0, `TELA_FICHA_MATRIZ_OK`, `TELA_FICHA_OK` (agora com documentos sob demanda), `TELA_FICHA_GRANTS_OK`.
- Prova ponta a ponta na pilha (Supavisor, Edge `api` sob Deno, fixture `clinico` com nome, documento e objetivos cifrados pelo cofre local): `TELA_FICHA_PILHA_OK` com 8 negativos (Profissional sem vínculo 403 na tela e nos blocos, sem concessão 401, sessão encerrada 401, usuário inativo 401, sem cookie 401, nomes inválidos 422, interruptor vazio 404), exigindo todos os blocos `ok` com os interruptores ligados. Medição, mediana de 10 aberturas completas depois de 2 de aquecimento, duas rodadas (slot 1 persistente e slot 2 descartável do zero):
  - Administradora: 11 → 2 pedidos; 181–182 → 137–142 ms; transações no banco 52–126 → 8–11.
  - Profissional: 11 → 2 pedidos; 155–210 → 133–140 ms; transações 51–99 → 7–17.
  - As transações contam todas as roles do banco (GoTrue, PostgREST, cofre e o ruído de fundo da pilha); a tela ainda faz `getUser` e a leitura do cofre por pedido. A tela é medida com os 2 pedidos em série (primeira dobra e depois os blocos); as rotas, em paralelo.
- Revisão independente (subagente, diff `origin/main...7e2ca9e3`): PASS com ressalvas, sem achado importante. Tratado: conferência de `paciente_id` dentro de `abrirObjetivo` e `abrirAnamnese`; com `ffcm.pacientes.ativo` desligado a primeira dobra não abre (404), como a lista; Drive consultado um documento por vez; esquema público conferido por bloco (falha vira `erro` só nele); testes de bloco de outro caso, de anamnese e plano decifrados; prova da pilha exige todos os blocos `ok`; cabeçalhos de segurança na falha de configuração.
- Achado na prova: a primeira rajada fria das rotas por bloco em paralelo pode responder 503 na pilha local (isolate e cofre frios); fica fora da medida (aquecimento).

## Próximo passo

- PR #282 pronto, CI verde e aviso à coordenação.
- Grupo 4 (front), depois do #274: a Visão consome a tela quando o perfil estiver no interruptor.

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
