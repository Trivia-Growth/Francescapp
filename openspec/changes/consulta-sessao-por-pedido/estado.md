# Estado — consulta-sessao-por-pedido

**Atualizado em:** 04/12/2026 · **Branch:** `claude/perf-sessao` · **Por:** Claude e Codex (worker Orca 17, PR C)

## Onde está

Banco e servidor implementados e provados localmente. A porta `api.consultar_sessao_pedido_nativa` substitui `api.consultar_sessao_nativa` no `autorizar` das composições e em `/api/sessao`. GET e HEAD autenticam uma vez por pedido. Revisão independente concluída (PASS com ressalvas, ajustada) e ativação local executada. Falta a CI do PR pronto; migration remota e deploy dependem de autorização.

## Retomada do PR #201

- `origin/main` em `1a21f6ad` integrada por merge normal `75233d4b`. A migration `20261203100000` tem versão superior às da main e é única entre os PRs abertos consultados.
- A ativação do GitHub Actions falhava no teste integrado de sessão dedicada do Plano Familiar, trazido pelo #184. O teste focal reproduziu a falha localmente (esperava duas consultas, recebeu uma). Atualizado para verificar um `getUser`, uma consulta familiar e as duas recusas de sempre (histórico e POST com sessão familiar).
- No runner local com trava, `verificar-banco.sh scripts/testar-consulta-sessao-por-pedido-local.sh scripts/testar-acompanhamento-familia-local.sh` passou nas duas suítes, incluindo vínculo vigente e revogado. A prova avulsa antiga `testar-plano-cuidado-familia-local.sh` falhou na cadeia de fixtures por `MEMBERSHIP_PLANO_CONCEDENTE_EXISTENTE_SEM_SET` e no rollback de grants, em migrations anteriores à fatia.
- `e109de0d`: 34 testes focais passaram pela trava de testes. Revisão independente Codex Sol de `1a21f6ad...e109de0d`: nenhuma regressão de autorização no banco nos caminhos examinados. A revisão encontrou perda de `ator_auth_id`, auditoria fragmentada na sessão familiar dedicada e máscara de rota permissiva.
- Escopo confirmado pelo coordenador em 04/12/2026. A porta preserva a autoria no Auth para negativas gerenciadas sem perfil e resolve a sessão familiar dedicada em uma consulta. A máscara usa padrões de rota e descarta parâmetros. O resultado registrado é o da sessão e a rota é declarada. Verificação da origem da rota e cobertura das entradas ainda fora das composições migradas estão em `tasks.md`.
- `82db231b`: o runner local passou nas duas suítes SQL (sessão por pedido e acompanhamento familiar), incluindo vínculo familiar vigente, revogado e negativa gerenciada com autoria. O ensaio sobre a cópia local do esquema de produção passou. O revisor independente Codex Sol avaliou `e109de0d..82db231b` e deu PASS em Padrões e Especificação. A leitura familiar decide no snapshot, e as RPCs seguem rechecando antes do acesso. A prova familiar cobre opt-in e vínculo revogado, com os demais negativos de sessão exercitados nas trilhas de equipe.
- Medição repetida em `82db231b` no PostgreSQL 17.12 local, com banco sob trava, `pgbench` e `pg_stat_statements`. Mesmo usuário fictício. Um cliente, em 2.000 chamadas, passou de 3,51 para 3,08 ms. Em 3.200 chamadas com 16 clientes, a média passou de 28,66 para 6,37 ms, o máximo de 164,64 para 73,59 ms e a vazão de 545 para 1.579 tps. Esperas de trava acima de 50 ms passaram de 21 a zero, e WAL de 7,03 para 5,74 registros por chamada. A medição cobre a RPC de sessão de equipe.
- O [PR #201](https://github.com/Trivia-Growth/Francescapp/pull/201) acompanha a CI e o selo do HEAD da entrega.

## Última tarefa concluída

- `tasks.md` 1.6 — ativação em `f90af638`.
  - `pnpm run verificar:pr`: selo gravado (55 arquivos Vitest afetados, 2 suítes SQL, esquema de produção).
  - `pnpm run verificar:ativacao` sob `com-trava testes`: todos os Vitest passaram, inclusive `netlify/functions/_shared` inteiro (127 arquivos, 824 testes), e a prova de celular teve 188 de 191.
  - Os 3 cenários que falharam não tocam o diff (dublês de API): `anamnese-primitivas:113`, `orientacoes-encaminhamentos-contatos-primitivas:137` e `roteamento-casca:1299`. A carga da VM estava em 43, e as durações foram de 36 s a 2,3 min. Reexecutados isoladamente, os 5 testes passaram em 19,7 s.
  - As provas positivas e negativas de autorização/RLS estão em `scripts/testar-consulta-sessao-por-pedido-local.sh`, que passou.

- `tasks.md` 1.5 — revisão independente de auth, feita por um subagente Claude Opus separado, somente leitura.
  - **Veredito: PASS com ressalvas.** Nenhum caso em que a consulta nova permita o que a antiga nega; equivalência linha a linha confirmada e a prova SQL reexecutada pelo revisor.
  - Ressalvas aplicadas:
    - (1) TM-003 e D1 superestimavam "um evento por pedido": GET deixa um evento; escrita deixa dois e as barreiras, três. O texto foi corrigido.
    - (2) Novos negativos com controle da consulta antiga: `email_verified` falso, `hd` divergente, `sub` divergente, duas identidades Google, perfil diferente da concessão (Google e técnica), sessão com outro método, exceção técnica removida, sessão de outra concessão e configuração Google não confirmada (as duas consultas lançam a mesma exceção).
    - (5) `rotaDoPedido` mantém só segmentos fixos e UUIDs e troca o resto por `~`.
  - Ressalvas registradas no design: (3) o ramo de membership temporária não é exercitado pela prova, que roda como superusuário; (4) conta gerenciada sem `public.usuario` fica registrada como `operador_restrito`.
  - Evidência: a prova SQL deu `consulta_sessao_por_pedido: ok` com os novos casos, e `pedido.test.ts` passou (15 testes).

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

- CI verde no PR pronto; depois, autorização do dono para a migration remota `20261203100000` (antes do deploy das Functions) e o merge.

## Bloqueadores

- Sem prova em produção: migration remota e deploy dependem de autorização.

## Decisões vigentes

- Auditoria: um evento por pedido em `auditoria.evento` (`consultar_sessao_pedido`, com `rota`). Decisão do dono de 03/12/2026.
- Consulta antiga e admissão inalteradas; as RPCs `*_privado` seguem com trava e evento (design D3).
- Leitura (GET/HEAD) sem `revalidar` pós-RPC; escrita mantém (design D4).

## Pendências de confirmação

- Mover as RPCs de leitura que chamam `api.consultar_sessao_nativa` internamente (Carteira redesenhada, Etapas, vínculos) para verificação sem trava: nova fatia.
- `getClaims` local depende de chaves assimétricas em produção (não conferido).
