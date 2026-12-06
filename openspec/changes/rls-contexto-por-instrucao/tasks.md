## 1. Contexto de acesso uma vez por instrução nas políticas RLS

- [x] 1.1 Diagnóstico: perfil com 200 casos fictícios (`track = all`). `contexto_acesso_vigente` chamado 3 vezes por linha de `cadastro.paciente` (600 vezes no resumo da Administradora), ~1–1,5 ms por chamada.
- [x] 1.2 Inventário no esquema com todas as migrations: 28 políticas, todas FOR SELECT no USING, nenhuma no WITH CHECK, nenhuma já embrulhada (20 em `cadastro.paciente` e 8 da carteira nas tabelas de apoio).
- [x] 1.3 Migration `20261214650000`: lista fechada, conferência de nome, comando, número de chamadas e forma, troca só do texto da chamada, contagem 28, nenhuma chamada direta restante no banco; membership temporária só para a política de `agenda_google_vinculo_paciente`.
- [x] 1.4 Prova `rls_contexto_por_instrucao_producao.sql`:
  - catálogo;
  - paridade linha a linha das linhas visíveis por papel dono e por perfil (A, C, P, S, F, M) com a política nova e com a antiga restaurada: 150 comparações;
  - positivos e negativos explícitos na carteira;
  - sessão revogada sem linhas;
  - contagem de chamadas do contexto por instrução.
- [x] 1.5 Medição `rls_contexto_por_instrucao_medicao.sql` (fora do ensaio automático), 200 casos, p50 em ms, política antiga → nova:
  - resumo: Administradora 1.047 → 135; CM 552 → 45; Profissional com 3 casos 326 → 23;
  - enriquecimento: Administradora 668 → 108; CM 1.232 → 71; Profissional 217 → 60.
- [ ] 1.6 Bateria RLS inteira: `verificar:base-producao` (todas as `*_producao`) e `verificar:banco --todos`.
- [ ] 1.7 Revisão independente obrigatória (autorização), `verificar:ativacao`, `verificar:pr`, PR pronto e CI verde.
