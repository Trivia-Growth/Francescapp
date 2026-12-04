## 1. Consulta de sessão por pedido

- [x] 1.1 Migration `20261203100000`: coluna `rota`, leituras sem trava e porta `api.consultar_sessao_pedido_nativa` com um evento por pedido.
- [x] 1.2 Prova SQL `scripts/testar-consulta-sessao-por-pedido-local.sh`: paridade, ausência de trava exclusiva, negativos, entrada, ACL e consulta antiga intacta.
- [x] 1.3 Netlify e Edge: porta nova em `autorizar` e `/api/sessao`, uma autenticação por GET/HEAD e testes ajustados.
- [x] 1.4 Medição local com `pg_stat_statements`, pgbench e `log_lock_waits`, antes e depois.
- [x] 1.5 Revisão independente de auth (Claude Opus, somente leitura): PASS com ressalvas; ajustes aplicados.
- [x] 1.6 Ativação: `pnpm run verificar:ativacao` e roteiro "Como testar" do PR.
- [ ] 1.7 Fechar a revisão da integração com a main. Preservar `ator_auth_id` nas negativas gerenciadas, consolidar a leitura familiar na porta do pedido, mascarar parâmetros de rota e verificar a autorização e a CI do PR #201.

## Pendências para entrega própria

- Verificar a proveniência da rota no banco e cobrir as entradas próprias de Carteira resumida, Etapas e Portal e as reconsultas de Agenda, convites e acessos fora das composições migradas.
