# Tasks

## 1. Banco

- [x] 1.1 Migration `20261210100000_financeiro_acesso_interno.sql`: função `financeiro` no acesso gerenciado e na reserva; caminho `interno` na audiência financeira (troca por âncora conferida, dono e ACL preservados). **SC-094-F.**
- [x] 1.2 Prova `supabase/tests/financeiro_acesso_interno_producao.sql` (fases A–F) com `scripts/testar-financeiro-acesso-interno-producao-local.sh`; reversão em `supabase/drafts/20261210100000_financeiro_acesso_interno_rollback.sql`, encadeada antes da reversão do #219 na fase E da prova dele.

## 2. Contrato e interface

- [x] 2.1 `funcaoContaSchema` com `financeiro` (sessão interna e Acessos); teste da rota `/api/auth/interno` com a sessão Financeiro.
- [x] 2.2 Configuração › Acessos: função Financeiro e escopo próprio na dica e no resultado; teste de tela.

## 3. Fechamento

- [x] 3.1 Revisão independente com foco em autorização (codex, `francescapp-financeiro-acesso-interno/revisao-independente.md`): B1, I1–I4, M1–M2 tratados; rerrevisão do diff das correções.
- [x] 3.2 `verificar:pr` com selo em `d0772bd7`, `scripts/pr-pronto.sh` e CI verde.
