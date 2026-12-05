# Tasks

## 1. Banco

- [x] 1.1 Migration `20261206400000_financeiro_perfil_proprio.sql`: perfil `financeiro`, audiência, despesa e convite por âncora conferida, catálogo e conversão com papéis próprios. Grants de teste em `20261206400100`. **SC-094-A a E.**
- [x] 1.2 Prova SQL `supabase/tests/financeiro_perfil_proprio_producao.sql` (fases A–E) sobre a referência de produção mais as migrations novas, com `scripts/testar-financeiro-perfil-proprio-producao-local.sh`. Rascunhos de impacto e reversão em `supabase/drafts`.

## 2. Edge e contratos

- [x] 2.1 `perfilSchema` com `financeiro`; contratos de catálogo e conversão; ações `api.listar_catalogo_financeiro` e `api.converter_conta_financeiro`.
- [x] 2.2 Rotas `GET /api/financeiro/catalogo` e `POST /api/financeiro/concessoes/:concessao_id/conversao` no domínio `financeiro` da agregadora `api`, tabela de encaminhamento, `netlify.toml` e simulador.

## 3. Interface

- [x] 3.1 Lateral própria da conta do Financeiro e desvio de rota; área liberada pelo perfil.
- [x] 3.2 Listas por nome no lugar dos identificadores (Valor por turno, Despesas do caso, Apuração).
- [x] 3.3 Conversão em **Quem vê o financeiro** e perfil Financeiro no convite de Equipe.

## 4. Fechamento

- [x] 4.1 Capturas por perfil (Financeiro, Administrador) a 390 e 1440 px, com pranchas referência × build.
- [x] 4.2 Revisão independente (três passadas, sem bloqueante), `verificar:ativacao` verde, `verificar:pr` com selo em `6e2d3b73`, `scripts/pr-pronto.sh` e CI verde.
