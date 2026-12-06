## Por que

Fatia sistêmica, decidida pela coordenação em 06/12/2026 e continuação do #284, #285 e #287. `operacao.meus_casos` (`GET /api/meus-casos`, usado no Seu dia do CM e em Meus casos) conferia a sessão pela porta antiga, com `FOR UPDATE` na concessão até o commit no ramo Google.

## O que muda

- Migration `20261214500000_leituras_meus_casos_sem_trava.sql`: a função é só leitura (grava apenas o evento de auditoria) e passa inteira à porta revisada sem trava `api.consultar_sessao_pedido_nativa` (D2).
- O evento `consultar_sessao_pedido` sai com a rota `GET /api/meus-casos`.
- Atestado, alcance e auditoria não mudam.

## Requisitos

- **FR-039:** evento de sessão com a rota mais o evento `api.meus_casos`, por pedido.
- **Revogação:** checada a cada leitura. A próxima chamada depois de uma revogação concorrente é recusada. Provado com duas conexões reais, na transação mantida aberta depois que a RPC retorna. A revogação entre a admissão e o fim da RPC segue D2.
