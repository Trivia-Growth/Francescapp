# Estado — tarefas-por-conta

**Atualizado em:** 06/12/2026 · **Branch:** `claude/tarefas-por-conta` · PR #300 · **Por:** Claude

## Onde está

As tarefas 1 a 4 estão concluídas, inclusive a conversão sem texto (3b). O PR #300 foi ativado em 07/12/2026; falta a CI verde.

## Última tarefa concluída

- `tasks.md` 4. Revisão independente: PASS, nenhum achado bloqueante. Tratados:
  - Policies RESTRICTIVE de INSERT em `tarefa_cuidado` e `tarefa_cuidado_versao`: só a profissional grava, mesmo fora do corpo da função. Prova na fase D: a Administradora inserindo pelo papel dono é barrada pelo RLS (o grant existe; sem a policy, passaria).
  - A entrada inválida depois da admissão passou a ser recusa auditada (fase B, `VERSAO_NEGATIVA`).
  - O rollback concede e revoga a membership de forma condicional, como a migration.
  - A tela zera os responsáveis a cada recarga e mostra aviso quando a leitura deles falha.
  - Testes novos:
    - substituta vigente atribui (fase A);
    - `autorizacao_somente` da Administradora (fase D, efeito declarado na proposta);
    - edição da tarefa antiga preserva o texto (`web/tarefas-responsavel.test.tsx`).
- Evidências (06/12/2026, depois de integrar a main com o #293):
  - `scripts/local/com-trava.sh banco scripts/testar-tarefa-atribuicao-producao-local.sh` saiu com código 0, com as fases A a D.
  - Vitest: `web/tarefas-responsavel.test.tsx` (8), `web/tarefas-cuidado.test.ts`, `web/conversao-diario.test.ts` (13, com o seletor só para quem gere o caso) e os testes de conversão de contrato e Netlify (64 no conjunto) passaram.
  - `deno check` das funções `api` e `tarefas-cuidado` saiu com código 0.
- Fases da prova SQL:
  - A: CM, substituta e Administradora atribuem. Quem só tem vínculo consulta sem a lista elegível. "Minhas tarefas" acompanha a atribuição.
  - B: recusados com auditoria o profissional não CM, o CM de outro caso, o titular sem vínculo, quem não tem vínculo, o Financeiro e a Administradora em "Minhas tarefas". Responsável inelegível dá `responsavel_invalido`; tarefa de outro caso e versão negativa dão `entrada_invalida`; há também conflito de versão e chamada sem atestado.
  - C: revogação, grants e imutabilidade.
  - D: a Administradora lê com auditoria e não grava (corpo e RLS); a profissional segue lendo; Família e Financeiro são recusados; o envelope antigo fica intocado.

- Revisão do diff de correções (ead9f44e): PASS. Ajustes feitos depois dela: cenário da conversão no spec delta e mensagem neutra quando a atribuição pós-conversão falha (a conversão pode ter voltado como repetição). Registrado: cada abertura da conversão faz uma consulta auditada de responsáveis; o contrato estrito da conversão exige front e borda no mesmo lote do release.

- `verificar:pr` (06/12, depois do #303) pegou três falhas:
  - A prova do #293 (`rls_contexto_por_instrucao_producao`, `RC_SESSAO_REVOGADA_VE ffcmapp_tarefa_owner A`) detectou que a policy da Administradora em `cadastro.paciente` não conferia a sessão. Corrigido: a policy agora exige a sessão do JWT não revogada nem encerrada (sem `gere_caso`). `scripts/local/base-producao.sh` com as migrations novas mais `tarefa_atribuicao_producao.sql` e `rls_contexto_por_instrucao_producao.sql` saiu com código 0 (fases A a D, `RC_PARIDADE_OK` e `RC_PLANO_OK`).
  - O snapshot de paridade de autenticação foi atualizado; só entraram as duas rotas novas.
  - `web/compromissos-caso.test.tsx` falha também na main entre 23h e meia-noite (cria compromisso para daqui a 1 h, que cai no dia seguinte). É dependente de horário e não vem desta fatia.

- O segundo `verificar:pr` (07/12) pegou mais duas coisas:
  - Colisão de IDs da fixture com `revogar_conta_gerenciada_concorrencia_producao`, que grava com commit. Os prefixos passaram a `a81…`/`a82…`/`a84…`/`a85…`/`a8b…`.
  - Paridade da tela agregada da ficha (bff-ficha): `operacao.tela_ficha_bloco` ainda recusava tarefas à Administradora. Corrigido pela mesma âncora única, com o inverso no rollback.
  - As expectativas de `tela_ficha_matriz_producao` e `tela_ficha_producao` foram atualizadas para a decisão (a): a Administradora lê tarefas com evento `permitido`.
  - `scripts/local/base-producao.sh` (todas as migrations novas e todas as provas `*_producao`) saiu com código 0.

- Ativação (07/12/2026, HEAD `0c9d06c4`, main integrada até o #298). A migration foi renumerada (primeiro por causa do #298, que entrou com `20261214800000_tela_lista.sql`; depois, a pedido da coordenação, acima da `20261215100000` da main e fora da faixa do #301), e agora é `20261215200000`; `verificar:migrations` confirma versões únicas e em ordem.
  - `verificar:pr` gravou o selo.
  - `verificar:ativacao` saiu com código 0.
  - `verificar:banco --todos` deu 181/182. A única falha é a esperada, da dívida da cadeia sem superusuário. Ficaram PULADAS 3 suítes que exigem a pilha (Supavisor ×2, regras de atendimento).
  - `scripts/pr-pronto.sh 300` ativou o PR.

## Próximo passo

- CI verde e teste do solicitante. Nada aplicado em produção; vai no lote do release, com front e borda juntos (contrato estrito da conversão).

## Bloqueadores

- Família na RPC de atribuição: a fixture SQL não admite sessão familiar pelo fluxo real, e a recusa observada é `nao_autenticado`, na admissão compartilhada e antes da auditoria. A recusa por perfil no corpo (`sem_permissao`) não foi exercitada com sessão familiar admitida.
- O rollback em `supabase/drafts/20261215200000_tarefa_atribuicao_rollback.sql` não foi exercitado.
- Prova conectada (pilha local e navegador) ainda não executada.

## Decisões vigentes nesta mudança

- As decisões 1 a 6 de `proposal.md` (coordenação, 06/12/2026).

## Pendente de confirmação do solicitante

- A decisão 2 permite que a Administradora com vínculo seja responsável, mas "Minhas tarefas" é só da profissional, no Hoje. A Administradora não tem lista própria das tarefas que recebe. Fica como achado para o dono.
- A contagem de tarefas por caso em "Meus casos" não entrou; o bloco "Minhas tarefas" agrupa por caso.
