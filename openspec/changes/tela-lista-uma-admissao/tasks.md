## 1. Uma admissão por pedido na tela da Lista

- [x] 1.1 Migration `20261215100000`: miolos do resumo e de Etapas, as RPCs antigas sobre eles e a tela admitindo uma vez.
- [x] 1.2 Edge: rota `tela-lista` só com o token (testes de composição: sem `x-sessao` dá 401, outra origem dá 422 e sem credencial dá 401, sem rede). Perfil vindo da RPC e filtro da Administradora pelo Profissional dando 403 (`tela-lista.test.ts`).
- [x] 1.3 Prova `tela_lista_producao.sql`, sobre o esquema de produção, exit 0:
  - paridade com as RPCs separadas, sessão técnica, negativos e privilégios mantidos;
  - nova `TL_UMA_ADMISSAO_OK`: um evento `consultar_sessao_pedido` por pedido; eventos de Etapas e do resumo e 2 recortes de Etapas; interruptor de Etapas desligado; falha num miolo vira `erro` só no bloco.
- [x] 1.4 Medição local (`medir-telas`, tela ligada): `POST /api/telas/lista` com p50 de 154,5 → 132,9 ms, sem a etapa `sessao` na Edge e `rpc` de 186 → 171 ms; `consultar_sessao_pedido_nativa` por abertura cai de ~10 para ~6. As transações por abertura variam de 36 a 60 entre rodadas nas duas medições: é ruído e não serve de comparação.
- [x] 1.5a Revisão independente (Claude Sonnet, 07/12/2026): aprovada com ressalvas. Tratado:
  - **M1:** filtro da Administradora pelo Profissional dava 200 com página em erro; agora a recusa vem cedo, com evento `negado` e 403 (prova SQL sem dublê);
  - **B1:** ACL dos miolos e chamadas diretas negativas (`TL_MIOLOS_RECUSAM_OK`);
  - **B2:** `lock_timeout` de 5 s nos miolos;
  - **B3:** registrado como decisão;
  - **nits:** ramo morto removido, ids distintos no miolo de Etapas, linhas em branco.
- [ ] 1.5b Bateria inteira (`verificar:base-producao` e `verificar:banco --todos`), revisão independente, `verificar:ativacao`, `verificar:pr`, PR pronto e CI verde.
