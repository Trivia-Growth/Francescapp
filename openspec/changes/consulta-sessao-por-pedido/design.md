## Decisões

- **D1 — Auditoria por pedido (decisão do dono, 03/12/2026).** Basta um registro por pedido. A porta de sessão das composições migradas grava em `auditoria.evento`:
  - `acao = 'consultar_sessao_pedido'`, `tipo_objeto = 'sessao'`, `objeto_id = session_id`;
  - `ator_usuario_id`, `ator_auth_id` na negativa gerenciada sem conta de negócio, ou `operador_restrito = 'sistema.auth_nativo'` para os demais casos sem perfil;
  - `instante`, `request_id`, `rota` declarada e `resultado` da consulta de sessão (`permitido` ou `negado`). A operação de negócio continua registrando sua própria decisão.
  - `rotaDoPedido` usa o padrão cadastrado da rota, com `~` no lugar de todo parâmetro e sem query string. Caminho desconhecido vira `/api/~`. O banco valida o formato. A origem da rota declarada pelo cliente direto do PostgREST fica sem verificação independente neste PR.
  - Entrada inválida (rota ou `request_id`) falha antes de consultar ou gravar.
  - Leitura (GET/HEAD) nas composições migradas chama a porta uma vez. O Plano Familiar e a Carteira/Paciente familiar resolvem a sessão dedicada ou geral na mesma operação e recebem um único evento de sessão. As escritas e barreiras mantêm as revalidações. O `request_id` do evento é próprio de cada chamada.
- **D2 — Sem trava exclusiva na consulta do pedido.** `identidade.sessao_nativa_leitura()` e `identidade.sessao_tecnica_nativa_leitura()` repetem as condições do caminho de consulta (`p_admitir = false`), sem `FOR UPDATE`/`FOR SHARE`. A conta gerenciada reutiliza `identidade.contexto_acesso_vigente(false)`, compartilhada com as RPCs, que faz `FOR SHARE` e não bloqueia leitores. Admissão, vínculo e travas continuam só em `admitir`.
- **D3 — Por que funções novas, e não um modo na função existente.** As RPCs `*_privado` chamam `api.consultar_sessao_nativa` dentro da própria transação, inclusive em escritas, onde a trava dura até o commit e serializa com revogação. Mudar a função existente alteraria essa garantia em escritas. A duplicação das condições é coberta por um teste de paridade: as duas consultas devolvem o mesmo JSON para todas as contas da fixture, nos casos positivos e negativos.
- **D4 — Uma autenticação por leitura.** `umaAutenticacaoPorLeitura(request, autorizar)` memoriza a primeira autorização em GET/HEAD; o `revalidar` pós-RPC a reaproveita. POST/PUT/PATCH/DELETE seguem revalidando. Vale para os dois runtimes porque as Edge Functions importam a composição de `netlify/functions/_shared`.

## Achados

- RPCs de leitura que chamam `api.consultar_sessao_nativa` internamente ainda fazem `FOR UPDATE` na concessão durante a própria leitura: `identidade.perfil_leitura_carteira` (Carteira redesenhada, `20261202170000`), Etapas (`20261202210000`) e vínculos profissionais. Numa rajada, elas ainda podem enfileirar entre si. Mover essas RPCs para uma verificação sem trava pede outra fatia, com revisão própria de cada RPC.
- A prova SQL roda como superusuário e não exercita o ramo de membership temporária da migration. O padrão é o mesmo das migrations anteriores.
- `api.consultar_auditoria` não expõe `rota`. Expor a coluna é decisão de produto e fica fora desta fatia.

## Implantação e reversão

Aplicar a migration `20261203100000` antes de publicar as Functions. A porta nova é aditiva, e as Functions antigas seguem chamando a consulta antiga. Para reverter, volte as Functions. Depois, numa transação, remova a porta, as três leituras internas, as políticas, os grants específicos da migration e a coluna `rota`. Preserve os eventos gravados.
