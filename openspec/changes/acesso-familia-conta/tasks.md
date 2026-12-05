# Tarefas — acesso-familia-conta (Orca 27)

- [x] 1. Conta interna criada com e-mail confirmado no Auth; OTP mantido como prova de posse (`acessos-nativo.ts`, testes de rota e do SDK AuthAdmin real com HTTP fictício).
- [x] 2. Migration `20261213600000_vinculo_familia_conta.sql`: papel dono, políticas e `api.vinculo_familia` (listar, vincular, revogar) com auditoria.
- [x] 3. Prova SQL `supabase/tests/vinculo_familia_local.sql` (`scripts/testar-vinculo-familia-local.sh`): positivos (Administradora, CM titular, novo responsável), negativos (outro caso, profissional comum, família, ex-responsável, sem atestado, sessão alheia, conta não confirmada, e-mail de profissional, id de vínculo profissional), revogação imediata e idempotente, senha antes do código recusada.
- [x] 4. Domínio `vinculo-familia` na agregadora (E12), contrato, rota e teste de borda.
- [x] 5. Tela "Acesso da família" na Ficha (dar e encerrar) com teste de comportamento.
- [x] 6. Prova conectada `scripts/e2e-conectado/acesso-familia-conta.sh` (GoTrue real: criar, código, senha, vincular, negativos, revogar) e capturas 390/1440.
- [ ] 7. Revisão independente com foco em segurança, `verificar:ativacao`, `pr-pronto`, CI verde.
