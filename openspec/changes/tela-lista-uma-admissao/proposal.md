## Por que

Na medição em produção de 07/12/2026, com uma sessão e o cronômetro ligado, a RPC da tela da Lista foi ~87% do pedido. P50 de 1.079 ms, dos quais 935 ms de `rpc` e 98 ms de `sessao`. Os picos chegaram a 7 s na Nano.

Além da ida de sessão separada da Edge, a tela conferia a sessão de novo dentro de `api.etapas_caso` (lote e distribuição) e de `api.consultar_resumo_carteira`, cada conferência com o seu evento de sessão.

As ações 1 e 2 do relatório foram retiradas depois de conferidas: uma era artefato do roteiro e a outra não teria ganho. Esta é a ação 3.

## O que muda

- Migration `20261215100000_tela_lista_uma_admissao.sql`:
  - `identidade.resumo_carteira_dados` é o miolo único do resumo, usado pela RPC do resumo (depois da admissão dela, que audita) e pela tela (que pede ao miolo o evento de negócio);
  - `identidade.etapas_leitura_carteira` é o miolo único de Etapas `lote` e `distribuicao`, usado por `api.etapas_caso` e pela tela, com o mesmo evento e o mesmo recorte de auditoria;
  - `api.tela_lista` admite uma vez e chama os miolos, e confere ela mesma o interruptor de Etapas;
  - o owner da tela perde o `EXECUTE` de `api.etapas_caso` e de `api.consultar_resumo_carteira`.
- Edge: a rota `tela-lista` confere **só o token**, como a tela da ficha, e a RPC admite a sessão na transação e devolve o perfil. Filtro da Administradora pedido pelo Profissional é recusado pelo banco (entrada inválida) e vira 403, como na rota rica.
- Os miolos conferem `p_ator = uid` e o perfil, e não conferem a sessão, porque quem chama admite. O `EXECUTE` é só dos owners que os chamam.

## Requisitos

- Mesma autorização, os mesmos dados e os mesmos eventos de negócio das rotas separadas, com **um** evento de sessão por pedido de tela.
- Reversão: recriar as três funções pelas definições anteriores (cabeçalho da migration). A Edge volta à admissão pela composição.
