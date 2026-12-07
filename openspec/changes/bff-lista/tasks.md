## 0. Especificação

- [x] 0.1 Proposta, design, spec e tarefas; `npx -y @fission-ai/openspec validate bff-lista --strict`: válido.
- [x] 0.2 Escopo confirmado pela coordenação (06/12/2026): busca, motivo e cursor na rota rica; agenda Google com `consultar`; lembretes fora; migrations a partir de `20261214800000`.

## 1. Banco

Skills: `supabase-postgres-best-practices`, `security-best-practices`, `security-threat-model`, `tdd`.

- [ ] 1.1 Extração das regras de leitura que vivem no corpo das RPCs (página, enriquecimento, resumo, Etapas) para funções internas chamadas pelas RPCs atuais, sem mudar resposta, grants ou auditoria. Evidência: as provas existentes passam sem alteração.
- [ ] 1.2 `api.tela_lista` com owner `ffcmapp_tela_lista_owner`: admissão D2, atestado único com consumo, subbloco por leitura, auditoria por paridade, interruptor `ffcm.telas.lista.perfis`, plano genérico.
- [ ] 1.3 Prova `tela_lista_producao.sql`, positiva e negativa por perfil, com paridade de dados e eventos.

## 2. Edge e contrato

- [ ] 2.1 Contrato `packages/contracts/src/tela-lista.ts`.
- [ ] 2.2 Rota `POST /api/telas/lista` no domínio `telas`, com projeção e decifra compartilhadas com a rota rica.
- [ ] 2.3 Testes da rota.

## 3. Front

- [ ] 3.1 Lista pela tela com o interruptor ligado; reserva por 404; busca, cursor e agenda pela rota rica.
- [ ] 3.2 Integração com dublês.

## 4. Ativação

- [ ] 4.1 Medição de antes e depois (`medir-telas`) e prova conectada com contas fictícias.
- [ ] 4.2 Revisão independente, `verificar:ativacao`, `verificar:pr`, PR pronto e CI verde.
- [ ] 4.3 Virada em produção só com autorização.
