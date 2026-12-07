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

- [x] 2.1 Contrato `packages/contracts/src/tela-lista.ts` (consulta sem busca, motivo ou cursor; blocos; `agenda`) e `tela-lista-caminhos.ts`.
- [x] 2.2 Rota `POST /api/telas/lista` no domínio `telas`, que a encaminha à composição de pacientes (rota `tela-lista`, mesma autenticação e cofre da rota rica, atrás de `FFCM_LISTA_CASOS_RICA` e `ffcm.pacientes.ativo`). `consultarTelaLista` faz uma RPC, decifra a página e projeta os itens com `projetarItens`, extraído da rota rica. Tabela de encaminhamento sob o prefixo `/api/telas/*`, sem regra nova na Netlify.
- [x] 2.3 `tela-lista.test.ts`, 5 testes:
  - uma RPC com os dois atestados; página decifrada, enriquecida e com etapas; cursor selado; resumo e distribuição;
  - 404, 401 e 403;
  - 422 para busca e cursor, e 403 para filtro de Administradora, sem RPC;
  - bloco com erro isolado e `agenda: consultar`;
  - responsável para o Profissional e `request_id` divergente derrubam o pedido.
  - `lista-casos.test.ts` e `encaminhamento-api.test.ts` passam sem mudança: 33 testes.

## 3. Front

- [x] 3.1 `web/api.ts` ganha `abrirTelaLista`. Em `web/main.ts`, um pedido da tela por abertura é compartilhado pela página, pelo resumo e pela distribuição (cada parte consumida uma vez, em até 15 s). 404 vale para a sessão. Busca, cursor e motivo vão à rota rica, e página com erro ou `agenda: consultar` também.
- [x] 3.2 `integracao-lista-casos-rica.test.ts`: com a tela ligada, um pedido `/api/telas/lista` e nenhum `casos`, distribuição ou resumo separado. Os demais testes passam com a tela em 404. Suíte web inteira: 203 arquivos e 1.384 testes passando.

## 4. Ativação

- [x] 4.1 Medição local (`medir-telas`, Administradora fictícia no navegador, mediana de 3, pilha `plano`; `FFCM_MEDIDA_TELA_LISTA_PERFIS` liga a tela):

  | Lista | Pedidos | Níveis | Transações | Tempo |
  |---|---|---|---|---|
  | `main` (antes) | 9 | 3 | 72 | 1.050 ms |
  | tela desligada | 10 | 4 | 61 | 1.180 ms |
  | tela ligada | **7** | **2** | **37** | 1.144 ms |

  - A tela substitui `casos` (p50 246 ms), `resumo` (108 ms) e `distribuicao-etapas` (32 ms) por um pedido (p50 154 ms). A Lista renderiza pela tela, com todos os pedidos 2xx.
  - O tempo total local quase não muda, porque a moldura domina e a pilha local não tem swap. O ganho esperado na Nano vem de 3 pedidos e 2 níveis a menos e ~40% menos transações.
  - Com a tela desligada há 1 a 2 pedidos 404 da tela por recarga: a memória do 404 é da sessão em memória, como na ficha. Fica para uma mudança futura guardá-la por aba nas duas telas.
  - Limite: o Profissional não foi medido no navegador nesta rodada; está coberto pela prova SQL e pelos testes.
- [x] 4.2a Revisão independente (Codex, 06/12/2026): ajustes pedidos, sem bloqueantes. Tratado:
  - auditoria do enriquecimento igual à da rota separada;
  - Etapas só com caso clínico, com prova da sessão técnica;
  - recusas sem reserva no front e na Edge;
  - chave com SID e descarte junto com a carteira;
  - janela de revogação documentada na proposta e aceita pela coordenação: o pedido seguinte é recusado;
  - Família 401/403 documentada.
  - Provas: `tela_lista_producao.sql` exit 0 (`TL_PERFIS_E_PARIDADE_OK`, `TL_SESSAO_TECNICA_OK`, `TL_NEGATIVOS_OK`, `TL_PRIVILEGIOS_OK`); Edge 6/6; integração da Lista 32/32, com recusa sem reserva.
- [x] 4.2b Reconferência (06/12/2026): três pontos restantes, corrigidos com um teste cada:
  - `nao_autenticado` de Etapas, resumo ou distribuição recusa o pedido inteiro com 401, e a recusa da distribuição fica `sem_permissao`; prova `TL_RECUSAS_INTERNAS_OK`, com dublês das RPCs na transação;
  - resumo recusado na tela não cai na rota do resumo (integração);
  - chave da promessa e da marca de 404 com o `session_id` (`web/tela-lista-chave.ts` e teste).
- [x] 4.2c Reconferência final aprovada (06/12/2026). `verificar:ativacao` em `45c8aeff` (com a `main` #295): exit 0 (Vitest 1.390; Playwright 280). Selo do `verificar:pr` gravado.
- [x] 4.2d PR #298 fora de draft, com `verificar-ativacao` e `verificar-banco` verdes na CI, e mergeado em `41242baa` (07/12/2026). Interruptor `ffcm.telas.lista.perfis` vazio.
- [ ] 4.3 Virada em produção só com autorização.
