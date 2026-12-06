## 1. Plano genérico nas leituras caras da Carteira

- [x] 1.1 Medição de antes, local, `main` `65a57f82` com `track_planning`: Lista com 9 pedidos, 3 níveis, 72 transações e 1.050 ms; enriquecimento com 76 ms de plano por chamada e resumo com 27 ms.
- [x] 1.2 Migration `20261214600000`: `plan_cache_mode = force_generic_plan` em `api.enriquecer_lista_casos` e `api.consultar_resumo_carteira`.
- [x] 1.3 Prova `plano_generico_carteira_producao.sql`:
  - configuração, owner, `SECURITY DEFINER`, `search_path`, `row_security` e ACL;
  - mesmo JSON com e sem plano genérico para Administradora, CM, Profissional com e sem vínculo, Financeiro e Família;
  - positivos e negativos;
  - tempos como evidência.
- [x] 1.4 Medição de depois, local, mesma pilha e roteiro (`medir-telas`, mediana de 3 rodadas, saída fora do repositório):
  - enriquecimento: de 141 para 80 ms por chamada no banco; plano de 76 para 34 ms;
  - `POST /api/pacientes/casos`: p50 de 244 para 222 ms; `rpc` de 217 para 177 ms;
  - tela: de 1.120 para 1.058 ms;
  - resumo sem mudança visível (plano de ~25 ms por chamada nos dois).
  - Limite: cada uma das 4 chamadas medidas planejou de novo, porque caiu numa conexão que ainda não tinha plano. O ganho cheio (23 ms do enriquecimento e 26 ms do resumo, na prova SQL) depende de a conexão ser reaproveitada; é a frente C.
- [x] 1.5a Revisão independente (06/12/2026): PASS com ressalvas. Tratado:
  - **paridade:** objetivos e tarefas comparados como conjunto, com 3 de cada no caso 1 (um objetivo com 2 versões), mais uma rodada com `force_custom_plan`;
  - **bancada:** exporta `plans` e fixa `FFCM_TOKEN_LOCAL=false` contra o shell herdado;
  - **medição com carteira maior:** `supabase/tests/plano_generico_carteira_medicao.sql`, fora do ensaio automático, com 200 casos e 3 objetivos e 3 tarefas por caso; ms, p50 de 9 chamadas na mesma conexão:

    | RPC · perfil | padrão | genérico | sob medida |
    |---|---|---|---|
    | resumo · Administradora (200 casos) | 1.025 | 997 | 1.711 |
    | resumo · CM (60 casos) | 548 | 521 | 974 |
    | resumo · Profissional (3 casos) | 356 | 332 | 598 |
    | enriquecer · Administradora (lote 20) | 713 | 652 | 1.211 |
    | enriquecer · CM (lote 20) | 1.253 | 1.210 | 2.175 |
    | enriquecer · Profissional (lote 3) | 269 | 213 | 410 |

    O genérico não fica pior que o padrão em nenhum perfil. As rodadas repetidas no fim (genérico e padrão) reproduzem as primeiras, sem efeito de ordem. Com 200 casos, porém, o custo é de **execução**, e o ganho do genérico fica entre 2% e 21%. A execução do resumo e do enriquecimento com carteira grande (1 s para a Administradora, 0,33 s até para o Profissional com 3 casos) é o próximo alvo, na tela da lista (B).
- [x] 1.5b `verificar:ativacao` em `4165c5e5`: exit 0 (Vitest 1378; Playwright 275).
- [ ] 1.5c `verificar:pr`, PR pronto e CI verde.
