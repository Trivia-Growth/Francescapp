# Estado — consulta-sessao-por-pedido

**Atualizado em:** 03/12/2026 · **Branch:** `claude/perf-sessao` · **Por:** Claude (worker Orca 17, PR C)

## Onde está

Banco e servidor implementados e provados localmente. A porta `api.consultar_sessao_pedido_nativa` substitui `api.consultar_sessao_nativa` no `autorizar` das composições e em `/api/sessao`. GET e HEAD autenticam uma vez por pedido. Falta a revisão independente de auth e a ativação.

## Última tarefa concluída

- `tasks.md` 1.3 — Netlify e Edge. As composições chamam a porta nova com `rotaDoPedido(request)`. `autorizar` passa por `umaAutenticacaoPorLeitura` (`auth-nativo/pedido.ts`), e a Edge importa a mesma composição.
- Evidência 1.3: `vitest run netlify/functions/_shared` sob `com-trava testes`. Antes da mudança: 126 arquivos e 809 testes passaram (base `origin/main`). Com a mudança, falharam 19 arquivos: mocks com o nome antigo, mock integral de `cliente.ts` e dois testes que fixavam a segunda autenticação em GET. Depois dos ajustes, os 3 arquivos alterados passaram (17 testes), além de `pedido.test.ts` (14 testes: POST/PUT/PATCH/DELETE reautenticam, GET/HEAD não, rota sem query string). `pnpm run lint` e `typecheck` passaram.
- `tasks.md` 1.1 e 1.2 — migration `20261203100000_consulta_sessao_por_pedido.sql` e prova SQL.
- Evidência: `scripts/local/com-trava.sh banco scripts/local/pg.sh scripts/testar-consulta-sessao-por-pedido-local.sh` imprimiu `consulta_sessao_por_pedido: ok` (PostgreSQL 17.12, imagem do projeto). A prova cobriu:
  - paridade com a consulta antiga em 10 contas;
  - nenhuma trava exclusiva (pgrowlocks), com a antiga fazendo `For Update` como controle;
  - negativos de sessão encerrada, revogada, removida no Auth e expirada, perfil inativo, concessão revogada, acesso gerenciado desativado, método `otp` e sessão de outro usuário;
  - um evento por pedido com ator, rota, sessão e resultado;
  - rota, `request_id` e coluna inválidos, ACL de `anon`/`service_role`/`authenticated` e consulta antiga intacta.
  - Uma mutação que retirou a condição `encerrada_em` reprovou a prova (`NEGATIVO_PERMITIDO: sessao_encerrada`).

## Próximo passo

- 1.5 Revisão independente de auth, somente leitura.
- 1.6 Ativação com `pnpm run verificar:ativacao`, `pnpm run verificar:pr` e o roteiro do PR.

## Bloqueadores

- Ativação ainda não executada.
- Sem prova em produção: migration remota e deploy dependem de autorização.

## Decisões vigentes

- Auditoria: um evento por pedido em `auditoria.evento` (`consultar_sessao_pedido`, com `rota`). Decisão do dono de 03/12/2026.
- Consulta antiga e admissão inalteradas; as RPCs `*_privado` seguem com trava e evento (design D3).
- Leitura (GET/HEAD) sem `revalidar` pós-RPC; escrita mantém (design D4).

## Pendências de confirmação

- Mover as RPCs de leitura que chamam `api.consultar_sessao_nativa` internamente (Carteira redesenhada, Etapas, vínculos) para verificação sem trava: nova fatia.
- `getClaims` local depende de chaves assimétricas em produção (não conferido).
