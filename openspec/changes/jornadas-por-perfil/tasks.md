# Tasks

Cada fatia é um PR vertical (`claude/<fatia>` ou `codex/<fatia>`), aberto como draft e testável pelo solicitante. Política de verificação: a de `AGENTS.md`, seção “Execução enxuta”. Durante o desenvolvimento, só `pnpm run verificar:rapido`. Cada teste novo executa uma vez. Na ativação, `pnpm run verificar:ativacao` e o roteiro "Como testar". Os testes SQL positivos e negativos de autorização e RLS são obrigatórios na ativação: se não executarem, o bloqueio fica registrado aqui.

As rotas novas entram como domínio da agregadora `api` da Edge, com RPC `security definer` e gate no banco. Nenhuma tarefa autoriza deploy, migração remota, concessão real ou dados reais.

**Escala de esforço:** P até 3 dias · M de 4 a 7 dias · G de 8 a 10 dias.

**Fora desta mudança, em andamento** (não duplicar): J1 lateral por perfil (`ctx_23a773a8e888`), J2 Agenda da operação (#214), J7 perfil Financeiro (D1), D5 leitura da Administradora (#215).

## 0. Preparação

- [x] 0.1 Reconciliar `agenda-local-e-lembretes` (FR-089) com o compromisso do caso de J5. Decisão: absorvida por J5 (default da coordenação de 04/12/2026, registrado no design). O delta de FR-089 é ajustado dentro de J5. Evidência: design, seção "Defaults da coordenação".
- [ ] 0.2 Levar a bancada local a servir todas as rotas pela agregadora `api` e a semear os interruptores com `exposicao='servidor'`. A auditoria de 04/12 mostrou 503 sem isso. Coordenar com o PR #216 (pilhas paralelas). Evidência: Diário, Plano e Documentos respondem 200 na pilha local para um profissional vinculado.

## 1. J3 · Regra de atenção e Central da Edilaine (FR-100, FR-101) · M · onda 1

**Objetivo:** a Edilaine entra e vê os casos que pedem atenção e, abaixo, só indicadores de operação.
**Telas:** Início da Administradora (`#home`), com bloco "Pedem atenção" (motivos e data por caso, link ao ponto exato) e bloco "Operação" (casos por situação e etapa, turnos de hoje, turnos não encerrados). Configuração ganha o ajuste "Dias sem registro".
**Servidor:** `operacao.motivos_atencao(uuid[])` e `operacao.casos_em_atencao(limite, cursor)`. Rotas `GET /api/operacao/atencao` e `GET /api/operacao/indicadores` no domínio `operacao`.
**Migrations:** as funções, a chave `ffcm.atencao.dias_sem_registro` no catálogo e os grants.
**Dependências:** J1 mergeada. O motivo `plano_vencido` chega com J9.

- [x] 1.1 Migration e testes SQL: cada motivo positivo e negativo; Profissional sem vínculo é recusado; Administradora vê todos; alterar X muda o resultado.
  - Evidência (05/12/2026, PR #220): `20261208100000_central_atencao.sql` e `supabase/tests/central_atencao_local.sql`; `scripts/local/verificar-banco.sh scripts/testar-central-atencao-local.sh` → 1/1 ok, base de produção aplicada. Mutações nas asserções falham como esperado.
- [x] 1.2 Rotas na agregadora com contratos em `packages/contracts`. Testes de rota para 401, 403 e 200.
  - Evidência: domínio `operacao` (E12, lista `dominiosExclusivosDaApi` em `encaminhamento-api.ts`), `central-operacao.test.ts`, `encaminhamento-api.test.ts`, `encaminhamento-simulador.test.ts` e `agregadora.test.ts` verdes.
- [x] 1.3 Central em React com estados independentes por bloco, celular primeiro, Cormorant e DM Sans.
  - Evidência: `web/central-administradora.tsx`; testes de componente e de casca verdes; prova conectada `scripts/prova-celular/central-atencao-conectada.sh` → `CENTRAL_CONECTADA_OK` com capturas 390/1440 por perfil.
- [x] 1.4 Ajuste de X em Configuração (padrão de 7 dias), com versão e auditoria.
  - Evidência: chave no catálogo (faixa 1–90, recusa no banco); na prova conectada a Administradora grava 10 pela tela (versão incrementada no banco) e "Sem registro recente" sai de Gabriel (9 dias).
- [x] 1.5 Ativação: roteiro "Como testar" com Administradora, Profissional negado e X alterado.
  - Evidência (05/12/2026): `pnpm run verificar:ativacao` → exit 0 (web 1221/1221, Playwright 263/263, Deno, build); prova SQL 1/1; prova conectada `CENTRAL_CONECTADA_OK`; revisão independente aprovada com ressalvas, correções re-revisadas. Roteiro no PR #220.

**Aceite:** os cenários de FR-100 e FR-101. Nenhum valor financeiro na Central. A falha de um bloco não apaga o outro.

## 2. J9 · Revisão do plano com cadência e lembrete (FR-107) · M · onda 1

**Objetivo:** cada caso tem cadência de revisão (padrão mensal), e a revisão vencida avisa o CM e alimenta a atenção.
**Telas:** no Plano do caso, "Próxima revisão em…", ajuste da cadência (CM responsável e Administradora) e ação "Registrar revisão".
**Servidor:** `cadastro.cadencia_revisao_plano` versionada, RPC de registro de revisão, motivo `plano_vencido` em `motivos_atencao` e aviso FR-072 ao CM.
**Migrations:** tabela, RLS, RPC e extensão da função de atenção.
**Dependências:** J3, só para o motivo, que pode ser acrescentado depois.

- [x] 2.1 Migration e testes SQL: padrão de 30 dias; ajuste por CM responsável aceito e por CM de outro caso negado; revisão recalcula.
- [x] 2.2 Lembrete ao CM em Seu dia e Casos, sem duplicar enquanto não houver revisão. A integração ao sino da equipe segue pendente conforme o design.
- [x] 2.3 Tela no Plano e ativação do PR. Gate local selado e provas registradas no estado.

**Aceite:** cenários de FR-107. A decisão "sem periodicidade obrigatória", de `plano-cuidado-objetivos`, aparece como substituída no estado daquela mudança.

## 3. J8 · Avisos à família dentro do app (FR-106) · M · onda 1

**Objetivo:** a família é avisada, só no app, de resposta ao relato, compromisso novo ou alterado, documento publicado e plano revisado.
**Telas:** sino no Portal da família, com lista, não lido e link ao item. Celular primeiro.
**Servidor:** extensão de FR-072 com audiência `familia` e os quatro tipos derivados das fontes publicadas. Rota familiar de avisos com o gate de acesso vigente.
**Migrations:** tipos, leitura familiar e marcação de leitura.
**Dependências:** `pwa-e-avisos-no-app`. Os tipos `compromisso` e `plano_revisado` ficam ativos quando J5 e J9 existirem.

- [x] 3.1 Migration e testes SQL: familiar com acesso vê; outro caso é negado; revogação retira; abrir não registra ciência.
- [x] 3.2 Tipos `retorno_relato` e `documento_publicado` primeiro, porque as fontes já existem.
- [x] 3.3 Sino no Portal e ativação.

**Aceite:** cenários de FR-106. Prova de que nenhuma chamada externa de envio existe.

## 4. J15 · App instalável · P · onda 1

**Objetivo:** concluir `pwa-e-avisos-no-app` (FR-071): ícone na tela inicial, tela cheia e casca offline.

- [ ] 4.1 Executar as tarefas 4.1 a 4.5 de `pwa-e-avisos-no-app` (iPhone, Android, ativação, revisão). Evidência registrada lá, não aqui. **(05/12/2026) Parcial:** casca, manifesto, ícones, cores e prova de navegador feitos; falta só a instalação em iPhone e Android reais (bloqueador de aparelho). Ver `pwa-e-avisos-no-app/tasks.md`, grupo 4.

## 5. J16 · Tom por perfil (FR-113) · P/M · onda 1 (guia) + contínuo

**Objetivo:** linguagem acolhedora na família e objetiva na equipe.
**Telas:** todas, por audiência. A saudação usa o nome exibível quando a fonte for autorizada.

- [x] 5.1 (05/12/2026) Escrever `docs/projeto/tom-por-perfil.md`, com exemplos de vazio, erro, sucesso e confirmação por audiência.
- [x] 5.2 (05/12/2026) Revisar os textos do Portal da família (portal, Diário, Agenda, Documentos), preservando os textos obrigatórios.
- [ ] 5.3 Cada fatia seguinte aplica o guia às suas telas. Revisão de texto no checklist do PR.

**Aceite:** cenário de FR-113. Os testes de textos obrigatórios continuam verdes.

## 6. J4 · Meus casos do CM e gestão do caso (FR-102, FR-103) · M · onda 2

**Objetivo:** o CM vê primeiro os seus casos por atenção e gere o acesso da família, a equipe e a exportação deles.
**Telas:** "Meus casos" (responsável × atuo), com ação embutida para acordar periodicidade. Na Ficha, grupo "Gestão do caso" (Acesso da família, Equipe do caso, Exportação) para o CM responsável.
**Servidor:** filtro de responsável na lista com `motivos_atencao`, e gate "responsável vigente ou substituto" nas RPCs de acesso familiar, vínculos profissionais e exportação.
**Migrations:** policies restritivas e gates, com rollback em `supabase/drafts`.
**Dependências:** J3. Interação com `substituicao-temporaria-case-manager`.

Corte aprovado pela coordenação em 05/12/2026 (design §2): **J4a** neste primeiro PR e **J4b** no seguinte, reaproveitando o mesmo gate.

**J4a · Meus casos, gate único, Acesso da família e Exportação** (`claude/jornadas-meus-casos`)

- [x] 6.1 Gate único `cadastro.gere_caso` e testes SQL (`supabase/tests/meus_casos_local.sql`): CM responsável pré-autoriza, lista e cancela o acesso da família; CM de outro caso, profissional comum e família são negados, sem efeito e com a recusa auditada; substituto vigente é aceito; responsabilidade transferida tira a alçada do ex-titular e do substituto dele; vínculo revogado tira a alçada; Administradora alcança todos. Evidência: `scripts/local/com-trava.sh ffcm-banco scripts/local/pg.sh scripts/testar-meus-casos-local.sh` → saída 0 (05/12/2026).
- [x] 6.2 "Meus casos" ordenado pela regra de J3, com próxima revisão (J9) e turnos da Agenda, e os casos em que só atua fora da lista (ficam na carteira geral, com aviso no painel; cenário do FR-102). Rota `GET /api/meus-casos` no domínio `meus-casos` da agregadora. Evidência: `meus-casos.test.ts` (4) e `web/meus-casos.test.tsx` (4) verdes; prova conectada `scripts/prova-celular/meus-casos-conectada.sh` → ok, só `main` e integrada com #220/#223 (05/12/2026), capturas em `docs/auditoria-visual-2026-12/evidencias-meus-casos/`.
- [x] 6.3 Gestão do caso na Ficha liberada pelo servidor: Acesso da família e Exportação para o CM responsável. Evidência: na mesma prova conectada, a Ficha de P31 (responsável) tem as duas seções e a de P34 (só atua) não tem nenhuma.
- [x] 6.4 Ativação da J4a. Evidência no `estado.md` (05/12/2026): gate de ativação, teste SQL de autorização positivo e negativo, prova conectada; revisão independente PASS.

**J4b · Equipe do caso pelo CM** (`claude/jornadas-equipe-caso`, PR #231, base `main` depois do #228)

- [x] 6.5 Equipe do caso pelo CM responsável: barreira de acesso, conceder e revogar `acesso_paciente`, listar vínculos e catálogo de profissionais, com o gate `cadastro.gere_caso` e testes SQL positivos e negativos (CM de outro caso, ex-responsável, profissional comum, revogação). Evidência: `scripts/local/com-trava.sh ffcm-banco scripts/local/pg.sh scripts/testar-equipe-caso-local.sh` → saída 0 (05/12/2026), com titular e substituto aceitos; CM de outro caso, responsável sem vínculo, profissional comum, família, ex-responsável, substituição caduca (inclusive com reserva aberta antes) e vínculo revogado recusados sem efeito e auditados; Administradora inalterada. Rollback provado localmente (corpos e ACL de volta ao md5 anterior).
- [ ] 6.6 Seção Equipe com acesso na Gestão do caso para o CM responsável e ativação da J4b. Tela e prova conectada ok e revisão independente PASS (05/12/2026, ver `estado.md`); pendente: pr-pronto e CI verde.

**J4c · Exportação só do CM responsável e da Administradora** (`claude/exportacao-cm-admin`, decisão do dono de 06/12/2026)

- [x] 6.7 Gate da exportação: `api.exportacao_operacao_privada` passa a exigir, da profissional, vínculo vigente E ser case manager atual do caso (`cadastro.case_manager_atual`), nas três ações (registrar, confirmar entrega, listar). Migration `20261214700000` por âncora única, rollback em `supabase/drafts`. A Ficha já oferecia a seção só a quem gere o caso (J4a); teste de tela novo em `web/integracao-visao-acesso.test.ts`. Evidência em `estado.md` (06/12/2026).
- [ ] 6.8 Ativação da J4c: revisão independente PASS, `verificar:pr`, `verificar:ativacao`, `verificar:banco --todos` e pr-pronto feitos (07/12/2026, `estado.md`). Pendentes: CI verde e o roteiro "Como testar" na pilha conectada.

**Aceite:** cenários de FR-102 e FR-103.

## 7. J5 · Compromissos do caso (FR-104) · G · onda 2

**Objetivo:** a agenda nasce no sistema. O CM e os profissionais do caso criam e alteram. Os colegas veem horário e tipo. A família vê o publicado sem digitação manual.
**Telas:** criar e alterar compromisso pela Agenda (J2) e pela Ficha. Agenda da família alimentada automaticamente.
**Servidor:** `cadastro.compromisso_caso` versionado, CRUD no domínio `agenda`, projeção restrita (horário e tipo) para colegas, projeção familiar e inclusão na leitura consolidada de J2.
**Migrations:** tabela, catálogo de tipos, RLS, RPCs e projeções.
**Dependências:** J2 mergeada. A tarefa 0.1 está decidida (absorção da agenda local).

- [ ] 7.0 Ajustar o delta de `agenda-local-e-lembretes` (FR-089) para o compromisso do caso e migrar seus lembretes para avisos no app, sem tabela paralela. **(05/12/2026) Parcial:** a reconciliação está registrada no topo da proposta e das tarefas de `agenda-local-e-lembretes` (compromisso local = compromisso do caso, sem tabela paralela). Os lembretes declarados pela própria pessoa ainda não existem e ficam como pendência explícita.
- [x] 7.1 Testes SQL: criar com vínculo; sem vínculo é negado; colega recebe só horário e tipo; audiência `equipe` não chega à família; correção preserva a versão. **(05/12/2026)** `supabase/tests/compromissos_caso_local.sql` pelo runner `scripts/testar-compromissos-caso-local.sh` (via `scripts/local/com-trava.sh ffcm-banco scripts/local/pg.sh`): passou, com interruptor, atestado, sessão alheia, família na RPC da equipe, outro caso, profissional não vinculado, colega sem conteúdo e sem alteração, CM e Administradora, retirada da família, conflito de versão, revogação e auditoria.
- [x] 7.2 Escrita e leitura nas telas. **(05/12/2026)** Agenda da operação com compromissos na mesma grade dos turnos, criação, alteração e cancelamento em diálogo, filtros por caso e profissional e falha isolada por bloco. `web/compromissos-caso.test.tsx` (5 testes) e `netlify/functions/_shared/compromissos-caso.test.ts` (7 testes) passaram. Pela Ficha: não entrou; a criação parte da Agenda com o caso do filtro pré-selecionado.
- [x] 7.3 Portal lendo compromissos do caso. A publicação manual de compromisso deixa de ser oferecida. **(05/12/2026)** A leitura consolidada do acompanhamento junta os compromissos de audiência familiar às publicações antigas; nenhuma tela oferece a publicação manual de compromisso (a rota antiga segue só para leitura e retirada das existentes). `acompanhamento-familia.test.ts` e `portal-familia-acompanhamento.test.tsx` continuam verdes.
- [ ] 7.4 Ativação. O espelho Google fica como tarefa futura opcional, sem bloquear.

**Aceite:** cenários de FR-104.

## 8. J10 · Hoje do Profissional e registro rápido (FR-108) · M + M · onda 2

**Objetivo:** turno a dois toques e registro em menos de um minuto no celular.
**Telas:** Início do Profissional (próximo turno ou compromisso, Abrir turno, passagem pendente). Registro rápido (pessoa, modelo, texto ou voz) e acesso ao formulário completo.
**Servidor:** reaproveita `/turnos/atual`, `/turnos/abrir`, escala e a leitura de J2. Catálogo `ffcm.registro.modelos`. A voz usa `transcricao-audio-relato`.
**Migrations:** catálogo de modelos e projeção de ciência pendente no turno próprio.
**Dependências:** J2 (#214) para escala e turnos. A transcrição exige seu interruptor e as decisões já registradas naquela mudança.

**Pendência da J5:** por decisão da coordenação, a J10 avança com turnos e registro. A seção de próximos compromissos só aparece quando a leitura por vínculo de J5 entregar itens. O contrato deve receber apenas os dados autorizados da agenda do caso.

- [x] 8.1 Hoje do Profissional, com testes de alcance por vínculo. Prova conectada no slot 1 a 390 px e matriz local da Agenda.
- [x] 8.2 Modelos por tipo, administráveis. A Administradora atualizou o catálogo na prova local, o Profissional recebeu o modelo atualizado e a tentativa de edição pelo Profissional recebeu 403.
- [x] 8.3 Registro rápido por texto, gravando o mesmo relato do Diário. O reenvio preservou a chave e a entrada, e a leitura devolveu uma única evolução interna.
- [x] 8.4 Voz como rascunho revisável. A prova conectada usou microfone sintético e provedor local. Confirmou revisão, descarte do original, alternativa por escrito diante de timeout e publicação familiar mediante escolha explícita.
- [x] 8.5 Ativação em 390 px, com teclado e leitor de tela. O Chromium acionou a abertura em dois passos por Enter, validou o formulário completo e testou a retomada. O GNOME Orca anunciou a ação de registro, o diálogo e os campos de pessoa e atividade. Há capturas a 390 e 1440 px.

**Aceite:** cenários de FR-108.

### Fatia posterior · Atribuição de tarefas a uma conta

- [ ] Definir e implementar a atribuição de tarefa a uma conta vinculada, com regra para tarefas existentes, auditoria e alçadas. Proposta a confirmar: CM responsável e Administradora podem atribuir. A partir dessa atribuição, habilitar a leitura "Minhas tarefas" entre casos. O responsável em texto livre não identifica uma conta.

## 9. J12a · Contrato e recebimentos (FR-110) · G · onda 2

**Objetivo:** responder "quanto cada família pagou à Francescato".
**Telas:** no perfil Financeiro, Contratos, Cobranças do mês (mensalidade e avulsos), Recebimentos e Extrato por família. Seleção de caso por nome, sem dado clínico.
**Servidor:** `financeiro.contrato_familia`, `financeiro.cobranca` e `financeiro.recebimento`, com RPCs e domínio `financeiro`. Avulsos lançados pelo Financeiro, com sugestão automática a partir do turno ou sessão extra realizada.
**Migrations:** tabelas, RLS do perfil Financeiro e Administradora, retificação versionada.
**Dependências:** J7 provada.

- [x] 9.1 Testes SQL: Financeiro e Administradora leem e escrevem; Família, CM e Profissional são negados; retificação preserva o histórico.
  - Evidência (05/12/2026): `scripts/local/verificar-banco.sh scripts/testar-financeiro-receita-producao-local.sh` sobre o esquema de produção restaurado + migrations novas → FASE_A_FINANCEIRO_REGISTRA_OK, FASE_B_RETIFICACAO_HISTORICO_OK, FASE_C_NEGATIVAS_OK (profissional marcado, profissional, CM responsável e família, pela RPC com auditoria e por leitura direta) e FASE_D_PRIVILEGIOS_OK.
- [x] 9.2 Telas e extrato.
  - Evidência (05/12/2026): rotas `/api/financeiro/{extrato,contratos,cobrancas,recebimentos,casos/:id/receita,casos/:id/avulsos-sugeridos}` na agregadora (domínio `financeiro`), abas "Cobranças do mês" e "Extrato da família" (carregadas sob demanda). `vitest` de `netlify/functions/_shared/financeiro-receita-nativa.test.ts` (3), `web/financeiro-receita.test.tsx` (3), `web/financeiro.test.tsx` e `web/navegacao-casca.test.tsx` passaram; `scripts/prova-celular/financeiro-receita-capturas.mjs` e `financeiro-perfil-capturas.mjs` passaram a 390 e 1440 px (fontes, sem rolagem horizontal, sem erro de página, nenhuma leitura clínica).
- [x] 9.3 Ativação.
  - Evidência (05/12/2026): `pnpm run verificar:ativacao` no servidor, rc=0 (Vitest: 1220, 856, 372, 210 e 137 testes passaram; prova de celular: 263 passaram, 14 pulados por configuração). Prova SQL com as fases C2 (atestado vencido com assinatura válida, Financeiro e Administradora inativos, sessão revogada, profissional marcado com audiência mas sem perfil) e C3 (avulso de outro mês, vigência que deixaria mensalidade fora, reajuste por contrato novo). Revisão independente feita e rerrevisada: achados importantes corrigidos; limitações: mensalidade cancelada não volta a ser lançada pelo botão (corrigir a cancelada), leituras truncam acima de 2.000 lançamentos por caso.
  - 05/12/2026, pedido da coordenação: uma mensalidade por CASO e competência (índice único `cobranca_mensalidade_unica (paciente_id, competencia)`), mesmo com dois contratos no mês. Prova: fase C3 recusa a segunda mensalidade pelo outro contrato (RPC e escrita direta) e o extrato a dá como lançada.
  - Pendente fora deste gate: teste do solicitante pelo roteiro do PR e CI.

**Aceite:** cenário "Extrato da família" e negativas de FR-110.

## 10. J6 · Remarcação pedida pela família (FR-105) · M · onda 3

**Objetivo:** a família pede remarcação com 24 h ou mais, e o CM confirma ou recusa.
**Telas:** na Agenda da família, "Pedir remarcação". Na fila do CM, pedidos abertos.
**Servidor:** `cadastro.pedido_remarcacao`, regra de 24 h no banco, aceite com nova versão do compromisso e avisos J8.
**Dependências:** J5, J8.

- [x] 10.1 Testes SQL: 48 h aceito; 20 h recusado; família de outro caso negada; aceite versiona. **(05/12/2026)** Mesmo arquivo da 7.1: 48 h aberto, 20 h recusado no banco, família de outro caso e profissional negados na decisão, aceite com versão nova e anterior preservada, recusa com motivo, aviso só para quem pediu e pedido duplicado recusado.
- [ ] 10.2 Telas e ativação.
- [x] 10.3 **Decisão do dono (07/12/2026): pedido sem resposta expira.** Estado `sem_resposta` quando o compromisso começa com o pedido aberto (varredura pg_cron a cada 15 min, migrations `20261215450000` e `20261215450100`); aviso `remarcacao_expirada` só a quem pediu, no sino e no aparelho (#301); seção "Expiraram sem resposta (últimos 7 dias)" na fila de quem gere o caso. Evidência: `scripts/testar-remarcacao-sem-resposta-local.sh` e prova conectada `compromissos-caso-conectado.sh` (seção 5), detalhes em `estado.md`.

**Aceite:** cenários de FR-105.

## 11. J11 · Relatório mensal à família (FR-109) · M/G · onda 3

**Objetivo:** rascunho mensal escrito por IA a partir dos registros publicáveis do mês, que o CM revisa e publica.
**Telas:** na Ficha, lista de relatórios com editor e marcação "revisado". No Portal, só os publicados.
**Servidor:**
- no início de cada mês, Seu dia e Meus casos do CM mostram "Relatório de <mês> pronto para gerar" por caso e um clique gera. Sem pg_cron: o banco não decifra o pacote nem pode chamar o provedor sem guardar a chave fora do Vault (design §9);
- chamada ao modelo Claude via OpenRouter, uma por caso, sem histórico entre chamadas;
- `cadastro.relatorio_mensal_familia` e `cadastro.relatorio_mensal_familia_versao` (rascunho, revisão e publicação versionados, append-only);
- RPC única `api.relatorio_mensal_familia` (listar, lembretes, pacote, gerar, revisar, publicar, família) na rota exclusiva da agregadora `api` (E12);
- pacote com os objetivos do plano já publicados à família, evoluções do Diário com audiência familiar, turnos compartilhados e recados e compromissos do Portal;
- interruptores `ffcm.relatorio_mensal.ativo` e `ffcm.relatorio_mensal.ia_ativa` (ambos desligados por padrão) e modelo em `ffcm.relatorio_mensal.modelo`, com compilação determinística como alternativa;
- aviso J8 `relatorio_mensal` na publicação.

**Cuidados obrigatórios:** só conteúdo publicável à família no prompt; nada clínico restrito; sem dados de outros casos; revisão do CM obrigatória antes de publicar; pacote e texto fora de logs.
**Dependências:** J8, J9 e a configuração do OpenRouter já usada pela transcrição.

- [x] 11.1 Testes SQL (`scripts/testar-relatorio-mensal-local.sh`, PostgreSQL 17 descartável, 05/12/2026):
  - o pacote do prompt não contém registro de audiência equipe nem de Anamnese, Saúde, Crise ou ficha interna;
  - o pacote contém só o caso pedido;
  - publicar sem revisão é recusado;
  - só o CM responsável vigente ou substituto revisa e publica;
  - a família lê só o publicado.
- [x] 11.2 Geração com IA atrás do interruptor, com teste de que nenhum conteúdo vai para log e alternativa determinística em falha (`relatorio-mensal-redacao.test.ts`).
- [ ] 11.3 Telas e ativação. Conferir a política de retenção e treino do provedor antes de dados reais.

## 12. J12b · Notas fiscais (FR-110) · M · onda 3

**Objetivo:** registrar a NF emitida à família e a NF ou recibo do profissional, com anexo.
**Servidor:** `financeiro.nota_fiscal`, com anexo no padrão do comprovante de despesa e ligação a cobrança ou linha de repasse.
**Dependências:** J12a.

- [x] 12.1 Testes SQL e de anexo: sem arquivo é recusado; negativas por perfil.
- [x] 12.2 Telas e ativação.

## 13. J12c · Repasse legível e por sessão (FR-110) · M · onda 3

**Objetivo:** apuração por profissional com nome, total do mês e exportação, incluindo sessão realizada.
**Servidor:** o valor por sessão usa a mesma tabela do valor por turno, com a unidade na linha. A apuração une turno encerrado e compromisso realizado (J5 + FR-024).
**Dependências:** J5, J7.

- [ ] 13.1 Testes SQL de apuração mista e negativas por perfil.
- [ ] 13.2 Telas (seletor por nome, sem UUID) e ativação.

## 14. J14 · Busca global (FR-112) · G · onda 3

**Objetivo:** encontrar caso, pessoa, documento e compromisso a partir do topo.
**Servidor:** `POST /api/busca` como leitura, com uma RPC de candidatos autorizados e filtro na Edge. Medição antes de qualquer índice novo.
**Dependências:** J1 para o lugar da busca no topo. J5 para habilitar o grupo Compromissos pelo contrato de extensão.

- [x] 14.1 Testes por perfil: sem vínculo não encontra; família só encontra o publicado; a contagem não vaza. A prova SQL da fonte `operacao.compromissos_busca(integer)` na J5 (#233) cobre vínculo, audiência da família e conteúdo reduzido para colegas.
- [x] 14.2 Interface com teclado e resultados agrupados. Medição de latência registrada.

## 15. J13 · Tour de primeiro acesso (FR-111) · P/M · onda 4

**Objetivo vigente:** 5 a 8 passos por perfil com destaque, levando à primeira ação.
**Servidor:** `identidade.preferencia_usuario` com a marca de tour concluído por perfil. Rota `GET/POST /api/tour` no domínio `tour` da agregadora (E12), RPC `api.tour_primeiro_acesso` `security definer`. O servidor escolhe o tour (Administradora, Case Manager, Profissional, Financeiro, Família); o cliente nunca o informa. Interruptor `ffcm.tour.ativo`, desligado por padrão.
**Dependências:** primeiras ações existentes (J3, J4, J10, J8).

- [x] 15.1 Rascunhar os passos do tour por perfil e submeter ao solicitante. Implementar só após a revisão. **(06/12/2026)** O pedido da coordenação do item Orca 27 autorizou implementar direto; os passos estão em `web/tour-passos.ts` e entram no PR para o solicitante aprovar com as capturas. Cada passo nomeia só o que existe na `main`.
- [x] 15.2 Implementação acessível, pular e reabrir. Ativação.
  - Migration `20261211100000_tour_primeiro_acesso.sql` (faixa reservada, renumerar acima da `main` no merge) e prova SQL `supabase/tests/tour_primeiro_acesso_local.sql`, positiva e negativa de audiência (ver `estado.md`).
  - Versão original: `Dialogo` (Radix) com foco, Esc e leitor de tela; `web/tour-primeiro-acesso.tsx`, `web/tour-montagem.tsx`; "Rever o tour" em "Como funciona". Sem biblioteca de tour.
- [x] 15.4 Item 34: roteiro contextual por perfil, destaques, acessibilidade e retomada.
- [x] 15.5 Item 34: prova por perfil a 390/1440 px e revisão independente. Evidências e limitações em `estado.md`.
- [ ] 15.3 Ligar `ffcm.tour.ativo` em produção depois da aprovação do solicitante. Operação remota: fora desta mudança, exige autorização.

---

# Benchmark de case management (05/12/2026) · FR-114 a FR-123

Origem: benchmark internacional do item Orca 27 ([relatório](../../../docs/processo/benchmark-case-management-05-12-2026.md)). O solicitante delegou em 05/12/2026: "avalie e, quando fizer sentido, inclua no sistema", sem reabrir as decisões de 04/12. Defaults e limites estão no `design.md`, seção "Benchmark de case management".

**Marca de domingo (07/12/2026, primeiro acesso da Edilaine):**
- **ANTES** é candidato a entrar até sábado, se ficar realmente bom.
- **DEPOIS** fica para as ondas.

Orientação do solicitante: qualidade acima do prazo. Nada entra no domingo sem prova SQL positiva e negativa, revisão independente e capturas. Se não ficar bom até sábado, entra depois.

## 16. B1 · Carga da carteira por Case Manager na Central (FR-114) · P · onda 1 (extensão de J3) · **ANTES**

**Objetivo:** a Edilaine vê, na Central, quantos casos cada CM carrega e quantos deles pedem atenção.
**Telas:** no bloco "Operação" da Central (J3), tabela "Equipe", com uma linha por CM (nome exibível, casos, em atenção, pendências vencidas) e uma linha "sem responsável". Tocar na linha abre a carteira filtrada pelo responsável. No celular, a tabela vira lista.
**Servidor:** a chave `carteira` em `operacao.indicadores_operacao` agrupa por `cadastro.acompanhamento_caso.responsavel_usuario_id` vigente e reaproveita `operacao.motivos_atencao` (uma chamada para o conjunto, sem N+1). O gate continua só para a Administradora.
**Migrations:** `create or replace` da função de indicadores, com teste SQL. Não há tabela nova.
**Dependências:** J3 (PR #220). O dono do J3 absorve esta tarefa, para não haver dois donos da função.

- [x] 16.1 Testes SQL: (05/12/2026, PR #220: `testar-central-atencao-local.sh` 1/1 ok; dois CMs, sem responsável, encerrado com responsável fora, CM/Profissional/Família recusados e auditados, sem id de paciente na resposta; Financeiro como perfil próprio depende de J7 #219)
  - contagens positivas com dois CMs, caso sem responsável e caso encerrado fora;
  - CM, Profissional, Financeiro e Família são recusados;
  - a recusa é auditada;
  - a resposta não tem nome de paciente.
- [x] 16.2 Contrato em `packages/contracts/src/central-operacao.ts` e teste de rota (401, 403 e 200).
- [x] 16.3 Interface com estados de carregamento, vazio e erro (falha não apaga "Pedem atenção"), em 390 px e 1440 px, com teclado.
- [x] 16.4 Ativação: "Como testar" com a Administradora e um CM negado, mais capturas.

**Aceite:** cenários de FR-114. Nenhum valor financeiro. O nome do CM vem da fonte já autorizada da equipe.

## 17. B2 · Retorno à família na Central (FR-115) · P · onda 1 (extensão de J3) · **ANTES**

**Objetivo:** a Edilaine sabe quantas famílias esperam resposta e quanto tempo a equipe leva para responder.
**Telas:** dois números no bloco "Operação": "Aguardando retorno: N (mais antigo em dd/mm)" e "Retorno mediano em 30 dias: X dias". Sem relato no período, o texto diz isso.
**Servidor:** a chave `familia` em `operacao.indicadores_operacao`, com a mesma definição de "família sem retorno" da J3 (relato familiar vigente com retorno solicitado, respondido por evolução da equipe com audiência familiar). A mediana usa `percentile_cont` sobre as durações em dias.
**Migrations:** a mesma `create or replace` de 16, entregue no mesmo PR.
**Dependências:** J3.

- [x] 17.1 Testes SQL: (mesma suíte: mediana de 1, 2 e 5 dias = 2; período sem relato devolve nulo; relato respondido só à equipe segue aguardando; perfis não administradores recusados)
  - mediana com 1, 2 e 5 dias resulta em 2;
  - período sem relato devolve nulo e não zero;
  - relato respondido só para a equipe não conta como retorno;
  - perfis não administradores são recusados.
- [x] 17.2 Contrato e interface, com o texto do período vazio. Teste de que a resposta não tem texto nem id de registro.
- [x] 17.3 Ativação junto com 16.4.

**Aceite:** cenários de FR-115.

## 18. B3 · Registro de contato de coordenação (FR-116) · M · onda 2 (com J10) · DEPOIS

**Objetivo:** o CM registra uma ligação ou visita em menos de um minuto, e o próximo passo vira tarefa.
**Telas:** no registro rápido (J10), o modelo "Contato de coordenação" com:
- data e hora preenchidas e ajustáveis, com três campos obrigatórios para preencher: com quem, meio e resumo;
- campos recolhidos: duração e próximo passo.

Na Ficha, a ação "Registrar contato" e a linha do tempo com o filtro "Contatos".
**Servidor:** o modelo no catálogo `ffcm.registro.modelos` de J10, gravando no registro versionado do Diário (tipo de evolução da equipe, audiência equipe por padrão) com metadados estruturados. "Com quem" aponta para a rede de cuidado quando existir. A RPC cria a tarefa (FR-017) ligada ao contato na mesma transação.
**Migrations:** campos estruturados do contato no envelope do registro, RPC transacional e grants.
**Dependências:** J10 (catálogo de modelos).

- [x] 18.1 Testes SQL:
  - com vínculo grava;
  - sem vínculo e revogado são recusados;
  - a tarefa nasce ligada ao contato;
  - o contato com audiência equipe não aparece na leitura familiar nem no pacote de FR-109;
  - o contato conta como registro em `motivos_atencao`.
- [x] 18.2 Modelo, ação na Ficha e filtro na linha do tempo, em 390 px.
- [x] 18.3 Ativação.

**Aceite:** cenários de FR-116. O formulário tem no máximo 4 campos obrigatórios.

## 19. B4 · Objetivos mensuráveis com escala de progresso (FR-117) · M · onda 2 (depois de J9) · DEPOIS

**Objetivo:** cada objetivo pode mostrar de onde partiu, aonde quer chegar e como avançou a cada revisão.
**Telas:** no objetivo do Plano, os campos opcionais "Linha de base", "Resultado esperado", "Prazo" e "Como observar". *(Substituído em 07/12/2026 pela 19.4: "Linha de base" foi juntada à "Situação inicial".)* Na revisão (J9), um seletor de −2 a +2 com legenda por extenso e observação. No objetivo, o histórico em lista com mini-gráfico acessível (tabela equivalente). No Portal, o nível publicado com texto simples ("acima do esperado").
**Servidor:** extensão do envelope cifrado do objetivo e da revisão de `plano-cuidado-objetivos`, com versão. A leitura familiar respeita a audiência publicada.
**Migrations:** colunas ou chaves no envelope, validação de −2 a +2 no banco e testes.
**Dependências:** J9, para registrar o nível na revisão.

- [x] 19.1 Testes SQL:
  - o nível fora da faixa é recusado;
  - o objetivo sem medida é salvo;
  - quem não tem acesso ao plano é recusado;
  - a família lê só o publicado;
  - o histórico preserva as versões.
  Evidência (05/12/2026): `scripts/local/com-trava.sh banco scripts/local/pg.sh scripts/testar-progresso-objetivos-local.sh` passou no PostgreSQL 17 local (migration `20261211150000`, branch `claude/b4-objetivos-gas`).
- [x] 19.2 Telas no Plano, na revisão e no Portal (com o tom por perfil, J16). Evidência: prova conectada `scripts/prova-celular/progresso-objetivos-conectada.sh` passou a 390 e 1440 px (CM, família e Administradora pela API), com capturas em `francescapp-jornadas-2026-12/evidencias/b4/`.
- [x] 19.3 Ativação. `pnpm run verificar:pr` gravou o selo em `e5cef59a`: Vitest 2.187 aprovados (29 pulados), Playwright 265 aprovados (14 pulados), Deno, suíte SQL B4 e migration `20261211150000` sobre a referência de produção. `scripts/pr-pronto.sh 243` tirou o PR do draft. Publicação, migration remota e variáveis `NETLIFY_ASSINATURA_ROTA_*` dependem de autorização.

**Aceite:** cenários de FR-117. O plano existente continua válido sem os campos novos.

**Decisão do dono (07/12/2026): situação inicial única.** "Linha de base" (opcional) e "Situação inicial" (obrigatória) viram um campo só, "Situação inicial". O envelope do objetivo é cifrado pela aplicação (AAD com registro e versão): o banco não lê o texto, então a junção é feita na leitura (`objetivoGravadoSchema`), `situação inicial + " · Linha de base: " + linha de base`, sem reescrever nem criar versões; a escrita nova não aceita mais `linhaBase`. Os modelos de plano (texto em claro) ganham uma versão nova com "Situação inicial sugerida" (migration `20261215400000`), anteriores intactas.

- [x] 19.4 Contrato, formulário, painel de progresso (equipe e família), PDF e modelos sem "Linha de base"; migration `20261215400000`; prova SQL `scripts/testar-modelos-plano-situacao-inicial-local.sh` (migração de dados e leitura por perfil) e prova conectada B4 com versão legada cifrada. Evidência em `estado.md` (seção "Situação inicial única").

**Decisões de execução (05/12/2026):** a medida tem três campos opcionais (linha de base, resultado esperado e prazo; a linha de base foi juntada à situação inicial em 07/12/2026, ver 19.4); "Como observar o progresso", já obrigatório, é o indicador observável, sem campo duplicado. O nível só é gravado na confirmação da revisão (J9), pelo CM vigente, na mesma transação da revisão. A família recebe nível e data dos objetivos cuja versão vigente é pública e cujo nível foi registrado enquanto público, sem observação nem autor. Nada é concluído automaticamente e não há IA no fluxo.

## 20. B5 · Complexidade operacional do caso (FR-118) · P · onda 2 · DEPOIS

**Objetivo:** distribuir a carteira pela intensidade dos casos, e não só pela quantidade.
**Telas:** na Ficha, em "Gestão do caso" (J4), o seletor "Complexidade" (baixa, moderada ou intensiva) com justificativa. Na Central, a coluna "carga ponderada" de 16. Em Configuração, os pesos.
**Servidor:** `cadastro.complexidade_caso` versionada; gate de CM responsável ou substituto vigente, ou Administradora; chaves `ffcm.complexidade.pesos` no catálogo.
**Migrations:** tabela, RLS, RPC, chave de configuração e extensão do indicador de 16.
**Dependências:** J4 (gate do responsável) e 16.

- [x] 20.1 Testes SQL:
  - o CM responsável e a Administradora gravam;
  - o CM de outro caso e o Profissional são recusados;
  - a família não lê;
  - a mudança de peso altera a carga ponderada.
- [x] 20.2 Telas e ativação.

**Aceite:** cenários de FR-118.

## 21. B6 · Modelos de plano por programa (FR-119) · M · onda 3 · DEPOIS

**Objetivo:** abrir o plano de um caso novo a partir de um modelo, em minutos.
**Telas:** em Administração, "Modelos de plano" (listar, criar, editar e arquivar). No Plano do caso, "Aplicar modelo", que abre um rascunho editável.
**Servidor:** `cadastro.modelo_plano` versionado (objetivos e tarefas sugeridos, sem dado de paciente). A RPC de aplicação devolve o rascunho, e a gravação segue a RPC normal do plano.
**Migrations:** tabela, RLS (escrita só da Administradora, leitura da equipe admitida) e RPCs.
**Dependências:** FR-117, se o modelo trouxer indicador e resultado esperado. A tarefa funciona sem FR-117, só com objetivos.

- [x] 21.1 Testes SQL: a escrita por não administrador é recusada; aplicar não sobrescreve objetivo existente; o rascunho não grava até confirmar.
- [x] 21.2 Telas e três modelos de exemplo fictícios para a equipe validar. O conteúdo real vem da Edilaine.
- [x] 21.3 Ativação.
- [x] 21.4 Integrar as sugestões de medida ao contrato FR-117, provar o rascunho no navegador
  a 390 e 1440 px por audiência e registrar a revisão independente e o HEAD ativado.

**Aceite:** cenários de FR-119.

## 22. B7 · Transição de cuidado com seguimento (FR-120) · M · onda 3 · DEPOIS

**Objetivo:** internação, alta, mudança de casa, troca de cuidador ou troca de CM viram um registro com checklist e seguimentos automáticos.
**Telas:** na Ficha, "Registrar transição": tipo, data e checklist de quatro itens (feito, não se aplica ou pendente). Na linha do tempo, o marco da transição.
**Servidor:** `cadastro.transicao_caso` versionada. A RPC cria as tarefas de seguimento em 3 e 30 dias para o CM responsável, que alimentam as pendências existentes. Uma troca de CM feita pela substituição existente gera a transição sem duplicar a passagem.
**Migrations:** tabela, RLS, RPC transacional e testes.
**Dependências:** tarefas (FR-017) e J4 para o responsável.

- [ ] 22.1 Testes SQL:
  - as tarefas nascem com prazo certo;
  - o vencimento aparece como "pendência vencida" em `motivos_atencao`;
  - sem vínculo é recusado;
  - a família não lê a transição de audiência equipe.
- [ ] 22.2 Telas e ativação.

**Aceite:** cenários de FR-120. Nenhum texto sugere conduta clínica.

## 23. B8 · Consentimentos e termos por caso (FR-121) · M · onda 3 · DEPOIS · **depende de validação jurídica antes de dados reais**

**Objetivo:** saber, por caso, quais termos estão vigentes, quem consentiu e o que foi revogado.
**Telas:** na Ficha, em "Gestão do caso", "Termos e consentimentos" (lista, registrar com anexo, revogar). Em Administração, o catálogo de tipos de termo, com a marca "obrigatório". Na Central, o indicador "casos sem termo obrigatório". No Portal, os termos em que a família é a parte que consentiu.
**Servidor:** `cadastro.termo_caso` versionado, com anexo no padrão de documentos existente e revogação com efeito futuro. O catálogo fica em `identidade.configuracao_sistema` ou em tabela própria. A ligação com `solicitacao_titular` (direitos do titular) é só de consulta.
**Migrations:** tabela, catálogo, RLS, RPCs e extensão do indicador da Central.
**Dependências:** J4. Antes de dados reais: lista de tipos, obrigatórios e efeitos validada juridicamente.

- [ ] 23.1 Testes SQL:
  - o CM responsável registra e revoga;
  - o profissional sem vínculo, o Financeiro e a família de outro caso são recusados;
  - a família do caso lê só o seu termo;
  - a revogação preserva o histórico;
  - registrar sem anexo é recusado quando o tipo exige anexo.
- [ ] 23.2 Telas, indicador e ativação.
- [ ] 23.3 Registrar a validação jurídica do catálogo antes de dados reais. Até lá, só tipos fictícios.

**Aceite:** cenários de FR-121.

## 24. B9 · Instrumentos padronizados (FR-122, realiza FR-045) · G · onda 4 · fatia nova · DEPOIS

**Objetivo:** a equipe aplica instrumentos escolhidos por ela (por exemplo, a sobrecarga do cuidador) e acompanha a evolução.
**Telas:** em Administração, o catálogo de instrumentos (itens, pontuação, faixas, licença e quem aplica). Na Ficha, "Aplicar instrumento" e o histórico com gráfico por instrumento e versão.
**Servidor:** `cadastro.instrumento` e `cadastro.aplicacao_instrumento` versionados. A pontuação é calculada no servidor. O gate fica por profissão quando o instrumento é privativo. A ativação exige licença registrada.
**Migrations:** tabelas, RLS, RPCs e testes.
**Dependências:** a escolha dos instrumentos pela equipe e a verificação de licença de cada um.

- [ ] 24.1 Levantar com a Edilaine os instrumentos usados hoje e a situação de licença. Até lá, só um instrumento fictício.
- [ ] 24.2 Testes SQL:
  - a pontuação confere;
  - versões diferentes não se misturam;
  - o privativo é recusado a outra profissão;
  - instrumento sem licença não ativa;
  - a família não aplica.
- [ ] 24.3 Telas e ativação.

**Aceite:** cenários de FR-122.

## 25. B10 · Painel de resultados (FR-123) · M · onda 4 · DEPOIS

**Objetivo:** responder "estamos ajudando?" por caso e por carteira, sem financeiro.
**Telas:** "Resultados" para a Administradora (operação) e para o CM (seus casos). Na Ficha, o resumo do caso.
**Servidor:** a rota `GET /api/operacao/resultados`, com gate por perfil e por responsável, agregando FR-016, FR-107, FR-115, FR-117 e FR-120.
**Dependências:** 17, 19 e 22. Medir a consulta antes de qualquer índice.

- [ ] 25.1 Testes SQL:
  - o CM vê só a própria carteira;
  - outra carteira pela API é recusada;
  - o Profissional e a Família são recusados;
  - amostra menor que 5 é marcada.
- [ ] 25.2 Telas e ativação.

**Aceite:** cenários de FR-123.

## 26. Ecomapa da rede de cuidado (FR-124, item Orca 27) · M · pedido do solicitante de 05/12/2026

Pedido do dono: mapa visual da rede, com a pessoa no centro e família, profissionais e serviços em volta. A rede já existia em lista na Ficha (R5). Decisões da coordenação de 05/12/2026 em `design.md` (seção "Ecomapa").

**Dados:** três campos opcionais dentro do JSON cifrado da versão (`natureza`, `servico`, `publicar_familia`), sem migration de dados. Serviço dispensa vínculo. Registro antigo sem os campos aparece só com o tipo e não é publicado.

**Servidor:** migration `20261213800000_rede_cuidado_familia.sql` (renumerada em 05/12 acima da `main` e dos PRs abertos; conferir de novo no merge) com `api.rede_cuidado_familia` security definer: devolve o envelope da versão vigente só a familiar ativo com acesso vigente, Portal e Rede ligados, auditando tudo. A rota `/api/familiar/pacientes/:paciente_id/rede` (domínio exclusivo `rede-familia` da agregadora `api`, E12) decifra no servidor e entrega só nome, grupo e tipo de serviço das pessoas publicadas.

- [x] 26.1 Testes SQL (`scripts/testar-rede-familia-local.sh`): Portal ou Rede desligados → 404; rede vazia; familiar legado e gerenciado recebem a versão vigente do próprio caso; outro caso, sessão trocada, sessão nula, Administradora e Profissional com vínculo recusados; revogação imediata; policy de defesa do dono do Portal; grants estreitos; auditoria permitida e negada.
- [x] 26.2 Contrato e rota: validação aceita registro antigo; projeção da família sem natureza, contato, observação ou não publicado (Vitest do contrato e da rota com cofre simulado).
- [x] 26.3 Interface: ecomapa em SVG com lista agrupada acessível e detalhe (Ficha, com natureza e edição dos campos novos; Portal, só o publicado), mapa simplificado no celular, entrada sutil só sem movimento reduzido.
- [ ] 26.4 Ativação: capturas por perfil a 390 e 1440 px, revisão independente, `scripts/pr-pronto.sh` e CI verde. Produção exigirá a variável `NETLIFY_ASSINATURA_ROTA_39AF064790FC3B4B0C0AD7AA` e a migration remota, com autorização.

**Aceite:** cenários de FR-124.

## Fora do recorte do benchmark (registrado para não voltar como surpresa)

- Relatório para convênio ou terceiro pagador: hoje quem paga é a família, e ela não vê o financeiro (decisão 12).
- Cobrança por hora em frações de minutos: o modelo decidido é mensalidade mais avulsos (decisão 9). A duração opcional do contato (B3) serve só como dado operacional.
- Escore preditivo de risco e IA que executa ações sozinha.
- Ecomapa visual da rede de cuidado: reaberto pelo solicitante em 05/12/2026 como tarefa 26 (FR-124).
- Encaminhamento em rede entre organizações.
