## 0. Especificação

- [x] 0.1 Proposta, design, specs e tarefas da tela da ficha, validados com `openspec validate bff-ficha --strict`, em PR só de documentação (draft).
- [x] 0.2 Pendências decididas pela coordenação em 06/12/2026: uma admissão no banco, família na mesma rota (fatia 2), auditoria por paridade.

## 1. Linha de base (sem código de produção)

- [x] 1.1 Inventário confirmado por prova: na pilha local com a fixture fictícia, abrir a Visão com Administradora, CM responsável, Profissional com vínculo, Profissional sem vínculo e Financeiro; registrar pedidos por perfil (M1), resposta e eventos de auditoria de cada rota de bloco. Confirmar ou corrigir a matriz da decisão 6 do design. Divergência volta à coordenação antes do grupo 2.
- [x] 1.2 Medição de antes (M2): `xact_commit`, chamadas de `contexto_acesso_vigente`, de `consultar_sessao_pedido_nativa` e das leituras do cofre por abertura, e tempo por bloco no banco.

## 2. Fatia 1 · banco

Skills: `supabase-postgres-best-practices` (schema, funções, RLS), `security-best-practices`, `security-threat-model` (atualizar o resumo do design com o que mudar), `tdd` nas provas SQL.

- [~] 2.1 (ajustada, ver design "Ajustes da implementação") Extração da regra de leitura de cada bloco da primeira dobra e de baixo da dobra para `ler_<bloco>(p_ator, p_perfil, p_paciente_id, p_opcoes)`, com o owner do domínio, `p_ator = auth_privado.uid()` e grants restritos; as `*_privado` passam a chamá-las. Evidência: todas as provas SQL existentes dos blocos passam sem alteração.
- [x] 2.2 `api.tela_ficha` e `api.tela_ficha_blocos` com owner `ffcmapp_tela_ficha_owner`: admissão única sem trava, atestado único, subbloco por bloco, auditoria por paridade, Financeiro negado antes dos blocos, `nomes` validado.
- [x] 2.3 Prova SQL (`supabase/tests/tela_ficha_producao.sql`, no `verificar:base-producao`; era `scripts/testar-tela-ficha-local.sh`), positiva e negativa por perfil (tabela "Plano de testes" do design), paridade de dados e de auditoria com as rotas separadas, grants das funções internas e do owner, uma admissão por pedido (contada na medição com `track_functions`); nenhum `FOR SHARE/UPDATE` no código da tela nem nas leituras reaproveitadas (conferido no catálogo; a conta gerenciada herda o `FOR SHARE` de `contexto_acesso_vigente`, como registrado em `consulta-sessao-por-pedido` D2). Roda no `verificar:base-producao` (esquema real); o `verificar:banco` não cobre estas provas.

## 3. Fatia 1 · Edge e contrato

- [x] 3.1 `packages/contracts/src/tela-ficha.ts` com os esquemas da primeira dobra, dos blocos e das recusas; teste de contrato (sucesso por perfil, bloco `sem_permissao`/`erro`, 401/403/404/422, `nomes` fora da lista, tamanho).
- [x] 3.2 Domínio `telas` na Edge `api` pelo ponto único de autenticação: atestado, uma RPC, decifra por bloco com falha isolada, `Cache-Control: no-store`, `Server-Timing` sem dado pessoal, interruptor por perfil. Regra assinada por prefixo `/api/telas/*` sem passar de 199 regras.
- [x] 3.3 Teste da rota (Vitest): decifra que falha num bloco não derruba os outros; 401/403 do banco mapeados; interruptor desligado → 404 sem chamar o banco.

- [x] 3.4 Prova local ponta a ponta (pilha + Edge `api` sob Deno, fixture `clinico`): `scripts/paridade-edge/tela-ficha-rodar.sh`, com medição de pedidos, tempo e transações contra as rotas por bloco e negativos.

## 4. Fatia 1 · front

Skills: `vercel-react-best-practices`.

- [x] 4.1 `abrirFicha` sem esperar `GET /api/pacientes` (entregue pelo #274); Visão montada da resposta da tela; blocos sob demanda pela rota de blocos, juntando nomes no mesmo quadro; recusa do caso e de Documentos pelos caminhos atuais; caminho antigo mantido com o interruptor desligado.
- [x] 4.2 (Vitest de integração da Visão montada com dublês, e prova conectada em navegador, no lugar do Playwright com dublês) Playwright com dublês: por perfil, a abertura faz 1 pedido de tela e nenhum pedido de bloco antigo; rolar faz 1 pedido de blocos; 403 da tela derruba a Visão uma vez; `sem_permissao` de Documentos tira a aba; bloco `erro` mostra nova tentativa só nele; interruptor desligado mantém os pedidos antigos.

## 5. Fatia 1 · ativação

- [x] 5.1 (Administradora e Profissional com e sem vínculo, e revogação, no navegador; CM e Financeiro pela prova SQL `tela_ficha_producao.sql` e pela matriz, sem conta conectada nesta rodada) Prova conectada na pilha local (`pnpm run pilha rodar`) com as contas fictícias de Administradora, CM, Profissional com e sem vínculo e Financeiro, incluindo revogação de vínculo entre dois pedidos.
- [x] 5.2 (pedidos, níveis, transações e tempo da tela; o orçamento por etapa na Edge e o tamanho da resposta não foram medidos separadamente) Medição de depois (M1, M2; M3 se possível) contra o orçamento do design.
- [ ] 5.3 Revisão independente (`code-review`, eixos padrões e especificação, com foco em autorização e auditoria), `verificar:ativacao`, `verificar:banco --todos`, `verificar:pr`, PR pronto pelo `scripts/pr-pronto.sh`.
- [ ] 5.4 Virada em produção, só com autorização: migration, publicação, interruptor por perfil na ordem do design, medição por passo, reversão pronta.

## 6. Fatia 2 · família

- [ ] 6.1 Extração das leituras familiares do Portal e ramo `audiencia: "familia"` na agregadora, com admissão familiar vigente.
- [ ] 6.2 Prova SQL familiar: só publicado, outro paciente, vínculo revogado, opt-in, sessão dedicada e geral; paridade de auditoria.
- [ ] 6.3 Portal consumindo a tela; Playwright; medição (meta 8 → 3 pedidos, 2 níveis); revisão e ativação como em 5.
