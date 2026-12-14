## 1. Administradora edita sem vínculo (regime de urgência)

- [x] 1.1 Inventário e desenho (só leitura), aprovados pela coordenação em 14/12/2026 com D1–D5.
- [x] 1.2 Migration `20261219960000`: marcador de acesso administrativo na auditoria e rollback em drafts.
- [x] 1.3 Migration `20261219960100`: ponto único `cadastro.alcance_edicao_caso`, remendos dos gates e policies, e rollback em drafts.
- [x] 1.4 Front: tarefas, conversão e pré-anamnese para a Administradora.
- [x] 1.5 Provas SQL: suíte nova `administrador_sem_vinculo_producao.sql` e ajustes por decisão nas suítes existentes.
- [x] 1.6 CI remota verde no HEAD `030cc17c` do #366 (execução 49319727208: `verificar-banco` e `verificar-ativacao` com sucesso). Sem bancada local, por decisão de urgência.
- [x] 1.7 Revisão independente (coordenação, Opus): aprovada com ressalvas; merge por squash `77fc7f83`.
- [ ] 1.8 Release (coordenação) e sincronização da spec de autorização após o merge.

## 2. Acompanhamento das ressalvas da revisão (sem mudar migration nem comportamento)

- [x] 2.1 Provas SQL que faltavam, em `administrador_sem_vinculo_producao.sql`:
  - conversão Diário→tarefa pela Administradora sem vínculo, completa, com barreira, tarefa, evolução e recibo marcados como acesso administrativo;
  - Administradora INATIVA barrada nos caminhos novos (Anamnese, reserva de tarefa, conversão, revisão, relatório, modelo, progresso, pré-anamnese, contato e pontos únicos);
  - D3: aprovar o plano de crise é recusado sem habilitação e também com habilitação sem ser CM;
  - D4: escala, catálogo e pendência de plantão recusados nos dois casos.
- [x] 2.2 Telas conferidas por leitura, com Vitest novo onde faltava prova. A tela segue a resposta do servidor, nunca o perfil:
  - Anamnese: `web/api.ts`, cabeçalho `x-ffcm-anamnese-edicao` vindo de `pode_editar`;
  - Tarefas: escrita pela disponibilidade do serviço; o banco autoriza a gravação;
  - Relatório mensal: `pode_gerar`; Vitest novo em `web/relatorio-mensal.test.tsx`;
  - Revisão do plano: `pode_registrar`/`pode_ajustar`;
  - Modelo do plano: `AplicarModeloPlano` só com `pode_registrar` da revisão (`web/plano-cuidado.tsx`).
- [ ] 2.3 CI remota verde no PR de acompanhamento.
