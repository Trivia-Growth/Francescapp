# Proposal

## Why

A interface foi redesenhada, mas a auditoria de 04/12/2026 (item Orca 27) mostrou que boa parte dos menus não leva a uma tarefa e que não existe jornada clara por perfil. O pedido do solicitante: "agora que temos bonito, vamos fazer funcional". A auditoria clicou em todos os destinos com cinco contas fictícias na pilha local e encontrou:

- Edilaine, o Case Manager e o Financeiro não têm agenda.
- Seis dos treze itens da lateral da Administradora abrem a mesma tela, "Escolher caso para…".
- O Case Manager, o Financeiro e o Profissional recebem o mesmo menu.
- O Financeiro, que é uma conta Profissional com marca, alcança conteúdo clínico pelo vínculo.
- Não há recebimento das famílias nem nota fiscal.
- A família não recebe aviso, e a agenda dela é digitada à mão.

[Relatório e evidências](../../../docs/processo/jornadas-por-perfil-04-12-2026.md)

Em 04/12/2026 o solicitante respondeu às decisões D1 a D5 e a cinco rodadas de perguntas (20 decisões). Esta mudança registra essas decisões e organiza o plano de execução por fatias verticais. Ela é a referência para os workers seguintes.

## What Changes

Requisitos novos FR-100 a FR-113, na capacidade `jornadas-por-perfil`, fase de origem Evolução, e fatias de execução J3 a J16:

- **J3 · Regra de atenção e Central da Edilaine** (FR-100, FR-101). Um caso pede atenção quando tem pendência vencida, plano vencido, família sem retorno ou nenhum registro há X dias, com X ajustável pela Administradora (padrão de 7 dias). A primeira tela da Edilaine mostra esses casos e, abaixo, só indicadores de operação, sem financeiro.
- **J4 · Meus casos do Case Manager** (FR-102, FR-103). Carteira do responsável ordenada pela mesma regra. O CM responsável gere o acesso da família, a equipe do caso e a exportação dos seus casos (D3).
- **J5 · Compromissos do caso** (FR-104). A agenda nasce no sistema (D4): escala mais compromissos do caso. O CM e os profissionais do caso criam e alteram. Os profissionais do caso veem os compromissos dos colegas só com horário e tipo. O Google é espelho opcional.
- **J6 · Remarcação pedida pela família** (FR-105). Com antecedência mínima de 24 h, confirmada pelo CM.
- **J8 · Avisos à família dentro do app** (FR-106): resposta ao relato, compromisso novo ou alterado, documento publicado e plano revisado. Sem push, e-mail ou WhatsApp.
- **J9 · Revisão do plano por caso com lembrete** (FR-107). A cadência é definida por caso, com padrão mensal.
- **J10 · Hoje do Profissional e registro rápido** (FR-108). Turno a um toque, registro rápido no celular (voz para texto e modelo por tipo) e formulário completo.
- **J11 · Relatório mensal à família** (FR-109). Rascunho automático que o CM revisa e publica.
- **J12 · Financeiro de recebimentos, repasse e notas fiscais** (FR-110). Mensalidade mais avulsos, repasse por turno ou sessão realizada, NF nas duas direções como registro com anexo. A família não vê.
- **J13 · Tour de primeiro acesso por perfil** (FR-111), com destaque no elemento real (item 34).
- **J14 · Busca global** (FR-112): caso, pessoa, documento e compromisso, respeitando o acesso.
- **J15 · Aplicativo instalável**: conclui `pwa-e-avisos-no-app` (FR-071), sem requisito novo.
- **J16 · Tom por perfil** (FR-113): acolhedor e simples para a família, objetivo e técnico para a equipe.
- **Benchmark de case management (05/12/2026)** (FR-114 a FR-123, capacidade `supervisao-e-resultados`, tarefas 16 a 25):
  - B1 e B2: carga por Case Manager e retorno à família na Central, candidatos a domingo, 07/12;
  - B3: registro de contato de coordenação;
  - B4: objetivos com escala de progresso;
  - B5: complexidade do caso;
  - B6: modelos de plano;
  - B7: transição de cuidado;
  - B8: termos e consentimentos;
  - B9: instrumentos padronizados (realiza FR-045);
  - B10: painel de resultados.

### Frentes já em andamento, fora desta mudança

Estas frentes não são duplicadas aqui. As fatias desta mudança dependem delas como estão.

- **J1 · Lateral por perfil e menus honestos.** Dispatch `ctx_23a773a8e888`.
- **J2 · Agenda da operação, leitura.** PR #214, branch `codex/jornadas-agenda-operacao`.
- **J7 · Perfil Financeiro próprio (D1).** Frente em andamento.
- **D5 · Leitura auditada da Administradora.** PR #215, branch `codex/d5-leitura-administradora`.

### Exclusões deste recorte

- Push, e-mail, SMS e WhatsApp, para qualquer perfil (decisão 2).
- Financeiro no Portal da família (decisão 12).
- Emissão fiscal integrada à prefeitura. A NF é registro com anexo (D2).
- Pagamento, transferência ou integração bancária. O produto registra, não movimenta dinheiro.
- Escrita offline e fila de sincronização. Seguem a exclusão de `pwa-e-avisos-no-app`.
- Acolhimento institucional R2/R3, que segue no redesign em curso.

## Capabilities

### New Capabilities

- `supervisao-e-resultados`: carga por Case Manager, retorno à família, contato de coordenação, metas com escala, complexidade, modelos de plano, transições, termos, instrumentos e painel de resultados (benchmark de 05/12/2026).
- `jornadas-por-perfil`: primeira tela, ordenação por atenção, agenda do caso com remarcação, avisos familiares, revisão de plano com cadência, registro rápido, relatório mensal, financeiro de recebimentos e NF, tour, busca global e tom por perfil.

### Modified Capabilities

- `plano-e-coordenacao`: a decisão de 10–11/11/2026 em `plano-cuidado-objetivos` ("sem periodicidade obrigatória de revisão") é substituída por cadência por caso com padrão mensal e lembrete (decisão 4, 04/12/2026).
- `financeiro-do-cuidado` (`financeiro-despesa-e-repasse`): a exclusão "cobrança da família, mensalidade, contrato" é revogada por D2 e pelas decisões 9 a 12. A exigência de vínculo para a audiência financeira é substituída pelo perfil próprio de D1 (frente J7).
- `agenda-e-carteira`: a origem da agenda passa a ser o sistema (D4). `agenda-local-e-lembretes` (FR-089, compromisso local por pessoa) é absorvida pelo compromisso do caso de J5 (default da coordenação de 04/12/2026, ver design).

## Impact

As novas tabelas são, em todas as fatias, próprias e versionadas, com RLS e owner dedicado. As rotas entram como domínios da agregadora `api` da Edge. Nenhuma fatia autoriza deploy, migração remota, concessão real ou uso de dados reais.

As fatias reforçam:
- FR-036, audiências distintas;
- FR-038, autorização no servidor e no banco;
- FR-039, auditoria;
- FR-072, avisos no app.
