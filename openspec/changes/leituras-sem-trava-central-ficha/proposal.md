## Por que

Fatia sistêmica, decidida pela coordenação em 06/12/2026 depois do #284 (leituras da lista). Cerca de 25 RPCs de leitura ainda conferem a sessão pela porta antiga `api.consultar_sessao_nativa`. No ramo Google, essa porta faz `FOR UPDATE` na concessão até o commit da RPC, e as leituras paralelas da mesma pessoa se enfileiram. A ordem combinada é Central e Ficha primeiro, depois o resto, em PRs pequenos, cada um com a mesma bateria de provas.

## O que muda

Migration `20261214400000_leituras_central_ficha_sem_trava.sql`. A porta revisada sem trava `api.consultar_sessao_pedido_nativa` (D2 de `consulta-sessao-por-pedido`) passa a valer em:

- **`operacao.central_admitir`**, só nas leituras de uma lista fechada:
  - `api.operacao_atencao` (rota `GET /api/operacao/atencao`);
  - `api.operacao_indicadores` (`GET /api/operacao/indicadores`);
  - `api.complexidade_caso.consultar` (rota `GET /api/complexidade-caso/~`, como no contrato).

  A escrita `api.complexidade_caso.classificar`, que reaproveita a mesma admissão, e qualquer operação fora da lista continuam com a porta com trava (D3).
- **`api.ficha_equipe_leitura`**: retrato e prévia de relatos da equipe na Ficha, ambos leitura.

Atestado, alcance, auditoria e o resto das funções não mudam. Cada leitura grava um evento `consultar_sessao_pedido` com a rota declarada.

## Fora do escopo

As demais RPCs de leitura na porta antiga ficam para os próximos PRs da fatia sistêmica: `relatorio_mensal_familia`, `revisao_plano`, `meus_casos`, `agenda_periodo`, `compromissos_caso`, `modelos_plano`, `progresso_objetivos`, avisos e rede da família, `busca_global`, `equipe_caso_catalogo` e vínculos.

## Requisitos

- **FR-039** preservado: evento de sessão com a rota mais o evento da RPC.
- **Revogação:** checada no banco a cada leitura. Uma revogação confirmada antes nega, e a próxima chamada depois de uma revogação concorrente é recusada. Provado com duas conexões reais, na transação mantida aberta depois que a RPC retorna. A revogação confirmada entre a admissão e o fim da RPC segue a regra D2: a leitura em curso termina com o snapshot dela, dentro do `statement_timeout` de 8 s.
