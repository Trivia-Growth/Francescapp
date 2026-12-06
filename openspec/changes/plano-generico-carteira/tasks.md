## 1. Plano genérico nas leituras caras da Carteira

- [x] 1.1 Medição de antes, local, `main` `65a57f82` com `track_planning`: Lista com 9 pedidos, 3 níveis, 72 transações e 1.050 ms; enriquecimento com 76 ms de plano por chamada e resumo com 27 ms.
- [x] 1.2 Migration `20261214600000`: `plan_cache_mode = force_generic_plan` em `api.enriquecer_lista_casos` e `api.consultar_resumo_carteira`.
- [x] 1.3 Prova `plano_generico_carteira_producao.sql`:
  - configuração, owner, `SECURITY DEFINER`, `search_path`, `row_security` e ACL;
  - mesmo JSON com e sem plano genérico para Administradora, CM, Profissional com e sem vínculo, Financeiro e Família;
  - positivos e negativos;
  - tempos como evidência.
- [ ] 1.4 Medição de depois, local, comparada com 1.1.
- [ ] 1.5 Revisão independente, `verificar:ativacao`, `verificar:pr`, PR pronto e CI verde.
