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
  - Evidência (05/12/2026, PR #220): `20261205600000_central_atencao.sql` e `supabase/tests/central_atencao_local.sql`; `scripts/local/verificar-banco.sh scripts/testar-central-atencao-local.sh` → 1/1 ok, base de produção aplicada. Mutações nas asserções falham como esperado.
- [x] 1.2 Rotas na agregadora com contratos em `packages/contracts`. Testes de rota para 401, 403 e 200.
  - Evidência: domínio `operacao` (E12, lista `dominiosExclusivosDaApi` em `encaminhamento-api.ts`), `central-operacao.test.ts`, `encaminhamento-api.test.ts`, `encaminhamento-simulador.test.ts` e `agregadora.test.ts` verdes.
- [x] 1.3 Central em React com estados independentes por bloco, celular primeiro, Cormorant e DM Sans.
  - Evidência: `web/central-administradora.tsx`; testes de componente e de casca verdes; prova conectada `scripts/prova-celular/central-atencao-conectada.sh` → `CENTRAL_CONECTADA_OK` com capturas 390/1440 por perfil.
- [x] 1.4 Ajuste de X em Configuração (padrão de 7 dias), com versão e auditoria.
  - Evidência: chave no catálogo (faixa 1–90, recusa no banco); na prova conectada a Administradora grava 10 pela tela (versão incrementada no banco) e "Sem registro recente" sai de Gabriel (9 dias).
- [ ] 1.5 Ativação: roteiro "Como testar" com Administradora, Profissional negado e X alterado.

**Aceite:** os cenários de FR-100 e FR-101. Nenhum valor financeiro na Central. A falha de um bloco não apaga o outro.

## 2. J9 · Revisão do plano com cadência e lembrete (FR-107) · M · onda 1

**Objetivo:** cada caso tem cadência de revisão (padrão mensal), e a revisão vencida avisa o CM e alimenta a atenção.
**Telas:** no Plano do caso, "Próxima revisão em…", ajuste da cadência (CM responsável e Administradora) e ação "Registrar revisão".
**Servidor:** `cadastro.cadencia_revisao_plano` versionada, RPC de registro de revisão, motivo `plano_vencido` em `motivos_atencao` e aviso FR-072 ao CM.
**Migrations:** tabela, RLS, RPC e extensão da função de atenção.
**Dependências:** J3, só para o motivo, que pode ser acrescentado depois.

- [ ] 2.1 Migration e testes SQL: padrão de 30 dias; ajuste por CM responsável aceito e por CM de outro caso negado; revisão recalcula.
- [ ] 2.2 Aviso ao CM no vencimento, sem duplicar enquanto não houver revisão.
- [ ] 2.3 Tela no Plano e ativação.

**Aceite:** cenários de FR-107. A decisão "sem periodicidade obrigatória", de `plano-cuidado-objetivos`, aparece como substituída no estado daquela mudança.

## 3. J8 · Avisos à família dentro do app (FR-106) · M · onda 1

**Objetivo:** a família é avisada, só no app, de resposta ao relato, compromisso novo ou alterado, documento publicado e plano revisado.
**Telas:** sino no Portal da família, com lista, não lido e link ao item. Celular primeiro.
**Servidor:** extensão de FR-072 com audiência `familia` e os quatro tipos derivados das fontes publicadas. Rota familiar de avisos com o gate de acesso vigente.
**Migrations:** tipos, leitura familiar e marcação de leitura.
**Dependências:** `pwa-e-avisos-no-app`. Os tipos `compromisso` e `plano_revisado` ficam ativos quando J5 e J9 existirem.

- [ ] 3.1 Migration e testes SQL: familiar com acesso vê; outro caso é negado; revogação retira; abrir não registra ciência.
- [ ] 3.2 Tipos `retorno_relato` e `documento_publicado` primeiro, porque as fontes já existem.
- [ ] 3.3 Sino no Portal e ativação.

**Aceite:** cenários de FR-106. Prova de que nenhuma chamada externa de envio existe.

## 4. J15 · App instalável · P · onda 1

**Objetivo:** concluir `pwa-e-avisos-no-app` (FR-071): ícone na tela inicial, tela cheia e casca offline.

- [ ] 4.1 Executar as tarefas 4.1 a 4.5 de `pwa-e-avisos-no-app` (iPhone, Android, ativação, revisão). Evidência registrada lá, não aqui.

## 5. J16 · Tom por perfil (FR-113) · P/M · onda 1 (guia) + contínuo

**Objetivo:** linguagem acolhedora na família e objetiva na equipe.
**Telas:** todas, por audiência. A saudação usa o nome exibível quando a fonte for autorizada.

- [ ] 5.1 Escrever `docs/projeto/tom-por-perfil.md`, com exemplos de vazio, erro, sucesso e confirmação por audiência.
- [ ] 5.2 Revisar os textos do Portal da família (portal, Diário, Agenda, Documentos), preservando os textos obrigatórios.
- [ ] 5.3 Cada fatia seguinte aplica o guia às suas telas. Revisão de texto no checklist do PR.

**Aceite:** cenário de FR-113. Os testes de textos obrigatórios continuam verdes.

## 6. J4 · Meus casos do CM e gestão do caso (FR-102, FR-103) · M · onda 2

**Objetivo:** o CM vê primeiro os seus casos por atenção e gere o acesso da família, a equipe e a exportação deles.
**Telas:** "Meus casos" (responsável × atuo), com ação embutida para acordar periodicidade. Na Ficha, grupo "Gestão do caso" (Acesso da família, Equipe do caso, Exportação) para o CM responsável.
**Servidor:** filtro de responsável na lista com `motivos_atencao`, e gate "responsável vigente ou substituto" nas RPCs de acesso familiar, vínculos profissionais e exportação.
**Migrations:** policies restritivas e gates, com rollback em `supabase/drafts`.
**Dependências:** J3. Interação com `substituicao-temporaria-case-manager`.

- [ ] 6.1 Testes SQL: CM responsável concede e revoga; CM de outro caso é negado; substituto vigente é aceito; responsabilidade transferida perde a alçada; Profissional é negado.
- [ ] 6.2 "Meus casos" ordenado.
- [ ] 6.3 Gestão do caso na Ficha.
- [ ] 6.4 Ativação.

**Aceite:** cenários de FR-102 e FR-103.

## 7. J5 · Compromissos do caso (FR-104) · G · onda 2

**Objetivo:** a agenda nasce no sistema. O CM e os profissionais do caso criam e alteram. Os colegas veem horário e tipo. A família vê o publicado sem digitação manual.
**Telas:** criar e alterar compromisso pela Agenda (J2) e pela Ficha. Agenda da família alimentada automaticamente.
**Servidor:** `cadastro.compromisso_caso` versionado, CRUD no domínio `agenda`, projeção restrita (horário e tipo) para colegas, projeção familiar e inclusão na leitura consolidada de J2.
**Migrations:** tabela, catálogo de tipos, RLS, RPCs e projeções.
**Dependências:** J2 mergeada. A tarefa 0.1 está decidida (absorção da agenda local).

- [ ] 7.0 Ajustar o delta de `agenda-local-e-lembretes` (FR-089) para o compromisso do caso e migrar seus lembretes para avisos no app, sem tabela paralela.
- [ ] 7.1 Testes SQL: criar com vínculo; sem vínculo é negado; colega recebe só horário e tipo; audiência `equipe` não chega à família; correção preserva a versão.
- [ ] 7.2 Escrita e leitura nas telas.
- [ ] 7.3 Portal lendo compromissos do caso. A publicação manual de compromisso deixa de ser oferecida.
- [ ] 7.4 Ativação. O espelho Google fica como tarefa futura opcional, sem bloquear.

**Aceite:** cenários de FR-104.

## 8. J10 · Hoje do Profissional e registro rápido (FR-108) · M + M · onda 2

**Objetivo:** turno a dois toques e registro em menos de um minuto no celular.
**Telas:** Início do Profissional (próximo turno ou compromisso, Abrir turno, passagem pendente, minhas tarefas). Registro rápido (pessoa, modelo, texto ou voz) e acesso ao formulário completo.
**Servidor:** reaproveita `/turnos/atual`, `/turnos/abrir`, escala e a leitura de J2. RPC "minhas tarefas" entre casos. Catálogo `ffcm.registro.modelos`. A voz usa `transcricao-audio-relato`.
**Migrations:** RPC de tarefas e catálogo de modelos.
**Dependências:** J2. A transcrição exige seu interruptor e as decisões já registradas naquela mudança.

- [ ] 8.1 Hoje do Profissional, com testes de alcance por vínculo.
- [ ] 8.2 Modelos por tipo, administráveis.
- [ ] 8.3 Registro rápido por texto, gravando o mesmo relato do Diário.
- [ ] 8.4 Voz como rascunho revisável.
- [ ] 8.5 Ativação em 390 px, com teclado e leitor de tela.

**Aceite:** cenários de FR-108.

## 9. J12a · Contrato e recebimentos (FR-110) · G · onda 2

**Objetivo:** responder "quanto cada família pagou à Francescato".
**Telas:** no perfil Financeiro, Contratos, Cobranças do mês (mensalidade e avulsos), Recebimentos e Extrato por família. Seleção de caso por nome, sem dado clínico.
**Servidor:** `financeiro.contrato_familia`, `financeiro.cobranca` e `financeiro.recebimento`, com RPCs e domínio `financeiro`. Avulsos lançados pelo Financeiro, com sugestão automática a partir do turno ou sessão extra realizada.
**Migrations:** tabelas, RLS do perfil Financeiro e Administradora, retificação versionada.
**Dependências:** J7 provada.

- [ ] 9.1 Testes SQL: Financeiro e Administradora leem e escrevem; Família, CM e Profissional são negados; retificação preserva o histórico.
- [ ] 9.2 Telas e extrato.
- [ ] 9.3 Ativação.

**Aceite:** cenário "Extrato da família" e negativas de FR-110.

## 10. J6 · Remarcação pedida pela família (FR-105) · M · onda 3

**Objetivo:** a família pede remarcação com 24 h ou mais, e o CM confirma ou recusa.
**Telas:** na Agenda da família, "Pedir remarcação". Na fila do CM, pedidos abertos.
**Servidor:** `cadastro.pedido_remarcacao`, regra de 24 h no banco, aceite com nova versão do compromisso e avisos J8.
**Dependências:** J5, J8.

- [ ] 10.1 Testes SQL: 48 h aceito; 20 h recusado; família de outro caso negada; aceite versiona.
- [ ] 10.2 Telas e ativação.

**Aceite:** cenários de FR-105.

## 11. J11 · Relatório mensal à família (FR-109) · M/G · onda 3

**Objetivo:** rascunho mensal escrito por IA a partir dos registros publicáveis do mês, que o CM revisa e publica.
**Telas:** na Ficha, lista de relatórios com editor e marcação "revisado". No Portal, só os publicados.
**Servidor:**
- job mensal (pg_cron) que monta o pacote publicável por caso;
- chamada ao OpenRouter, uma por caso;
- `cadastro.relatorio_mensal_familia` (rascunho, revisão e publicação versionados);
- RPCs de edição, revisão e publicação;
- interruptor `ffcm.relatorio_mensal.ia_ativa`, com compilação determinística como alternativa;
- aviso J8 na publicação.

**Cuidados obrigatórios:** só conteúdo publicável à família no prompt; nada clínico restrito; sem dados de outros casos; revisão do CM obrigatória antes de publicar; pacote e texto fora de logs.
**Dependências:** J8, J9 e a configuração do OpenRouter já usada pela transcrição.

- [ ] 11.1 Testes SQL:
  - o pacote do prompt não contém registro de audiência equipe nem de Anamnese, Saúde, Crise ou ficha interna;
  - o pacote contém só o caso pedido;
  - publicar sem revisão é recusado;
  - só o CM responsável vigente ou substituto revisa e publica;
  - a família lê só o publicado.
- [ ] 11.2 Geração com IA atrás do interruptor, com teste de que nenhum conteúdo vai para log e alternativa determinística em falha.
- [ ] 11.3 Telas e ativação. Conferir a política de retenção e treino do provedor antes de dados reais.

## 12. J12b · Notas fiscais (FR-110) · M · onda 3

**Objetivo:** registrar a NF emitida à família e a NF ou recibo do profissional, com anexo.
**Servidor:** `financeiro.nota_fiscal`, com anexo no padrão do comprovante de despesa e ligação a cobrança ou linha de repasse.
**Dependências:** J12a.

- [ ] 12.1 Testes SQL e de anexo: sem arquivo é recusado; negativas por perfil.
- [ ] 12.2 Telas e ativação.

## 13. J12c · Repasse legível e por sessão (FR-110) · M · onda 3

**Objetivo:** apuração por profissional com nome, total do mês e exportação, incluindo sessão realizada.
**Servidor:** o valor por sessão usa a mesma tabela do valor por turno, com a unidade na linha. A apuração une turno encerrado e compromisso realizado (J5 + FR-024).
**Dependências:** J5, J7.

- [ ] 13.1 Testes SQL de apuração mista e negativas por perfil.
- [ ] 13.2 Telas (seletor por nome, sem UUID) e ativação.

## 14. J14 · Busca global (FR-112) · G · onda 3

**Objetivo:** encontrar caso, pessoa, documento e compromisso a partir do topo.
**Servidor:** `GET /api/busca`, chamando as leituras autorizadas de cada domínio. Medição antes de qualquer índice.
**Dependências:** J5, e J1 para o lugar da busca no topo.

- [ ] 14.1 Testes por perfil: sem vínculo não encontra; família só encontra o publicado; a contagem não vaza.
- [ ] 14.2 Interface com teclado e resultados agrupados. Medição de latência registrada.

## 15. J13 · Tour de primeiro acesso (FR-111) · P/M · onda 4

**Objetivo:** 3 a 5 passos por perfil, levando à primeira ação.
**Servidor:** `identidade.preferencia_usuario` com a marca de tour concluído por perfil.
**Dependências:** primeiras ações existentes (J3, J4, J10, J8).

- [ ] 15.1 Rascunhar os passos do tour por perfil e submeter ao solicitante. Implementar só após a revisão.
- [ ] 15.2 Implementação acessível, pular e reabrir. Ativação.
