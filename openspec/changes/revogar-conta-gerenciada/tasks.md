# Tasks — revogar-conta-gerenciada (Orca 27)

## 1. Banco

- [x] 1.1 Migration `20261212000000_revogar_conta_gerenciada`: estado `revogado`, histórico, RPC da Administradora, ponte Auth, privilégios amarrados ao estado, trava e reautorização; rollback em `supabase/drafts/`. Evidência: `scripts/testar-revogar-conta-gerenciada-producao-local.sh` sobre o esquema de produção (fases A a F e concorrência). Ver `estado.md`.

## 2. Servidor e tela

- [x] 2.1 `POST /api/acessos/operacoes/:id` (`revogar`/`reativar` com motivo), motivo cifrado com AAD do histórico e do evento, lista e consulta com quem/quando/motivo. Evidência: `acessos-nativo.test.ts` (18/18).
- [x] 2.2 Configuração › Acessos: Revogar/Reativar por linha, diálogo com motivo obrigatório, aviso de conta própria, linha revogada com data, responsável e motivo. Evidência: `acessos-administracao.test.tsx` (17/17).

## 3. Prova conectada, revisão e ativação

- [x] 3.1 Prova conectada na pilha (`scripts/e2e-conectado/revogar-conta.sh`): sessão ativa cai, GoTrue recusa renovação e nova entrada, reativação, negativos; capturas a 390 e 1440 px. Evidência: `ORCA27_REVOGACAO_E2E_OK` em 05/12/2026 (ver `estado.md`).
- [x] 3.2 Revisão independente de segurança (`~/worktrees/rev-252-relatorio.md`): sem bloqueante; importantes e menores acionáveis corrigidos e reprovados no SQL.
- [ ] 3.3 Gate de ativação (`verificar:ativacao` e o roteiro Como testar), `pr-pronto`, CI verde.
- [ ] 3.4 Release autorizado: migration remota e Edge `api` (fora desta fatia).
