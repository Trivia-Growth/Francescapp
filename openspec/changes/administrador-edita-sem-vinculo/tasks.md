## 1. Administradora edita sem vínculo (regime de urgência)

- [x] 1.1 Inventário e desenho (só leitura), aprovados pela coordenação em 14/12/2026 com D1–D5.
- [x] 1.2 Migration `20261219960000`: marcador de acesso administrativo na auditoria e rollback em drafts.
- [x] 1.3 Migration `20261219960100`: ponto único `cadastro.alcance_edicao_caso`, remendos dos gates e policies, e rollback em drafts.
- [x] 1.4 Front: tarefas, conversão e pré-anamnese para a Administradora.
- [x] 1.5 Provas SQL: suíte nova `administrador_sem_vinculo_producao.sql` e ajustes por decisão nas suítes existentes.
- [ ] 1.6 CI remota verde (`verificar-ativacao` e `verificar-banco`) no HEAD do PR. Sem bancada local, por decisão de urgência.
- [ ] 1.7 Revisão independente (coordenação, Opus).
- [ ] 1.8 Release (coordenação) e sincronização da spec de autorização após o merge.
