## Por que

Item Orca 17, PR C do plano de desempenho de 03/12/2026 (itens 3 e 4). Em 24 h de produção houve 653 `getUser` e 532 `consultar_sessao_nativa` para cerca de 250 RPCs de negócio. Cada GET autenticava duas vezes (`autorizar` e o `revalidar` pós-RPC). `consultar_sessao_nativa` era a consulta mais cara do banco: 988 chamadas, média de 13,9 ms e máximo de 2,07 s. A cada chamada ela travava a concessão com `FOR UPDATE` e gravava um evento de auditoria. As 10 a 16 leituras paralelas da Visão do caso enfileiravam na trava da mesma linha.

## O que muda

- Nova porta `api.consultar_sessao_pedido_nativa` para a leitura de sessão nas composições migradas. A porta resolve sessão geral ou familiar dedicada nas rotas que a aceitam e grava um evento por consulta, com identidade, instante, rota declarada, sessão e decisão de sessão.
- `auditoria.evento` ganha a coluna `rota`, com método e padrão do caminho, parâmetros mascarados e sem query string.
- GET e HEAD autenticam uma vez por pedido nos dois runtimes (Netlify e Edge, que importa a mesma composição). O `revalidar` pós-RPC reaproveita a primeira resposta. Escritas continuam revalidando.
- `api.consultar_sessao_nativa`, `api.admitir_sessao_nativa` e as funções-base não mudam. As RPCs `*_privado` que as chamam na própria transação mantêm trava e evento.

## Fora do escopo

- `getClaims` local. O projeto local não usa chaves assimétricas e a configuração de produção não foi conferida.
- Entradas próprias de Carteira resumida, Etapas e Portal, reconsultas de Agenda, convites e acessos, e verificação da proveniência da rota declarada ao banco.
- RPCs de leitura que chamam `api.consultar_sessao_nativa` internamente, como a Carteira redesenhada e Etapas. Elas ainda travam a concessão durante a própria leitura (achado registrado em `design.md`).

## Requisitos

FR-039 (registrar consultas com identidade, data e objeto) é preservado. Cada GET/HEAD que passa pela nova porta registra a decisão da sessão. As RPCs de negócio mantêm os próprios eventos.
