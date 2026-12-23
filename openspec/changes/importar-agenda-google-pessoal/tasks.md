## 1. Importação privada da Agenda

- [x] 1.1 Registrar recorte do item 42, cenários de FR-023/025 e desenho de autorização.
- [x] 1.2 Entregar OAuth separado, persistência e comandos de prévia/aceite/desconexão. Provar escopo, deduplicação concorrente, isolamento direto, cancelamento e revogação.
- [x] 1.3 Conectar a Agenda ao fluxo e comprovar estados de seleção, atualização e desconexão, preservando outras origens.
- [ ] 1.4 Validar localmente sob coordenação com Google simulado e banco isolado sobre esquema restaurado. Encaminhar revisão independente de padrões e aderência, corrigir e atualizar PR draft.
- [x] 1.5 Fechar a disponibilidade da importação por padrão, admitir somente piloto explícito e provar localmente a consulta, a recusa e a preservação dos itens privados com dublês.
- [x] 1.6 Vincular o transporte D8 ao alvo piloto e revalidar o resultado autorizado depois de ler a configuração e decifrar. Cobrir divergência, revogação e leitura autorizada com dublês.
- [x] 1.7 Vincular o piloto de loopback ao slot do runner antes do acesso a Auth/D8 e provar os pares dos quatro slots e as divergências com dublês.
- [x] 1.8 Preparar os roteiros separados de revalidação com PostgreSQL e consentimento com Chromium, com dados fictícios.
- [x] 1.9 Provar em bancada a política adicional de inscrição única, identidade e revalidação com fontes simuladas, mantendo produção bloqueada.
- [x] 1.10 Implementar a fonte administrada e a ligação local ao OAuth e ao aceite. Provar o contrato da rota com dublês, sem liberar alvos hospedados.
- [ ] 1.11 Revisar o delta de forma independente e provar a migration, grants, RLS e concorrência em banco descartável, depois Edge/PG e Chromium HTTPS com dublê. Qualquer mudança de alvo ou publicação exige decisão separada.
