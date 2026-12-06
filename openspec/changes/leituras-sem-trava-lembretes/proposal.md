## Por que

Fatia sistêmica, decidida pela coordenação em 06/12/2026 e continuação do #284 e do #285. A tela da lista pede `relatorios-mensais/lembretes` mais de uma vez por abertura (2,6 em média) e `revisoes-plano/lembretes` junto com as outras leituras. Essas RPCs conferiam a sessão pela porta antiga, com `FOR UPDATE` na concessão até o commit no ramo Google, e as leituras paralelas da mesma pessoa se enfileiravam.

## O que muda

Migration `20261214450000_leituras_lembretes_sem_trava.sql`. Só as leituras passam à porta revisada sem trava `api.consultar_sessao_pedido_nativa` (D2), com evento `consultar_sessao_pedido` e rota declarada:

- **`api.relatorio_mensal_familia`:** `listar`, `pacote`, `familia` e `lembretes`, com família aceita como antes. As rotas seguem o contrato HTTP:
  - `listar` → `GET /api/relatorios-mensais/~`;
  - `familia` → `GET /api/relatorios-mensais/~/familia`;
  - `pacote` → `POST /api/relatorios-mensais/~`, o passo interno da geração;
  - `lembretes` → `GET /api/relatorios-mensais/lembretes`.

  As escritas `gerar`, `revisar` e `publicar` continuam com trava (D3).
- **`api.revisao_plano`:** `consultar` (`GET /api/revisoes-plano/~`) e `lembretes` (`GET /api/revisoes-plano/lembretes`), só para a equipe. As escritas `ajustar` e `registrar` continuam com trava (D3).

Alcance, atestado das escritas e auditoria não mudam.

## Fora do escopo

Próximos PRs da fatia sistêmica: `meus_casos`, agenda e compromissos, e o resto.

Registrado para a frente do front: a lista pede os lembretes do relatório mensal 2,6 vezes por abertura.

## Requisitos

- **FR-039:** evento de sessão com a rota mais o evento da RPC, conferidos por pedido.
- **Revogação:** checada a cada leitura. A próxima chamada depois de uma revogação concorrente é recusada. Provado com duas conexões reais, na transação mantida aberta depois que a RPC retorna. A revogação entre a admissão e o fim da RPC segue D2: a leitura em curso termina com o snapshot dela, dentro do `statement_timeout` de 8 s.

## Nuance registrada

Quando a Família perde o único vínculo, a sessão familiar dedicada (D2) deixa de valer. A leitura `familia` passa a ser recusada na admissão com `nao_autenticado` (HTTP 401), em vez de `sem_permissao` (403) na regra do caso. É o comportamento das rotas que já usam a porta D2. Com outro vínculo vigente, a recusa do caso revogado continua `sem_permissao`.
