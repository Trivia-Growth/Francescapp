## 0. Especificação

- [x] 0.1 Proposta, design, spec e tarefas; `npx -y @fission-ai/openspec validate bff-lista --strict`: válido.
- [x] 0.2 Escopo confirmado pela coordenação (06/12/2026): busca, motivo e cursor na rota rica; agenda Google com `consultar`; lembretes fora; migrations a partir de `20261214800000`.

## 1. Banco

Skills: `supabase-postgres-best-practices`, `security-best-practices`, `security-threat-model`, `tdd`.

- [x] 1.1 (ajustada, ver design) Extração do miolo do enriquecimento para `identidade.casos_enriquecidos`, chamada pela rota rica e pela tela. Página, etapas, resumo e distribuição pelas RPCs existentes na mesma transação.
- [x] 1.2 Migration `20261214800000_tela_lista.sql`: `api.tela_lista` com owner `ffcmapp_tela_lista_owner` sem BYPASSRLS, atestado da tela, recorte da carteira conferido, perfil por D2, interruptor `ffcm.telas.lista.perfis` vazio, subbloco por leitura e plano genérico.
- [x] 1.3 Prova `tela_lista_producao.sql`, sobre o esquema de produção, exit 0:
  - interruptor;
  - A, C, P e S com página, resumo, enriquecimento, etapas e distribuição **iguais às RPCs separadas** (inclusive o enriquecimento da rota rica sobre o miolo extraído);
  - alcance;
  - eventos no mesmo `request_id`;
  - F e M recusados sem leitura;
  - atestado de outra operação, ausente e recorte divergente recusados com evento `api.tela_lista` negado;
  - sessão revogada; vínculo revogado entre pedidos;
  - sem FOR UPDATE, com contraprova;
  - privilégios.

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
