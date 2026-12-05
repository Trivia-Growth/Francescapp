## 1. Etapas em paralelo na lista de casos

- [x] 1.1 `consultarListaCasos`: dispara `lerEtapas(ids)` junto com `enriquecer(ids, true)`, usa o resultado depois da projeção, preserva recusa e falha (`netlify/functions/_shared/lista-casos.ts`)
- [x] 1.2 Testes: Etapas começa antes de o enriquecimento terminar; recusa de Etapas → 403 sem `dados`; falha do enriquecimento com Etapas em erro não deixa rejeição sem tratamento; falha de Etapas → 503 (`lista-casos.test.ts`)
- [ ] 1.3 Revisão independente e CI verde
- [ ] 1.4 Após merge e release autorizados: medir `POST /api/pacientes/casos` em produção, uma sessão por vez
