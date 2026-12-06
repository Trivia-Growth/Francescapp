## Por que

A Lista é a tela mais lenta em produção (2,5–10 s). A coordenação pediu, em 06/12/2026, que se investigasse o custo da carteira antes da tela única (`api.tela_lista`). A medição local sobre a `main` `65a57f82` mostra que o custo dominante no banco é **planejar**, não executar:

- `api.enriquecer_lista_casos`: a consulta grande leva ~76 ms de plano e ~23 ms de execução por chamada;
- `api.consultar_resumo_carteira`: ~27 ms de plano e ~25 ms de execução, e aparece na Central, na Lista e na Ficha.

No modo padrão, o PL/pgSQL usa plano sob medida nas primeiras chamadas de cada conexão. No enriquecimento, ele nunca adota o plano genérico. Na Nano, planejar consome só CPU, que é o recurso escasso.

## O que muda

- Migration `20261214600000_plano_generico_leituras_carteira.sql`: `plan_cache_mode = force_generic_plan` nas duas funções. A conexão planeja uma vez e reaproveita o plano.
- Consulta, resultado, autorização, auditoria, owner e ACL não mudam.
- `scripts/e2e-conectado/medir-telas.*`:
  - deixa `FFCM_TOKEN_LOCAL` desligado, como em produção. Ligado pelo laço de interruptores, a Edge exigia ES256 e a pilha HS256 recusava tudo com 401;
  - registra o tempo de planejamento por instrução.

## Requisitos

- Sem mudança funcional: mesmo JSON por perfil no modo genérico, no padrão e no sempre sob medida, provado sobre o esquema de produção.
- Objetivos e tarefas do enriquecimento são comparados como conjunto. O `jsonb_agg` deles não tem `order by` (preexistente), e a Edge só usa as menores datas.
- **Reversão:** `alter function … reset plan_cache_mode` nas duas funções, sem dado a migrar.
