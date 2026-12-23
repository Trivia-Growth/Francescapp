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
- [ ] 1.11 Concluir a validação local da inscrição restrita. A revisão estática liberou apenas as provas. Qualquer mudança de alvo ou publicação exige decisão separada.
  - [x] 1.11.1 Preparar M1 no SQL oficial e exigir a marca de revogação concorrente no seletor. Documentar M2 e B1–B4 no roteiro de recuperação por avanço com piloto desligado, sem restaurar EXECUTE da original.
  - [ ] 1.11.2 Em janela autorizada, provar no PostgreSQL descartável as duas ordens de M1, grants, RLS e a cadeia restaurada. Confirmar que a original segue fechada e a manutenção privada continua disponível.
  - [ ] 1.11.3 Em repasses distintos, provar Edge/PG e Chromium HTTPS com dublê. Verificar perda de sessão no callback, troca de titular sem oferta e recuperação com inscrição revogada. Registrar resultados e submeter o delta a nova leitura antes de propor publicação.
- [ ] 1.12 Antes de implementar a proposta hospedada do item 62, revisar o desenho, a fonte de identidade, a exclusão do espelho e a auditoria. Manter o alvo fechado até decisão explícita.
  - [x] 1.12.1 Provar a decisão hospedada isolada com alvo, proxy e evidências sintéticas, inclusive versões incompatíveis e perda da exclusão do espelho. Sem composição hospedada ou escrita remota.
  - [ ] 1.12.2 Revisar com o responsável pela seleção institucional a fonte durável de exclusão. Sem garantia inclusive na retomada, impedir a composição e manter as limpezas.
- [ ] 1.13 Somente com liberação própria, validar o corte incremental e M2 em clone e submeter os artefatos, pré-condições e autorizações da janela descrita no desenho. A indicação do ambiente não autoriza publicação.
