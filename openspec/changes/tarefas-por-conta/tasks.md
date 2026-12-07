# Tarefas — tarefas-por-conta

Branch `claude/tarefas-por-conta`. Decisões em `proposal.md`.

- [x] 1. Banco: `cadastro.tarefa_atribuicao` (append-only, FK, RLS forçada, imutável), RPC `api.tarefa_atribuicao` (consultar, atribuir, minhas) com `cadastro.gere_caso` e auditoria, leitura das tarefas pela Administradora por âncora única. Migration `20261214900000`; rollback em `supabase/drafts/`. Provas por perfil em `supabase/tests/tarefa_atribuicao_producao.sql`.
- [x] 2. Edge e contrato: rotas `/api/pacientes/:paciente_id/tarefas/responsaveis` (domínio `tarefas-cuidado`) e `/api/meus-casos/tarefas` (domínio `meus-casos`) sem variável de assinatura nova; `responsavel` em texto opcional no conteúdo.
- [x] 3. Telas: responsável na seção Tarefas (conta, texto antigo ou "Sem responsável"; seletor só para quem gere o caso), seção Tarefas para a Administradora (leitura e atribuição), bloco "Minhas tarefas" no Hoje. Testes em `web/tarefas-responsavel.test.tsx`.
- [x] 3b. Conversão em tarefa sem responsável em texto, com seletor opcional para quem gere o caso (decisão 7). Testes em `web/conversao-diario.test.ts`.
- [x] 4. Revisão independente (autorização) e correções. PASS, sem bloqueante; os achados não bloqueantes foram tratados (ver `estado.md`).
- [ ] 5. Ativação: `verificar:pr`, `verificar:ativacao`, `verificar:banco --todos` e pr-pronto feitos (07/12/2026, `estado.md`). Pendentes: CI verde e o roteiro "Como testar" na pilha conectada.
