# Estado — jornadas-por-perfil

**Atualizado em:** 05/12/2026 · **Branch em verificação:** `codex/j10-hoje-profissional` · **Por:** Codex

## Onde está

Mudança aberta com proposta, design, tarefas e spec delta (FR-100 a FR-113), a partir da auditoria e das decisões do solicitante de 04/12/2026.

### J8 · Avisos familiares

- PR #222 fora de draft, aguardando aprovação do solicitante. O Portal mostra o sino e a Central de avisos do acompanhamento. A projeção da migration `20261208200000` usa as versões publicadas de documentos e das respostas aos relatos do próprio familiar. A versão segue a faixa reservada pela coordenação após o merge do Financeiro e preserva a precedência J3 → J8 → J9. As fontes de compromisso e revisão do plano entram com J5 e J9.
- `pnpm run verificar:rapido` passou com Node 22 após os ajustes da revisão independente de Padrões e Especificação. A central tem paginação, links ao item com identidade opaca no fragmento e descarte em caso de revogação. A seleção e a marca de leitura usam o mesmo snapshot no banco.
- Tarefas 3.1 e 3.2 verificadas com `scripts/local/com-trava.sh banco scripts/local/pg.sh sh scripts/testar-avisos-familia-local.sh` em PostgreSQL 17 local com dados fictícios. Passaram família gerenciada e dedicada, equipe, caso alheio, sessão trocada, retirada da publicação e revogação de acesso. Abrir preserva as marcas de ciência e do feed; a leitura repetida tem uma marca auditada; nova versão publicada volta a contar; a paginação entregou 50 + 2 avisos sem repetição.
- A prova SQL também passou com a assinatura da origem de plano ausente e com a assinatura presente sem `EXECUTE` para o papel do Portal. A J9 valida a leitura positiva quando instalar a fonte e conceder acesso à configuração.
- A origem de compromisso usa `operacao.compromissos_avisos_familia(uuid)` quando a assinatura existe e o papel do Portal tem `EXECUTE`. A função da J5 fica responsável pelo interruptor e pela audiência. A suíte SQL local passou com a função ausente, presente sem concessão e presente com concessão. Com a fixture concedida, a RPC listou e marcou o aviso no caso autorizado e recusou o outro caso.
- Após integrar o #220, a suíte SQL local da J8 instalou `20261208100000` (Central de atenção) antes de `20261208200000` no mesmo PostgreSQL 17. A suíte passou, incluindo a negativa de `EXECUTE` entre os papéis da Central e do Portal.
- Simulador de roteamento e rota da Ficha passaram no Vitest (26 testes). A prova conectada no commit `76afb4fb` serviu o build pela agregadora e aplicou as migrations no Supabase local. O Chromium encontrou o sino na primeira dobra, Cormorant Garamond e DM Sans carregadas, links ao item e marca de leitura separada em 390 e 1440 px. No HTTP, 200 no próprio caso, 401 sem sessão, 403 para perfis da equipe, outro caso e vínculo revogado. A pilha foi encerrada.
- Vitest passou em 41 testes dos quatro arquivos afetados pelos ajustes de E12 e da carga inicial da família, com `VITEST_MAX_WORKERS=2`. O contrato de encaminhamento exige o domínio registrado na agregadora e recusa dono direto para a rota exclusiva. As fixtures da Ficha cobrem aviso ativo e indisponível.
- O gate local `verificar:pr` selou `4fbfed04`, com 1.223 testes aprovados no Vitest, 263 no Playwright, typecheck Deno e suíte SQL selecionada. O `scripts/pr-pronto.sh 222` ativou o PR com esse selo. O Vitest pulou dois testes nessa etapa e o Playwright pulou 14 cenários auxiliares de captura e inspeção.
- Após integrar a Agenda, passaram os 21 testes da tabela e da agregadora com a lista comum de domínios exclusivos. `verificar:banco --todos` passou em 159 de 160 suítes, incluindo J8 e Agenda. A falha restante é a dívida registrada da cadeia antiga. O runner excluiu três suítes de outras frentes que requerem a pilha ou Deno. O ensaio local da referência de produção também passou.
- No commit integrado `d406d1cd`, a suíte SQL da J8 passou sem pulos, e a migration renumerada foi aplicada depois das migrations do Financeiro no ensaio local sobre a referência de produção. `verificar-ativacao` e `verificar-banco` passaram na [CI de `d406d1cd`](https://github.com/Trivia-Growth/Francescapp/actions/runs/47488455967).
- Comparativos a 390 e 1440 px por perfil em `francescapp-jornadas-2026-12/evidencias/j8/README.md`. A prova em Chromium, a inspeção do diff e as revisões independentes confirmaram que a central só consulta e atualiza os avisos no aplicativo.

### J10 no PR #229

- Hoje do Profissional provado no servidor, com Agenda #214, abertura/retomada pelo serviço existente, indicação de passagem, registro rápido interno por padrão e link ao formulário completo do Diário.
- O catálogo versionado usa a chave `ffcm.registro.modelos` na migration `20261208700000`. A migration `20261208700001` projeta ciência pendente na Agenda do turno próprio. A leitura de disponibilidade do Diário projeta apenas tipos, áreas e instruções genéricas.
- Revisão independente de `34e37718` encontrou opt-in herdado ao trocar caso, perda de texto na recusa de áudio, agenda sem atualização na virada e fixtures da Home anterior. A revisão complementar confirmou as correções.
- Verificação no servidor: `scripts/local/verificar-banco.sh` com as suítes Agenda, Diário, turno atual e grupo 3 passou 4/4 em 20 s. A restauração descartável aplicou as duas migrations e passou as provas complementares. A agenda projeta ciência pendente no turno próprio, preserva negativas para terceiro caso e vínculo revogado e não registra consulta da passagem.
- `pnpm exec vitest run web/transcricao-audio.test.ts --reporter=minimal` passou 11 testes, incluindo retenção do texto em recusa de revisão e de exclusão. O pre-push passou lint, TypeScript, consistência das migrations e ambiente para `933054f8`.
- Revisão independente das correções até `7296bba2` confirmou a projeção SQL, a atualização da data, o reset de audiência e a retenção do texto. A ressalva de duplicação do trecho após revisão e recusa de exclusão foi corrigida em `63f4fdd6`, com contraprova na suíte de áudio.
- `scripts/prova-celular/j10-conectado.sh` passou nos slots 1 e 2 em 390 e 1440 px. A segunda prova incluiu a lateral por perfil (#217) e o pooler do slot alocado (#232). Abriu o turno em dois acionamentos, aguardou a reconciliação e retomou o turno. O reenvio após resposta incerta manteve a chave e a entrada e persistiu uma única evolução interna. A recusa 403 após revogação preservou o texto no rascunho.
- Na mesma prova, a Administradora alterou o catálogo, o Profissional recebeu o modelo e a tentativa de edição pelo Profissional retornou 403. Com microfone sintético e provedor simulado local, a voz entrou no Diário só após revisão. A prova leu a audiência familiar após consentimento, verificou seu reset na troca de pessoa e enviou apenas texto depois de um erro simulado de timeout. A captura de 390 px mostra o rascunho de voz. A integração com o provedor externo permanece sem verificação nesta fatia.
- O GNOME Orca 50.3, com Chromium em sessão X11 isolada, anunciou `Registrar atendimento`, `Registro rápido`, `Pessoa acompanhada` e `Atividade realizada`. As duas ações de abertura do turno foram exercitadas por teclado na prova conectada. O PR #229 concentra o gate e as capturas para o solicitante.
- A primeira ativação na CI aprovou o banco e apontou `ffcm.registro.modelos` na varredura do catálogo. A chave passou a constar diretamente nas leituras das duas rotas do Diário, como nas outras chaves catalogadas. O arquivo `netlify/functions/_shared/configuracao-catalogo-integridade.test.ts` passou em execução direcionada no servidor.
- Compromissos entram pela J5, de acordo com o contrato de projeção registrado em `design.md`. Atribuição de tarefas por conta segue em outra fatia, conforme `tasks.md`.
- Integração com `origin/main` em `dabc8c1e`: o Hoje preserva os painéis de Meus casos e lembretes de revisão para contas autorizadas. As migrations `20261208700000` e `20261208700001` seguem acima de `20261208400000`, a maior versão da base.

## Últimas tarefas concluídas

- J10, itens 8.1 a 8.5 do FR-108. Provas conectadas, leitor de tela, testes SQL e revisão independente registrados acima.
- J8, itens 3.1 a 3.3, com prova SQL, navegador conectado, roteiro de ativação e CI registrados acima.
- Evidência do planejamento: auditoria local registrada em `docs/processo/jornadas-por-perfil-04-12-2026.md`. `pnpm exec openspec validate jornadas-por-perfil --strict` → "Change 'jornadas-por-perfil' is valid".

## J3 · Central da Edilaine (PR #220, branch `claude/jornadas-central-atencao`)

- **Onde está:** 1.1 a 1.5 e B1/B2 (16, 17) concluídas e ativadas localmente em 05/12/2026 (`verificar:ativacao` exit 0). Falta: CI verde e, para o merge, migration remota + publicação da agregadora + variáveis `NETLIFY_ASSINATURA_ROTA_*` dos dois caminhos, com autorização. Migration renumerada para `20261208100000`.
- **Evidências:** prova SQL `testar-central-atencao-local.sh` 1/1 ok (motivos positivos e negativos, X 7→10, pendência resolvida, Profissional só com vínculo, indicadores recusados a Profissional e Família, revogação, auditoria negada, grants estreitos, ponto de extensão J9 com e sem EXECUTE, carga por CM e retorno à família). Prova conectada na pilha local → `CENTRAL_CONECTADA_OK` (Administradora, Profissional e Família a 390/1440; motivo abre a seção; falha dos indicadores não apaga a atenção; X alterado pela Configuração; linha do CM abre a carteira filtrada; revogação recusa).
- **Decisões aplicadas:** X padrão 7 (1 a 90). "Registro" = evolução da equipe vigente no Diário ou turno encerrado; relato da família não conta. "Família sem retorno" = relato vigente com retorno pedido sem evolução vigente com audiência familiar respondendo. Encerrados e transferidos fora. Instante civil por `statement_timestamp()` em São Paulo. `plano_vencido` entra pelo ponto de extensão `operacao.motivos_atencao_extensao` quando J9 instalar `operacao.planos_vencidos(uuid[])` e conceder EXECUTE a `ffcmapp_central_atencao_owner`.
- **Revisão independente (05/12/2026):** aprovado com ressalvas, sem bloqueantes. Corrigidos: turno noturno (aberto há menos de 24 h segue em andamento; "não encerrado" = aberto há mais de 24 h), nome de caso que não decifra vira "Nome indisponível" sem derrubar o bloco, resumo da carteira não é mais buscado na Home da Administradora, fuso de `tarefa_atrasada`, cast protegido por `case`, rótulo "Casos cadastrados", níveis de título, coluna "Pendência vencida" visível no celular, testes de pendência vencida na carga e de atestado de outra operação. Regra de "registro" confirmada pela coordenação e registrada no design §1. Ficam como nota: substituto temporário na carga (J4), regra de família sem retorno também nos indicadores B2, `motivos_atencao` chamada nas duas leituras (medir antes de otimizar).
- **Limitações:** a Configuração segue `netlify` na tabela; na bancada a tela foi provada contra o domínio `configuracao-sistema` da agregadora (a função Node exige pool com DNS e CA). Produção precisará das variáveis `NETLIFY_ASSINATURA_ROTA_*` dos dois caminhos novos (sem publicação nesta fatia).

## J15 e J16 (05/12/2026, branch `claude/pwa-tom-por-perfil`)

- J16 5.1 e 5.2: guia `docs/projeto/tom-por-perfil.md` e textos da família (Portal, agenda e recados, relatórios, atualizações, objetivos, dados do paciente, relato do Diário, erros por `web/tom-familia.ts`). Textos obrigatórios intocados. Regra de negócio inalterada. 5.3 segue contínua.
- J15: casca, manifesto, cores e imagens da casca offline provados em Chromium (`scripts/prova-celular/pwa-instalavel.mjs`). 4.1 (instalar em iPhone e Android reais) continua bloqueada por falta de aparelho.

## J5 e J6 · compromissos do caso e remarcação (05/12/2026, branch `claude/jornadas-compromissos-caso`, PR #233 draft)

- **Onde está:** banco, rotas, contratos e telas feitos (7.1, 7.2, 7.3, 10.1); 7.0 parcial. Revisão independente feita (1 achado importante, local perdido no aceite, e 9 menores; todos corrigidos e conferidos na re-revisão). Ativação (7.4, 10.2) depende do `verificar:pr`, da CI e do teste do solicitante.
- **Evidência:** migration `20261209100000_compromissos_caso.sql` (interruptor `ffcm.agenda_caso.ativo`, desligado por padrão). Prova SQL `scripts/testar-compromissos-caso-local.sh` em banco efêmero com trava: passou (positivos e negativos de vínculo, colega, família, 24 h, aceite, recusa, revogação e auditoria). `web/compromissos-caso.test.tsx` (5) e `netlify/functions/_shared/compromissos-caso.test.ts` (7) passaram; `agenda-operacao`, `acompanhamento-familia`, `portal-familia-acompanhamento`, `cifra-autenticada`, `encaminhamento-api` e `agregadora` seguem verdes. `verificar:rapido` com typecheck e lint verdes. Prova conectada `scripts/prova-celular/compromissos-caso-conectado.sh` na pilha local: 21 verificações passaram após as correções (`docs/auditoria-visual-2026-12/evidencias-compromissos-caso/`). J8 já publicou o wrapper que chama `operacao.compromissos_avisos_familia`; a ordem de merge não importa.
- **Integrações combinadas:** J10 (#229) recebe `{ id, tipo, inicio }` dos compromissos previstos dos casos em que o profissional atua (com a visão mínima); quem mergear por último liga em `main.ts`. J8 (#222) já chama `operacao.compromissos_avisos_familia(uuid)` por wrapper estático (EXECUTE ao owner do Portal provado na SQL desta fatia).
- **J14 (#235), pedido da coordenação:** `operacao.compromissos_busca(integer)` (migration `20261209100100`) devolve id, caso, início, fim, tipo, situação e `completo` com o mesmo alcance da J5, limite de 1 a 101 e janela a partir de 30 dias atrás; EXECUTE ao `ffcmapp_busca_owner` só se o papel já existir (o #235 repete o grant na migration dele). Destinos: `#agenda/compromisso/<id>/<dia>` (Agenda no dia, cartão em destaque e focado) e `#paciente/<caso>/agenda-familiar/<id>` (destaque na Agenda da família). Prova SQL ampliada (colega, família, sem vínculo, limites, interruptor, grants) passou; `web/compromissos-caso.test.tsx` com 8 testes passou; `vitest related` dos arquivos de rota: 390 de 391, e a falha (`integracao-etapas-caso`) passou sozinha 12/12, sob carga 19.
- **Próximo passo:** `verificar:pr` do novo HEAD, CI verde e teste do solicitante pelo roteiro do PR.
- **Bloqueadores:** nenhum para a fatia. Em produção, as regras novas do `netlify.toml` exigem as variáveis de assinatura correspondentes (operação de release, não autorizada aqui).
- **Pendente de confirmação do solicitante:** catálogo fixo de tipos e modalidades; profissional sem gestão do caso agenda só para si; família não vê o nome do profissional; cancelamento visível à família; criação pela Ficha ficou para depois (parte da Agenda); lembretes declarados pela pessoa (resto da FR-089) não entraram.

## J12a (05/12/2026, branch `claude/j12a-contrato-recebimentos`)

- 9.1 concluída: migrations `20261208800000_financeiro_receita_familia.sql` (tabelas `financeiro.contrato_familia`, `financeiro.cobranca`, `financeiro.recebimento`, append-only, e RPC `api.financeiro_receita_privado`) e `20261208800100_grant_financeiro_receita.sql`. Prova: `scripts/testar-financeiro-receita-producao-local.sh`, fases A a D verdes no servidor (comando e marcas em `tasks.md`).
- Decisões de desenho: só Financeiro e Administradora (o profissional marcado com `habilitado_financeiro` é negado aqui); um contrato vigente por caso; uma mensalidade por contrato e competência; um avulso por turno; avulso sugerido de turno encerrado no mês (fuso de São Paulo); origem `compromisso` reservada para J5/J12c; cancelar é retificar.
- 9.2 concluída: rotas na agregadora `api` e telas "Cobranças do mês" (todas as famílias: cobrado, recebido, em aberto, lançar mensalidade, turnos sem cobrança) e "Extrato da família" (contrato, avulsos sugeridos, cobranças, recebimentos, quanto pagou mês a mês, correção por versão). Evidência em `tasks.md`; capturas em `~/.orca/bots/devinho/reports/francescapp-jornadas-2026-12/evidencias/j12a/`.
- Sem imagem de referência para o Financeiro: a comparação é com o build anterior (`antes-financeiro-*`).
- 9.3: revisão independente (com rerrevisão) e `verificar:ativacao` verde no servidor; evidência em `tasks.md`.
- Próximo: CI verde no PR #230 e teste do solicitante pelo roteiro "Como testar". J12b (NF ligada a `cobranca_id`) e J12c (repasse por turno ou sessão) usam este modelo.
- Limitações registradas: sem imagem de referência do Financeiro; mensalidade cancelada só volta por correção; leituras limitadas a 2.000 lançamentos por caso.

## Próximo passo

- Onda 1: J3 e J8 já despachados pela coordenação. Seguem J9 (2.x), J15 (4.1) e J16 (5.1).

- Benchmark de 05/12/2026 (PR `claude/jornadas-benchmark-specs`): FR-114 a FR-123 e tarefas 16 a 25, só documentação. `openspec validate jornadas-por-perfil --strict` resultou em "Change 'jornadas-por-perfil' is valid" (05/12/2026). B1 e B2 (tarefas 16 e 17) estendem a J3 e são candidatos a domingo, 07/12, só se ficarem prontos com prova e revisão. B3 a B10 seguem nas ondas 2 a 4.

## J4 · Meus casos e gestão do caso (`claude/jornadas-meus-casos`)

- **Onde está:** J4a em implementação (corte J4a/J4b aprovado em 05/12/2026, tasks 6.1 a 6.6).
- **Última tarefa concluída:** 6.1. Evidência: `scripts/local/com-trava.sh ffcm-banco scripts/local/pg.sh scripts/testar-meus-casos-local.sh` → saída 0 (05/12/2026), com positivos e negativos de "Meus casos" e do Acesso da família (CM de outro caso, profissional comum, família, ex-responsável, substituição caduca, vínculo revogado, Administradora). Ordem de merge provada fora do repositório com as migrations reais de #220 e #223: J3 → J9 → J4 concede os dois EXECUTE ao owner de J4; J4 → J3 → J9 recebe o da J9, e o da J3 depende do grant simétrico combinado com o dono da J3.
- **Tarefas 6.2 e 6.3 concluídas:** rota e tela verdes nos testes; prova conectada ok (só `main` e integrada com #220/#223), capturas em `docs/auditoria-visual-2026-12/evidencias-meus-casos/`.
- **Revisão independente (codex, 05/12/2026):** 1 bloqueante e 6 achados, todos corrigidos: cancelar só fecha o acesso que a própria conta familiar materializou (policy e função), replay idempotente revalida sessão e alçada, recusa da conta familiar na pré-autorização auditada, caso em que só atua fora de "Meus casos" (cenário do FR-102), cache de papel como retrato com sondagem a cada Ficha, erro visível antes de confirmar o papel. Evidência: teste SQL → saída 0 com os novos negativos; `web/meus-casos.test.tsx` 5/5; provas conectadas (só `main` e integrada) ok no slot 1.
- **Reconferência do revisor (05/12/2026):** 4 achados remanescentes corrigidos: pré-autorização recusa id de vínculo existente (`operacao_divergente`), sondagem da Ficha confere abertura e paciente antes de gravar, rollback cobre wrapper, policy e grants novos, positivo com acesso familiar materializado. Teste SQL → saída 0.
- **Segunda reconferência:** colisão conferida só no caso do próprio convite (sem oráculo entre casos), com teste. Limitação registrada: antes de ligar as rotas familiares (hoje desligadas), reservar o `acesso_id` no servidor; a materialização (20261120400000) ainda audita sucesso numa colisão legada.
- **Ativação (05/12/2026):** `verificar:ativacao` em d78fa5a6 passou lint, typecheck, Deno e contratos/cadastro/funções/proxy; `test:web` teve 2 falhas em `integracao-resumo-carteira` e o celular 1 em `home-primitivas`, ambas por alertas extras do painel em harness sem a rota nova. Corrigido (jornada simulada responde a rota; painel oculto para quem não é CM antes de confirmar o papel); os dois arquivos repetidos: 9/9 e 6/6. Passos restantes do gate (build, trusted types, configuração, local, migrations, ambiente, celular 262 ok) executados. Teste SQL com o número novo → saída 0. **Prova de autorização positiva e negativa executada** (teste SQL e prova conectada).
- **Limitação:** sem função de Case Manager, uma falha de leitura antes de confirmar o papel oculta o painel; recarregar repete.
- **Merge da `main` (J3, J8, J9) em 05/12/2026:** conflitos de acréscimo resolvidos mantendo os dois lados; rótulos de motivo vêm do contrato da J3. Grants conferidos com as migrations reais (J3 → J9 → J4): os dois EXECUTE chegam a `ffcmapp_meus_casos_owner` e nenhum papel temporário persiste. Teste SQL → 0; prova conectada integrada pelas migrations → ok.
- **Próximo passo:** gate, CI e merge; depois J4b. (6.4: `verificar:ativacao` e pr-pronto); depois J4b.
- **Limite do runner:** no slot 2, até a Agenda da `main` dá 503 (cofre sem configuração); provas rodadas no slot 1.
- **Bloqueadores:** nenhum para a J4a. A ativação depende da bancada conectada (tarefa 0.2) para a prova de navegador com dados.
- **Decisões vigentes:** design §2, decisões da coordenação de 05/12/2026 (responsável + vínculo; exportação inalterada; contratos J3/J9; convite familiar segue desligado).
- **Migration:** `20261208400000_meus_casos_gestao_caso.sql` (faixa 20261208400000–20261208499999, reservada pela coordenação em 05/12/2026; renumerar acima da `main` no merge). Rollback em `supabase/drafts/`. Nada aplicado em ambiente remoto.

## J4b · Equipe do caso pelo CM (`claude/jornadas-equipe-caso`, PR #231, base `main` desde o merge do #228)

- **Onde está:** 6.5 e 6.6 implementadas; revisão independente PASS (Codex, 3 rodadas); ativação em andamento (pr-pronto e CI pendentes). PR empilhado sobre o #228 (J4a), com a base declarada.
- **Última tarefa concluída:** 6.5. Evidência: `scripts/local/com-trava.sh ffcm-banco scripts/local/pg.sh scripts/testar-equipe-caso-local.sh` → saída 0 (05/12/2026), com titular e substituto aceitos; CM de outro caso, responsável sem vínculo, profissional comum, família, ex-responsável, substituição caduca (por transferência e pelo relógio), vínculo revogado e repetição com a reserva original após perder a alçada recusados sem efeito e auditados; colisão de id com vínculo de outro caso → `conflito` auditado; Administradora inalterada. Rollback aplicado localmente depois da migration: corpos das quatro funções e ACL de volta ao md5 anterior, policies e papel removidos.
- **6.6 (tela):** prova conectada `scripts/prova-celular/equipe-caso-conectada.sh` (slot 1) → ok: o CM concede e revoga pela tela; caso alheio e família → 403 auditados; caso em que só atua sem a seção. Capturas e comparativos em `docs/auditoria-visual-2026-12/evidencias-equipe-caso/`.
- **Revisão independente:** rodada 1 FAIL (1 bloqueante, 5 importantes, 2 menores), rodada 2 FAIL (1 bloqueante, 1 importante, 2 menores), rodada 3 **PASS**. Corrigidos: colisão de id atômica e auditada no caso do CM, recusa de qualquer perfil decidida e auditada no banco, catálogo com inativos que têm vínculo e `elegivel` sempre booleano, proteção de membership da DF-023, botão de revogação oculto para quem gere o caso, testes de repetição e substituição vencida.
- **Gate de ativação (05/12/2026, HEAD bec124d6):** lint, typecheck, Deno, contratos 210, cadastro 137, funções 372, proxy 853 ok. `test:web` 19 falhas por timeout com load 33 na VM; os 15 arquivos repetidos com load ~9 → 15/15 (79 testes). Passos seguintes do gate (build, trusted types, configuração, local, migrations, ambiente, celular 263 ok) → saída 0. Teste SQL de autorização positivo e negativo → saída 0.
- **Decisões aplicadas (conservadoras, a confirmar com o dono):** o CM concede só a profissional ativo (nunca a si, à Administradora ou à família) e não revoga o vínculo de quem gere o caso (titular ou substituto vigente, inclusive o próprio). A barreira sem paciente vale para quem gere algum caso ou já tem a própria barreira.
- **Riscos residuais fechados (pedido da coordenação de 05/12/2026, antes do merge):** no caminho do CM nenhum id vem confiado do cliente. O banco confere `cadastro.cm_id_derivado` (SHA-256): o vínculo concedido = (ator, caso, profissional, chave de idempotência); a reserva da barreira = (ator, caso, época, ação, vínculo alvo); o comando de encerramento = (ator, época, reserva). Id de vínculo de outro caso, id qualquer, reserva derivada de outro caso e comando qualquer são recusados e auditados; reserva aberta num caso não serve para conceder em outro (`conflito`); revogar no próprio caso com o vínculo de outro caso é recusado. A tela do CM deriva os mesmos ids (`web/id-equipe-caso.ts`, vetor fixo conferido no teste SQL e no Vitest), sem mudar o contrato HTTP; o caminho da Administradora segue com ids aleatórios, como antes. Revisão independente desta rodada (caffca1e): PASS; os dois menores viraram testes (duas abas na mesma reserva derivada: só uma escrita confirma, a outra recebe `conflito_idempotencia`; encerramento repetido após resposta perdida devolve o mesmo recibo sem avançar a época). Decisões da coordenação: as duas regras conservadoras ficam (vão ao dono no sábado); cartões da R5 depois.
- **Visual:** a seção reaproveita o componente da Administradora nos tokens do Design System; os cartões "Equipe Envolvida" da R5 ficam como proposta para o dono (mudariam também a tela da Administradora).
- **Migration:** `20261208900000_equipe_caso_cm.sql` (faixa 20261208900000–20261208999999). Nada aplicado em ambiente remoto. A rota nova exige o segredo `NETLIFY_ASSINATURA_ROTA_328F662A1667074CDFE49C51` no deploy.

## Bloqueadores

- J5 depende do merge de J2 (#214).
- J12a, J12b e J12c dependem da frente J7 (perfil Financeiro) provada.
- As provas conectadas locais dependem da tarefa 0.2 (bancada servindo todas as rotas).

## Decisões vigentes nesta mudança

- D1 a D5 e as decisões 1 a 20 de 04/12/2026, listadas em `design.md`.
- Defaults da coordenação de 04/12/2026 (design): X = 7 dias; agenda local absorvida por J5; avulsos lançados pelo Financeiro com sugestão do realizado; valor por sessão na mesma tabela do turno; passos do tour rascunhados para revisão.
- Relatório mensal com rascunho escrito por IA, revisado e publicado pelo CM, com prompt restrito ao publicável do caso (decisão complementar de 04/12/2026, design §9).
- Substituem: "sem periodicidade obrigatória de revisão" (`plano-cuidado-objetivos`), a exclusão de cobrança, mensalidade e contrato (`financeiro-despesa-e-repasse`) e a agenda com origem no Google (`agenda-e-carteira`).

## Pendente de confirmação do solicitante

- Aprovação dos passos do tour por perfil, depois do rascunho (tarefa 15.1).
- Validação jurídica do catálogo de termos (B8) e escolha e licença dos instrumentos (B9), antes de dados reais.

## J9 · Revisão do plano

### Onde está

FR-107 e tarefas 2.1–2.3 do [PR de planejamento #221](https://github.com/Trivia-Growth/Francescapp/pull/221). A implementação usa o domínio exclusivo da agregadora `api` (E12). A tela do Plano mostra a data civil da próxima revisão, permite ajustar a cadência e oferece o registro ao CM vigente. Seu dia e Casos consomem a mesma projeção de lembretes, com uma linha por caso.

### Decisões vigentes

- Cadência inicial de 30 dias. Sem revisão registrada, usa o início do período ativo mais recente do acompanhamento e, na falta dele, a criação do primeiro objetivo do plano. Casos legados sem os dois marcos usam o cadastro do caso como data-base.
- Em São Paulo, a revisão aparece nos sete dias anteriores e no dia do prazo. A partir do dia seguinte aparece como vencida. Encerrados e transferidos saem dos lembretes e da Central.
- A Administradora pode ajustar a cadência. Registrar exige CM vigente com vínculo atual, inclusive quando o CM tem perfil de Administradora. A substituição usa a regra vigente de FR-037.
- O registro é independente da revisão de um objetivo e recalcula o prazo. Substitui a decisão de novembro de não haver periodicidade obrigatória em `plano-cuidado-objetivos`.
- A ordenação de implantação conjunta é J3 (#220), J8 (#222) e migration J9. A regra da Central chama a projeção de J9 para `plano_vencido`. A integração com o Portal acrescenta `plano_revisado`. Meus casos (J4) chama `operacao.proximas_revisoes_plano(uuid[])`, que serve também de fonte à Central e preserva o alcance do caso. Cada concessão de execução é limitada ao owner consumidor. A aplicação isolada de J9 não instala os consumidores ausentes.

### Fronteiras e evidência

- A Edge valida sessão, origem da escrita e esquema. A RPC revalida a sessão, a assinatura das mutações e o alcance do caso. Lê o CM sob as travas usadas por mudança de responsável e revogação. A versão esperada impede repetir uma gravação incerta ou sobrescrever uma alteração concorrente.
- RLS e grants deixam as tabelas de histórico fora do acesso direto. O nome cifrado só entra na projeção autorizada do lembrete. O Portal recebe referências de revisões registradas com objetivo publicável e ainda publicáveis, sem teor clínico.
- Revisão independente do diff `a806254f...5867b15d`: Spec aprovou com quatro ajustes, Padrões pediu isolamento da falha de chunk, composição sem duplicar consultas dos consumidores e uso do mesmo instante na Central. A nova rodada confere as correções.
- **2.1 concluída.** Prova SQL focal passou no PostgreSQL descartável com `scripts/local/com-trava.sh banco scripts/local/pg.sh scripts/testar-revisao-plano-local.sh`. Cobriu prazo padrão e fronteiras de data, ajuste por CM e Administradora, recalcular e limpar lembrete, negar outro caso, negar acesso sem atestado, negar vínculo revogado, filtrar projeção para a família e conferir a reabertura e o primeiro dia vencido. `pnpm run verificar:banco` confirmou 1/1 e aplicou a migration sobre o esquema descartável restaurado da referência de produção.
- A prova SQL de J9 roda em dois clusters descartáveis, com e sem `ffcmapp_meus_casos_owner`. No cenário com o papel, a concessão permite consultar prazos vencidos e em dia, respeita o vínculo e recusa a consulta com a flag desligada ou mais de 2.000 IDs. A Central mantém acesso à projeção de vencidos.

- **2.2 concluída.** Prova conectada isolada da J9 com Auth, PostgREST, Deno e Vault locais passou a 390 e 1440 px. Confirmou lembrete nos dois destinos, cadência ajustável, revisão por teclado, limpeza do lembrete, recusa a outro caso e preservação das telas quando falha o carregamento do módulo. O sino da equipe segue fora deste recorte.

- **Integração local comprovada.** O checkout descartável `e1c3e219` reuniu J3 `f74b77d6`, J8 `ce812ca9` e a revisão da J9. A Central exibiu e removeu `plano_vencido` após o registro; a família vinculada recebeu `plano_revisado` pelo sino e outro vínculo recebeu 403. A J3 e a J9 usam o `statement_timestamp()` da instrução, inclusive na virada da data civil. A migration da J9 concede acesso às projeções sem redefinir as funções dos consumidores.
- Capturas comparativas a 390 e 1440 px concluídas com verificação do recuo interno do painel na ficha. Evidências locais em `francescapp-jornadas-2026-12/evidencias/j9`. O gate inicial identificou a hipótese legada de que todo domínio tem Edge Function própria. O ajuste E12 passou em 23 testes da agregadora, encaminhamento e simulador.
- **2.3 concluída.** O gate local `pnpm run verificar:pr` gravou o selo de `445354d3` após 1.200 testes Vitest e 263 cenários Playwright aprovados, checagem de Deno, suíte SQL da J9 e ensaio sobre a referência restaurada. Houve dois pulos no Vitest e 14 no Playwright. A prova conectada e os dois cenários SQL de autorização da J9 executaram. `scripts/pr-pronto.sh 223` tirou o PR do draft.
- A primeira ativação no GitHub identificou a leitura assíncrona do prazo na fixture do teste de reconfirmação de audiência. A fixture agora responde às duas rotas de revisão antes de registrar a sequência da reconfirmação. As cinco provas de revogação e cancelamento passaram no Vitest local após esse ajuste.
- Após integrar a fatia de Financeiro (#219), a migration da J9 passou a `20261208300000`, na faixa reservada pela coordenação e acima das versões vigentes da `main`. A suíte SQL da J9 passou com o novo nome e a referência local recebeu as migrations de Financeiro seguidas da J9. Os 37 testes afetados de roteamento, reconfirmação e resumo passaram.
- Após integrar o #232, `scripts/prova-celular/revisao-plano-conectada.sh` passou a usar `pilha rodar` com o pooler do slot e as portas e o projeto fornecidos pela pilha. A prova conectada passou nos slots 2 e 3 a 390 e 1440 px. As portas de ambos os slots ficaram livres após cada execução.
- A prova conjunta foi repetida após o merge de `origin/main` em `9184a787`, com J3 e J8 integradas. O slot 2 mostrou a revisão vencida na Central a 1440 px, retirou o motivo após a gravação e mostrou o aviso no sino a 390 px apenas para a família vinculada. A migration `20261208300000` vem depois das migrations de J3 e J8.

### Próximo passo

As revisões independentes de Padrões e Spec aprovaram a J9, e Padrões aprovou o contrato adicional da J4. O PR segue para o merge da coordenação após o gate local e os checks do GitHub do HEAD integrado.

## J12b · Notas fiscais

- [PR #241](https://github.com/Trivia-Growth/Francescapp/pull/241) com base `main` após a integração da J12a (#230). As duas rotas são exclusivas da agregadora (E12). A aba registra NF da família vinculada à cobrança e, opcionalmente, ao recebimento da mesma cobrança. NF ou recibo do profissional vincula-se ao turno encerrado com valor apurado. Sessões entram com J12c.
- **12.1 concluída.** `scripts/local/com-trava.sh banco scripts/local/guarda-local.sh scripts/testar-financeiro-receita-producao-local.sh` retornou `J12B_SQL_OK` no esquema de produção restaurado localmente em PostgreSQL 17. Conferiu audiência, vínculo, revogação, grants, auditoria, reserva e retomada. O roteiro `scripts/prova-celular/financeiro-notas-fiscais-conectada.sh` retornou `J12B_CONECTADA_OK` em `8974d7ba`. A Edge recusou a requisição sem anexo, tipo incompatível e tamanho declarado acima de 5 MB. Financeiro e Administradora abriram o PDF íntegro pela rota autenticada. Família, CM vinculado e profissional com marca financeira receberam HTTP 403 na lista e no anexo. O envio retomado preservou um arquivo e um registro.
- Revisões independentes de Padrões e Spec pela Orca. O código corrigido exige a raiz de um Drive compartilhado dedicado, compara com o Drive clínico, verifica a ACL exclusiva da conta de serviço e reserva o ID antes de enviar. O SQL e a prova conectada cobrem as fronteiras da aplicação em ambiente descartável, com o Drive simulado em loopback.
- **12.2 concluída.** No build conectado, a Administradora registrou um recibo no navegador e conferiu a listagem. A interface apresentou a aba aos dois perfis permitidos e a omitiu para Família, CM e Profissional com marca financeira. O índice em `francescapp-jornadas-2026-12/evidencias/j12b/README.md` reúne as dez capturas e quatro comparativos a 390 e 1440 px. A J12a foi a referência direta para o Financeiro, com a imagem 24 como guia de composição. `pnpm run verificar:pr` selou `8974d7ba` após 2.133 testes Vitest, 265 cenários Playwright, tipagem Deno, uma suíte SQL afetada e ensaio com 42 arquivos sobre o esquema de produção restaurado. `scripts/pr-pronto.sh 241` retirou o PR do draft para os checks de Qualidade.
- Na liberação, a Administradora configura a raiz fiscal e confere a topologia, a ACL efetiva e a disponibilidade no Google Drive. A publicação precisa das duas assinaturas de rota da Netlify indicadas em `netlify.toml`. Após integrar o acesso interno do Financeiro (#248), a migration fiscal foi renumerada para `20261212002700_financeiro_nota_fiscal.sql`, acima da `main` e dos PRs abertos consultados, com o SQL preservado. A aprovação visual cabe ao solicitante.
- Após a renumeração, a prova conectada em `24faf017` repetiu `J12B_CONECTADA_OK`. O gate local selou esse commit com 2.158 testes Vitest, 265 cenários Playwright, tipagem Deno, uma suíte SQL afetada e ensaio com 46 arquivos sobre a referência restaurada. O build manteve os comparativos de Financeiro e Administradora a 390 e 1440 px.

## J13 · Tour de primeiro acesso (branch `claude/j13-tour-primeiro-acesso`)

- **Onde está:** 15.1 e 15.2 implementadas (06/12/2026); ativação do PR pendente (gate local, prova conectada, revisão independente, CI).
- **Decisões aplicadas:** o servidor escolhe o tour pelo perfil da conta e, no perfil profissional, pela responsabilidade vigente por caso ativo (Case Manager); a primeira marca vale (concluir ou pular grava uma vez); Esc pula; "Rever o tour" não grava; falha de rede ou permissão nunca abre nem bloqueia nada. Interruptor `ffcm.tour.ativo` nasce desligado para não surpreender quem já usa o sistema; a Administradora liga em Configuração.
- **Evidência já obtida:** prova SQL `scripts/local/com-trava.sh banco scripts/local/pg.sh sh scripts/testar-tour-primeiro-acesso-local.sh` → exit 0 (positivos por perfil, primeira marca vale, outro aparelho, CM transferido ou encerrado, negativas de sessão alheia, sem JWT, revogada, conta inativa, interruptor desligado, acesso direto à tabela e grants). Mutação na regra "última versão do caso" faz a prova falhar em `CM_TRANSFERIDO`. Vitest dos arquivos novos e de `encaminhamento-api.test.ts` verdes.
- **Prova conectada (06/12/2026):** `scripts/prova-celular/tour-conectado.sh` na pilha local (Deno, Auth, PostgREST, Vault) → `TOUR_CONECTADO_OK`. Interruptor desligado: leitura `ativo:false`, gravação 404, nenhum diálogo. Ligado: Administradora, Profissional (Esc pula), Case Manager (mesma conta com caso sob responsabilidade recebe o tour dele sem herdar a marca do Profissional), Família e Financeiro percorrem o tour pelo teclado a 390 e 1440 px, com fontes Cormorant e DM Sans carregadas, sem rolagem lateral, fundo inerte para leitor de tela e foco inicial no botão principal; concluir leva à primeira ação; recarregar e outro aparelho não mostram de novo; "Rever o tour" abre sem gravar. Negativas HTTP: sem sessão 401, sessão de outra pessoa 401, ação inventada 422, tour imposto no corpo 422. A prova achou e corrigiu o foco indo ao título (Enter parava de avançar). Capturas: `francescapp-jornadas-2026-12/evidencias/j13/`.
- **Limitação:** a captura da Família mostra "Serviço temporariamente indisponível" ao fundo porque a conta fictícia da pilha não tem caso vinculado; não afeta o tour.
- **Revisão independente (06/12/2026, revisor separado, só leitura):** sem defeito de segurança nem de regressão em `web/api.ts`. Achados tratados: texto da Administradora citava "valores" em Administração (removido, a área financeira depende de audiência); passo 3 da Família afirmava "não é canal de urgência", que não existe na tela do Portal (removido, ficou "a coordenação vai ler", frase do guia de tom). Foco: passou a só voltar ao botão principal quando o botão focado saiu da árvore, para não competir com o anúncio `aria-live`. Notas aceitas: quem vira Case Manager vê um segundo tour uma vez (chaves por tour, intencional); POST grava o tour vigente no instante, efeito só cosmético; o foco com leitor de tela real não foi verificado (só teclado).
- **Ativação (06/12/2026):** `pnpm run verificar:pr` selou `46d78343` (merge da `main` incluído): Vitest 1.244/1.244 (2 pulados já existentes), Playwright 265/265, typecheck Deno, suíte SQL selecionada. Duas rodadas anteriores falharam por teste de lista exata de pedidos da família (corrigidos: o tour sai da lista) e por timeout sob carga da VM (arquivos passaram sozinhos; rodada limpa com `VITEST_MAX_WORKERS=2`). `scripts/pr-pronto.sh 242` ativou o PR. Falta: CI verde (ignorar `ffcmapp-old`), aprovação do solicitante e, só depois, ligar `ffcm.tour.ativo` (15.3, operação remota fora do PR).
- **Renumeração (06/12/2026):** migration passou a `20261211100000_tour_primeiro_acesso.sql` (main até `20261210100000`, PRs abertos até `20261210950000`), após merge da `main`. Prova SQL e prova conectada repetidas: exit 0 e `TOUR_CONECTADO_OK`. Confirmado que o "Serviço temporariamente indisponível" ao fundo da Família é da bancada: com o interruptor desligado e sem tour, `/api/familiar/pacientes` responde 503 e o aviso já aparece.

## B4 · Objetivos mensuráveis com escala de progresso (FR-117, tarefa 19)

**Branch** `claude/b4-objetivos-gas` · [PR #243](https://github.com/Trivia-Growth/Francescapp/pull/243) · migration `20261211150000`: acima da `main` (`20261211100000`, J13) e abaixo da B6 (`20261211200000`), que depende dela. Aprovada pela coordenação em 06/12/2026, por delegação do dono.

### Onde está

- 19.1, 19.2 e 19.3 concluídas. O gate local `verificar:pr` gravou o selo em `e5cef59a`, com a main integrada e a migration então numerada `20261210950000`, e `scripts/pr-pronto.sh 243` ativou o PR. A CI do HEAD ainda precisa estar verde, e o merge depende do solicitante.
- Medida opcional no envelope do objetivo (linha de base, resultado esperado e prazo). O nível de −2 a +2 é gravado na confirmação da revisão da J9, junto com ela, em `cadastro.nivel_objetivo`. A RPC `api.progresso_objetivos` (security definer) chama `api.revisao_plano` na mesma transação. As rotas são exclusivas da agregadora (E12): `/api/progresso-objetivos/:paciente_id` e `/api/familiar/pacientes/:paciente_id/progresso-objetivos`.
- O Plano da equipe mostra o painel "Progresso dos objetivos" com o último nível, um mini-gráfico e o histórico em tabela. No Plano da família aparecem só os objetivos publicados e os níveis registrados enquanto o objetivo era público, sem observação nem autor.

### Evidências

- Prova SQL `scripts/local/com-trava.sh banco scripts/local/pg.sh scripts/testar-progresso-objetivos-local.sh` passou no PostgreSQL 17 local em 05/12/2026, também após os ajustes da revisão. Cobriu:
  - faixa no banco e na RPC: 3, −3, 0,5 e texto recusados;
  - objetivo sem medida lido normalmente;
  - objetivo de outro caso e revisão assinada para outro caso recusados;
  - chamada sem atestado e repetição da mesma versão (`conflito_versao`) recusadas;
  - histórico com duas revisões preservado;
  - família só com o publicado, retirada da publicação e nível interno não vazando após publicar;
  - sessão familiar legada;
  - profissional com vínculo, sem ser o CM, lê mas não registra;
  - CM sem vínculo no caso, Administradora sem registro e revogação do vínculo;
  - flag desligada.
- Vitest: `web/progresso-objetivos.test.tsx` (3), PDF com medida e os 85 testes de encaminhamento, agregadora, ficha e plano afetados. Primeira rodada do gate: falharam `integracao-etapas-caso` (passou isolado, 12/12) e um `page.goto` com tempo esgotado sob pressão de memória. A rodada seguinte, no HEAD final, passou inteira.
- A prova conectada `scripts/prova-celular/progresso-objetivos-conectada.sh` roda numa pilha descartável. Ela registra pela tela, confere as recusas HTTP (outro caso 403, família de outro caso 403, família na rota da equipe, sem origem 422, fora da faixa 422, repetição 409 e Administradora 403 ao registrar) e gera capturas a 390 e 1440 px por perfil. Evidência em `francescapp-jornadas-2026-12/evidencias/b4/`.

### Decisões vigentes

- Poucos campos: a medida tem três campos opcionais. O indicador observável é o campo obrigatório existente "Como observar o progresso". O nível é o único campo obrigatório quando alguém decide avaliar um objetivo. A observação é opcional.
- O nível é registrado só na revisão, nunca em cada registro, e só pelo CM vigente com vínculo (regra da J9). Nada muda o estado do objetivo automaticamente, e não há IA no fluxo.
- A família vê o nível se ele foi registrado com o objetivo público e se a versão vigente continua pública.

### Pendências e notas

- **A confirmar com o solicitante:** "Linha de base" (opcional, mensurável) coexiste com "Situação inicial" (obrigatória, descritiva). A coordenação manteve os dois por ora e leva a dúvida ao dono no sábado.
- Produção precisará das variáveis `NETLIFY_ASSINATURA_ROTA_*` dos dois caminhos novos. Alterar secrets exige autorização, e não há publicação nesta fatia.
- Notas da revisão: quando a J9 recusa dentro do registro com níveis, fica só o evento `negado` do B4, porque o da J9 é desfeito junto. No sucesso há dois eventos `permitido` com o mesmo `request_id` (B4 e J9). O painel de progresso só se atualiza depois de editar um objetivo quando a página é recarregada.
