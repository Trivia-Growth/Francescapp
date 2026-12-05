# Benchmark · Case management fora do Brasil

**Para:** Lucas (dono) · **Data:** 05/12/2026 · **Item Orca 27** · Pesquisa web, sem teste dos produtos.
Complementa a seção “Referências de mercado” do [relatório de jornadas](jornadas-por-perfil-04-12-2026.md), que cobriu apps de cuidador familiar e software de home care, e respeita as [decisões do dono](../../openspec/changes/jornadas-por-perfil/design.md), sem reabri-las.

---

## Resumo executivo

1. Lá fora, o case management segue um ciclo padrão (CCMC/CMSA): triagem, avaliação, estratificação de risco, plano, coordenação, seguimento, transição, comunicação pós-transição e avaliação de resultados.
2. O plano de 04/12 já cobre bem as etapas de plano, coordenação, seguimento e comunicação: atenção, revisão com cadência, avisos e relatório mensal.
3. Faltam três etapas do ciclo: **estratificar o caso**, **medir resultado** e **conduzir transições**.
4. A maior dor da profissão é o papel: de 36% a mais de 50% do tempo vai para documentação. Ganha quem registra em segundos e reaproveita o dado.
5. As plataformas elogiadas (Healthie, Casebook, Apricot) juntam tudo num lugar só, têm portal simples e suporte que responde.
6. As criticadas (CentralReach, Rethink, Health Cloud, Lumary) pecam por cliques demais, lentidão, relatórios difíceis e implantação longa.
7. O padrão de mercado para metas é **objetivo SMART com escala de progresso**, como o GAS (−2 a +2) ou o Outcomes Star. Hoje o Francescapp só registra a situação do objetivo.
8. Supervisores acompanham a **carga por case manager** e a **complexidade do caso** (níveis 1 a 3 ou 1 a 5). A Edilaine ainda não vê isso.
9. **Até domingo (07/12), entram 2 itens pequenos na Central:** carga por Case Manager e tempo de retorno à família. São só indicadores, como você decidiu.
10. **Depois, por ondas:** registro de contato, metas com escala, complexidade do caso (onda 2); modelos de plano, transições, consentimentos (onda 3); instrumentos e painel de resultados (onda 4).
11. **Evitar:** IA que age sozinha, marcar encaminhamento como resolvido sem desfecho, relatório que exige planilha e excesso de campos obrigatórios.
12. As especificações estão no PR de documentação: FR-114 a FR-123, com cenários, aceite, esforço e marca “antes/depois de domingo”.

---

## 1 · O dia a dia real do case manager

### 1.1 O ciclo profissional (padrão de referência)

O CCMC, que certifica o CCM, organiza o conhecimento do processo em nove tópicos: **Screening, Assessing, Stratifying Risk, Planning, Implementing (Care Coordination), Following-Up, Transitioning, Communicating Post-Transition e Evaluating** ([CCMC Body of Knowledge](https://cmbodyofknowledge.com/sitemap)). Os Standards of Practice da CMSA foram revisados em 2022 e reordenados para seguir a execução do processo ([CMSA SOP](https://cmsa.org/sop)). A edição de 2016 lista avaliação, identificação de oportunidades, plano, implementação e coordenação, monitoramento e encerramento ([CMSA 2016](https://www.abqaurp.org/DOCS/2016%20CM%20standards%20of%20practice.pdf)).

| Etapa | O que o case manager faz | O que documenta | Onde o Francescapp está |
|---|---|---|---|
| Triagem | Decide se o caso é para ele e com que urgência | Motivo, fonte do encaminhamento, elegibilidade | Novo caso e etapa do caso (existe) |
| Avaliação | Entrevista estruturada: saúde, funcionalidade, cognição, casa, rede, recursos, cuidador | Avaliação inicial com instrumentos | Anamnese gradual (existe, sem instrumentos) |
| Estratificação | Classifica a complexidade (baixa, moderada, intensiva) para definir intensidade e carga | Nível e justificativa | **Falta** |
| Plano | Problemas → objetivos SMART → intervenções, com a pessoa | Plano com metas, responsáveis e prazo | Plano com objetivos (existe, sem medida) |
| Coordenação | Liga, agenda, encaminha, negocia, articula a equipe | Registro de contato, encaminhamentos, tarefas | Encaminhamentos e tarefas (existem); **contato estruturado falta** |
| Seguimento | Confere se o combinado aconteceu e reavalia | Notas de seguimento, revisão | Revisão com cadência (J9, planejada) |
| Transição | Internação, alta, troca de cuidador ou de CM, mudança de casa | Checklist de transição e passagem | Passagem de turno e substituição de CM (existem); **transição de cuidado falta** |
| Comunicação pós-transição | Contato em até 3 dias e no primeiro mês | Registro do contato | **Falta** |
| Avaliação de resultados | Mede se as metas avançaram; indicadores do programa | Escalas, relatórios | **Falta** (FR-045 está como Evolução) |

### 1.2 Os papéis pesquisados

- **Aging Life Care Manager (EUA, privado)**: é o modelo mais próximo da Francescato.
  - **Cobrança:** a família paga por hora, de US$ 150 a 350 segundo a ALCA, e há quem cobre em frações de 15 minutos ([KFF Health News, out/2026](https://kffhealthnews.org/aging/new-old-age-aging-life-care-managers-geriatric-help/)).
  - **Avaliação inicial:** leva de 4 a 6 horas e costuma ser cobrada à parte ([AARP](https://www.aarp.org/caregiving/basics/geriatric-care-manager.html)). Uma estimativa vai de US$ 800 a 2.000 ([Senior Navigator](https://seniornavigator.org/print/pdf/node/93700)).
  - **Áreas de conhecimento:** a ALCA define oito: crise, saúde e deficiência, finanças, moradia, família, recursos locais, advocacia e questões legais ([ALCA](https://aginglifecare.org/ALCAWEB/What_is_Aging_Life_Care)).
  - **Plano:** nasce da avaliação e é revisto continuamente. O descanso do cuidador familiar faz parte do trabalho ([Wikipedia · GCM](https://en.wikipedia.org/wiki/Geriatric_care_management)).
- **Coordenação em TEA/ABA**:
  - O BCBA carrega de 6 a 10 casos ([CentralReach](https://centralreach.com/?p=13388)).
  - Fornecedores estimam 46% da semana em relatório e documentação ([Rethink](https://www.rethinkbehavioralhealth.com/resources/aba-documentation-efficiency-tips/)). A reavaliação e o plano de tratamento consomem mais horas do que o pagador cobre.
  - Mesmo os profissionais admitem que não dá para coletar dado de toda meta todo dia ([Ensora](https://ensorahealth.com/blog/data-driven-vs-data-drowning-bringing-balance-to-aba-decision-making/)).
- **NDIS Support Coordinator (Austrália)**:
  - O dia é feito de comunicação com o participante e a rede, reuniões, orçamento, telefonemas e relatórios ([relato de prática](https://myplanmanager.com.au/?p=11518)).
  - Os relatórios de progresso têm modelo oficial e prazo controlado no portal do provedor. Eles mostram **os resultados que o participante alcançou** com os apoios ([NDIS](https://ndis.gov.au/providers/working-participants/support-coordinators/what-are-support-coordinator-reporting-requirements)).
  - Os modelos usados no setor trazem: meta como escrita no plano, linha de base, progresso medido, barreiras e recomendações ([Carevo](https://carevo.com.au/blog/support-coordinator-progress-report-template-ndis)).
  - A NDIS Commission reconhece a grande carga administrativa: acordos de serviço, cobrança e gestão ([NDIS Commission](https://www.ndiscommission.gov.au/tools-and-resources/career-development/inclusion-and-accessibility/support-coordination)).
- **Care coordinator e link worker (NHS, Reino Unido)**:
  - A conversa parte de “o que importa para você?” e gera um plano personalizado simples ([NHS England](https://www.england.nhs.uk/personalisedcare/social-prescribing/)).
  - A referência antiga é de 200 a 250 pessoas por ano, com 6 a 12 contatos por pessoa ([guia PCN 2020](https://www.england.nhs.uk/wp-content/uploads/2020/06/social-prescribing-summary-guide-updated-june-20.pdf)).
- **Social workers e case managers de saúde mental**:
  - Um estudo com 188 profissionais encontrou 36% do tempo em tarefas administrativas e carteira média de 20 casos ([ResearchGate](https://www.researchgate.net/publication/12367379_The_Measurement_of_a_Case_Manager's_Workload_Burden)).
  - No Canadá, a maioria dos case managers de veteranos gasta mais de 50% do tempo documentando, e um terço passa de 70% ([Veterans Affairs Canada](https://www.veterans.gc.ca/en/about-vac/reports-policies-and-legislation/departmental-reports/departmental-audit-and-evaluation-reports/evaluation-case-management-services-march-2019/40-case-management-tools)).
  - Na Inglaterra, registro e administração tomam 22% das horas, perto dos 26% de trabalho direto com famílias ([PMC](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC4818942/)).

### 1.3 Rotina típica (síntese das fontes acima)

As fontes não trazem uma agenda hora a hora oficial. O quadro abaixo é uma síntese que cruza os relatos de prática e os padrões.

| Ritmo | O que acontece | O que mais toma tempo |
|---|---|---|
| **Primeira hora** | Ler o que mudou nos casos (recados, alertas, alta hospitalar, relatos da família) e priorizar | Caçar informação em canais diferentes |
| **Ao longo do dia** | Ligações e mensagens com família, profissionais, médicos e serviços; visitas; reagendamentos; encaminhamentos | Registrar cada contato (com quem, o quê, próximo passo) e a duração, quando cobrável |
| **Fim do dia** | Fechar notas, criar tarefas, responder à família | Notas fora do horário (“after-hours charting”) |
| **Semana** | Reunião de equipe ou caso, visitas de seguimento, revisão de pendências e casos em risco com o supervisor | Montar a pauta a partir de dados espalhados |
| **Mês** | Revisão do plano, relatório à família ou ao pagador, faturamento das horas, reavaliação de complexidade | Relatório manual e conferência de horas |
| **Trimestre ou ano** | Reavaliação formal, relatório de resultados do programa, renovação ou autorização | Juntar métricas comparáveis |

### 1.4 Indicadores que acompanham

- **De resultado do programa:**
  - readmissão em 30 dias (medida obrigatória na acreditação URAC), idas ao pronto-socorro e satisfação ([URAC](https://www.urac.org/wp-content/uploads/2021/12/2022_CM_Measures-at-a-Glance.pdf));
  - ativação do paciente (PAM, medido na entrada e aos 30, 90 e 180 dias) ([AJMC/Mayo](https://www.ajmc.com/view/impact-of-medical-care-coordination-intervention-on-patient-activation)).
- **De resultado da pessoa:**
  - Goal Attainment Scaling, de −2 a +2 em metas SMART individualizadas ([PubMed](https://pubmed.ncbi.nlm.nih.gov/19237435/); [NCQA](https://ncqa.org/wp-content/uploads/NCQA-GAS-Whitepaper-WEB.pdf));
  - Outcomes Star: 10 passos por domínio, em gráfico de estrela, preenchido em conversa com a pessoa ([Plinth](https://www.plinth.org.uk/complete-guide/what-is-the-outcomes-star)).
  - Os próprios case managers valorizam **confiança construída e metas definidas pela pessoa** mais do que métricas de uso de serviço ([CHCS · Camden](https://www.chcs.org/analysis-explores-nuanced-impact-of-camden-coalition-care-management-intervention-takeaways-for-the-field/)).
- **Do cuidador:** sobrecarga pela escala Zarit (22 itens, de 0 a 88), que não deve ser o único indicador ([APA](https://www.apa.org/pi/about/publications/caregivers/practice-settings/assessment/tools/zarit)).
- **Da operação:** carteira por CM ponderada por complexidade. Um plano de saúde usa níveis de 1 a 5 e um teto de 200 pontos ponderados por CM ([Relias](https://www.reliasmedia.com/articles/1724-acuity-system-keeps-cm-workloads-on-an-even-keel)). Programas públicos usam escalas por pontos para separar autogestão, básico, moderado e intensivo ([ND HIV Acuity](https://www.hhs.nd.gov/sites/www/files/documents/DOH%20Legacy/HIV/RWAcuityScale.pdf)).

### 1.5 Comunicação com família e equipe

- **Família:** uma pessoa de referência, atualizações regulares e plano em linguagem simples. O NHS centra no “o que importa para mim”. Nas transições, o modelo Coleman tem quatro pilares:
  1. medicação;
  2. registro pessoal que a família carrega;
  3. consulta de seguimento;
  4. sinais de alerta.

  O seguimento é uma visita em até 3 dias e três ligações em 30 dias ([Care Transitions Program](https://caretransitions.org/?p=68); [AHRQ PSNet](https://psnet.ahrq.gov/innovation/transition-coachesr-reduce-readmissions-medicare-patients-complex-postdischarge-needs)).
- **Equipe:** reunião de caso com decisões e ações, tarefas com responsável e prazo, e encaminhamento com retorno.

### 1.6 Dores principais

1. **Documentação e redigitação:** o mesmo dado é digitado em vários formulários ([Masters in Social Work](https://mastersinsocialworkonline.org/?p=10240)).
2. **Ferramenta que só funciona no escritório:** no campo, a equipe volta ao papel.
3. **Carteira pesada sem visibilidade:** 76% dos case managers de veteranos no Canadá relatam carga excessiva ([Globe and Mail](https://www.theglobeandmail.com/canada/article-case-workers-say-paperwork-keeping-them-from-helping-veterans/)).
4. **Relatório ao pagador ou à família montado à mão.**
5. **Burnout:** citado no NDIS e nos estudos de serviço social.

---

## 2 · Plataformas especializadas

> As notas G2 e Capterra vêm das páginas de avaliação conforme apareciam em 05/12/2026, e as contagens variam entre páginas regionais. As funções vêm, em grande parte, do material dos fornecedores. Não testei os produtos.

### 2.1 Visão geral

| Plataforma | Público | Diferencial | Usuários amam | Usuários odeiam |
|---|---|---|---|---|
| **Welkin Health** | Programas de care management em saúde | Programas configuráveis sem código: avaliação com pontuação, plano, tarefas, comunicação multicanal e painel de atividade ([Business Wire](https://businesswire.com/news/home/20210407005383/en/Welkin-Health-Launches-the-First-Dedicated-Care-Management-Platform-for-Healthcare-Professionals)) | Configurar o próprio programa e medir a eficácia | Poucas avaliações públicas; a partir de US$ 299 por usuário/mês ([Software Advice](https://www.softwareadvice.com/product/464681-Welkin/)) |
| **Healthie** | Nutrição, coaching, saúde virtual | Tudo-em-um: intake, prontuário com metas, planos, portal e cobrança ([Capterra](https://www.capterra.com/p/167439/Healthie/reviews/)) | **Portal do cliente** e tudo num lugar só (Capterra 4,4) | Onboarding com cliques demais (G2 3,9) ([G2](https://www.g2.com/products/healthie/reviews)) |
| **Casebook** | Serviço social e ONGs | Da entrada ao relatório, com metas e encaminhamentos | Facilidade e suporte (G2 4,3) | Relatório difícil de configurar e navegação com cliques demais ([G2](https://www.g2.com/products/casebook/reviews); [Capterra](https://www.capterra.com/p/200357/Casebook-Platform/reviews/)) |
| **CaseWorthy** | Serviço social e governo | Configurável, com notas de caso e gestão de clientes | Notas e gestão de clientes | Correções demoram ([Capterra](https://www.capterra.com/p/154789/CaseWorthy/reviews/)) |
| **Bonterra Penelope** | Serviços humanos com 25+ usuários | Medição de resultados por programa | Resultados e estatísticas para financiadores; suporte | Exportar e integrar dá trabalho; relatório customizado exige tabela dinâmica ([Capterra](https://www.capterra.com/p/80088/Bonterra-Penelope/reviews/); [TrustRadius](https://www.trustradius.com/products/penelope/reviews/pros-and-cons)) |
| **Bonterra Apricot** | ONGs | Formulários e relatórios configuráveis | Facilidade (G2 4,4, ~345 avaliações) | Relatório complexo; módulos de resultado fora do alcance da maioria da equipe ([G2](https://www.g2.com/products/apricot/reviews); [GetApp](https://www.getapp.com/nonprofit-software/a/apricot/reviews/)) |
| **Unite Us** | Redes de encaminhamento social | Encaminhamento de ciclo fechado, com consentimento por cliente e revogável ([Unite Us](https://uniteus.com/blog/how-unite-us-advances-privacy/)) | Facilidade e suporte | Estudo da Duke: casos marcados como fechados **mesmo sem o serviço recebido** ([PMC](https://pmc.ncbi.nlm.nih.gov/articles/11024758)) |
| **Salesforce Health Cloud** | Operadoras e grandes sistemas | **Biblioteca de problemas, objetivos e intervenções**; modelos de plano; respostas da avaliação **sugerem** problemas e metas; equipe com papéis ([Salesforce](https://developer.salesforce.com/docs/atlas.en-us.health_cloud.meta/healthcare_admin.htm/hc_admin_integrated_care_management.htm)) | Visão única do paciente | Caro, implantação de meses, curva de aprendizado alta (G2 3,8) ([Capterra](https://www.capterra.com/p/172299/Health-Cloud/)) |
| **Epic Healthy Planet** | Sistemas de saúde | Escore de risco **explicado pelos fatores**; fila de candidatos por risco ([UH](https://www.uhhospitals.org/for-clinicians/internal-communications/articles/2022/07/population-health-management-with-epic-healthy-planet); [UChicago](https://medchiefs.bsd.uchicago.edu/files/2017/12/Identifying-High-Risk-Patients.pdf)) | Dado integrado ao prontuário | KLAS: o fluxo não serve ao care manager e os dados são difíceis de navegar ([KLAS](https://klasresearch.com/report/population-health-care-management-2019/1386)) |
| **Oracle Health** | Sistemas de saúde | Lista de casos do care manager por status (Novo, Matrícula pendente…); IA que resume o histórico ([Oracle](https://www.oracle.com/health/clinical-applications/); [Northern Light](https://hi.northernlighthealth.org/Flyers/Non-Providers/CM/Ambulatory/Care-Manager-and-CCT-Workflow.aspx)) | Resumo do histórico | — |
| **Lumeris (Tom)** | ACOs e atenção primária | IA que identifica e **executa sozinha** a próxima melhor ação ([Lumeris](https://insider.fitt.co/press-release/lumeris-introduces-ai-powered-tom/)) | — | Só material do próprio fornecedor |
| **Activate Care** | Planos e redes sociais | Plano padronizado por fator de risco; encaminhamentos | “Aumenta a responsabilização da equipe” (dado do fornecedor) ([Elion](https://elion.health/products/activate-care)) | — |
| **ClinicTracker** | Saúde mental | Intake, avaliação, plano, notas, case management e alta | Personalizável, bom suporte (Capterra 4,3) | Interface datada e implantação difícil ([Capterra](https://www.capterra.com/p/130373/ClinicTracker-Connect/reviews/)) |
| **ShiftCare** | NDIS e home care | Escala, notas, faturas | Simples e com suporte (G2 4,6) | **Pouco para support coordination**: orçamento, plano de apoios e acordo de serviço ([Capterra AU](https://www.capterra.com.au/reviews/1016141/shiftcare); [GetApp AU](https://www.getapp.com.au/reviews/2050072/shiftcare)) |
| **Brevity** | NDIS | Tempo cobrável, notas ditadas com IA, metas do cliente ([Brevity](https://www.brevity.com.au/?p=2891)) | — | Faltam relatórios e um construtor mais fácil ([Trustpilot](https://se.trustpilot.com/review/brevity.com.au)) |
| **Lumary** | NDIS e idosos (Salesforce) | Metas ligadas ao plano NDIS; portal | — | ProductReview 2,5 (63% negativas); entrada de dados lenta ([ProductReview](https://www.productreview.com.au/listings/lumary)) |
| **CentralReach** | ABA | Agenda, sessão, faturamento, folha e portal dos pais | Agenda | Complicado, lento, perde dado offline (G2 3,7) ([G2](https://www.g2.com/products/centralreach/reviews)) |
| **Rethink** | ABA | Coleta de dados, gráficos, plano | Tudo-em-um, offline | Análises lentas, integração e suporte (G2 2,0–2,9, amostra pequena) ([G2](https://g2.com/products/rethink-behavioral-health/reviews)) |
| **PointClickCare** | Instituições de longa permanência | Prontuário institucional | — | “Desajeitado” para transição e coordenação; relatórios ruins ([KLAS](https://klasresearch.com/comments/pointclickcare-ltc/231631); [G2](https://g2.com/products/pointclickcare-senior-living-platform/reviews)) |
| **CareTree** e afins | Aging Life Care privado | Tarefas, comunicação segura com família e prestadores ([IKOR](https://ikorcharlottesville.com/geriatric-care-management-technology-and-collaboration/)) | — | O nicho tem poucas opções: só quatro sérias, segundo uma consultora do setor ([Cathy Cress](https://cathycress.com/what-are-your-choices-in-aging-life-or-gcm-client-software-2-2/)) |

**Leitura importante:** o nicho mais próximo da Francescato (case management privado, centrado na família) **é mal servido**. Os produtos são de home care, que não têm plano, ou corporativos, caros e complexos. O espaço para ser “o melhor” existe.

### 2.2 Como fazem cada coisa

| Tema | Padrão de mercado |
|---|---|
| **Agenda** | É a escala ou visita com status. Para o care manager, vale mais a **fila de trabalho** (lista de casos por status e risco) do que o calendário (Oracle, Epic). |
| **Tarefas** | Ficam ligadas ao objetivo do plano (Salesforce: problema → objetivo → tarefa), com responsável da equipe. |
| **Plano com metas** | Biblioteca reutilizável de problemas, objetivos e intervenções; modelos por condição; a avaliação sugere metas (Salesforce). A meta tem linha de base e medida (NDIS, GAS). |
| **Avaliação de risco** | Escore com os fatores visíveis (Epic) ou nível de complexidade dado pelo CM e conferido pelo supervisor (planos de saúde). |
| **Alertas** | Regras configuráveis por programa (Welkin); prazos de relatório (NDIS). |
| **Comunicação segura** | Canal por caso com histórico e portal (Healthie, CareTree). |
| **Consentimento** | Registrado por cliente, com finalidade e revogável a qualquer momento. A revogação vale para o compartilhamento futuro (Unite Us). |
| **Relatórios** | À família ou ao pagador, em modelo fixo com metas, progresso, barreiras e recomendações (NDIS). Relatório ad hoc é a maior fonte de reclamação. |
| **Cobrança** | Por hora (Aging Life Care, NDIS) ou por sessão (ABA). O tempo do contato vira linha de fatura. |
| **Onboarding** | O portal do cliente e o intake digital criam o perfil sozinhos (CentralReach, Healthie). A crítica recorrente é o número de cliques. |
| **IA** | Resumo de histórico (Oracle) e notas ditadas (Brevity, Therap, conselhos do Reino Unido), sempre com revisão humana. A pesquisa mostra que o LLM acompanha metas, mas **não percebe trajetórias que pedem julgamento profissional** ([arXiv/CHI 2026](https://arxiv.org/html/2601.15163)). |

---

## 3 · Insights para o Francescapp

### 3.a O que confirma o plano de 04/12

| Decisão do plano | Evidência externa |
|---|---|
| Central da Edilaine com “casos que pedem atenção” (J3) | A fila por risco e status é o centro de Epic, Oracle e Welkin |
| “Meus casos” do CM ordenado por atenção (J4) | Lista de casos do care manager por status (Oracle) |
| Revisão do plano com cadência mensal (J9) | Seguimento e reavaliação são etapas formais do CCMC; o NDIS controla prazos de relatório |
| Relatório mensal: rascunho por IA, revisão obrigatória do CM (J11) | O mercado usa IA para resumir e rascunhar, sempre com revisão humana. A IA não substitui o julgamento |
| Avisos só no app (J8) | Um canal seguro por caso é o padrão; ver o cuidado em 3.c |
| Registro rápido por voz e por modelo (J10) | É a resposta direta à maior dor (documentação). Brevity e os conselhos britânicos fazem o mesmo |
| Financeiro separado do clínico (J7, D1) | Unite Us e a Part 2 separam audiências por finalidade |
| Família não vê financeiro (decisão 12) | Sem conflito: no nicho privado, a cobrança fica fora do portal clínico |
| Encaminhamentos com “retorno pendente” e “concluído” (FR-018, já existente) | Lição da Duke/Unite Us: concluir sem desfecho distorce o resultado. O FR-018 já evita isso |

### 3.b O que falta e faria o sistema ser elogiado

Impacto e esforço: **A** alto · **M** médio · **B** baixo. Esforço na escala do plano: P ≤ 3 dias, M 4 a 7, G 8 a 10.

| # | Item | Por que importa | Impacto | Esforço | Onda | Até domingo? |
|---|---|---|---|---|---|---|
| FR-114 | **Carga da carteira por Case Manager** na Central: casos como responsável, quantos em atenção, pendências vencidas | Supervisão de carga é rotina de todo supervisor; a Edilaine distribui casos | A | P | **Antes de domingo** (extensão de J3) | **Sim** |
| FR-115 | **Tempo de retorno à família** na Central: relatos aguardando e tempo mediano de resposta em 30 dias | A família é o cliente pagante; responder rápido é o que ela mais percebe | A | P | **Antes de domingo** (extensão de J3) | **Sim** |
| FR-116 | **Registro de contato de coordenação**: com quem, meio, duração opcional, resumo, próximo passo virando tarefa | É o que o CM mais faz e menos registra; alimenta seguimento, relatório mensal e horas de coordenação | A | M | Onda 2 (com J10, modelos por tipo) | Não |
| FR-117 | **Objetivos mensuráveis com escala de progresso**: linha de base, meta, prazo e nota −2 a +2 a cada revisão, com evolução visível | Transforma o plano em resultado demonstrável à família e diferencia a Francescato | A | M | Onda 2 (depois de J9) | Não |
| FR-118 | **Complexidade operacional do caso** (baixa, moderada, intensiva), com justificativa, ponderando a carga do CM | Estratificação é etapa do ciclo; carga ponderada evita distribuir mal | M | P | Onda 2 | Não |
| FR-119 | **Modelos de plano por programa** (ex.: TEA, idoso com demência, saúde mental) com objetivos e tarefas sugeridos | Acelera a abertura do caso e padroniza a qualidade (Salesforce) | M | M | Onda 3 | Não |
| FR-120 | **Transição de cuidado**: internação, alta, troca de cuidador ou residência; checklist dos 4 pilares; seguimento em 3 e 30 dias | Momento de maior risco; nenhum produto do nicho faz bem | A | M | Onda 3 | Não |
| FR-121 | **Consentimentos e termos por caso**: tipo, quem consentiu, versão, anexo, validade e revogação; caso sem termo aparece na Central | LGPD para dado sensível e criança ou adolescente; elogiado quando é visível e simples | A | M | Onda 3, mais pendência jurídica | Não |
| FR-122 | **Instrumentos padronizados** (FR-045): catálogo escolhido pela equipe, pontuação, histórico; ex. sobrecarga do cuidador | Mede o cuidador, que é metade do caso familiar; exige escolha da equipe e licença | M | G | Onda 4 (fatia nova) | Não |
| FR-123 | **Painel de resultados** por caso e carteira: objetivos por situação, variação de escala, revisões em dia, retorno à família | Responde “estamos ajudando?” para a Edilaine e para vender o serviço | A | M | Onda 4 | Não |

**Não entram agora (YAGNI):**
- relatório para convênio ou terceiro pagador: hoje quem paga é a família;
- cobrança por hora em frações de 15 minutos: o modelo decidido é mensalidade mais avulsos;
- ecomapa visual da rede: a rede de cuidado já existe em lista;
- encaminhamento entre organizações em rede (Unite Us);
- escore preditivo de risco: não há volume de dado.

### 3.c O que evitar

1. **IA que age sozinha** (Lumeris Tom “executa” ações). O Francescapp deve manter IA só como rascunho revisável, como já decidido no J11.
2. **Fechar sem desfecho:** encaminhamento ou tarefa “concluídos” sem resultado registrado (Duke/Unite Us).
3. **Relatório que exige planilha ou construtor** (Casebook, Penelope, Apricot). O melhor é ter poucos relatórios prontos e bons.
4. **Cliques e campos obrigatórios demais** (Healthie, Casebook, CentralReach). Os campos novos de FR-116 e FR-117 nascem opcionais, com só 2 ou 3 obrigatórios.
5. **Lentidão e perda de dado offline** (CentralReach). O registro rápido deve guardar o rascunho e nunca fingir envio (já é regra do projeto).
6. **Implantação longa e configuração infinita** (Health Cloud, Lumary). Modelos e catálogos já vêm prontos e são editáveis, e não uma tela em branco.
7. **Medir tudo** (ABA: “não dá para medir toda meta todo dia”). A escala é registrada na revisão, não a cada registro.
8. **Avisos só no app:** confirmam a decisão, mas o risco é a família não voltar. Mitigação dentro da decisão: “desde a sua última visita” no Portal e o app instalável (J15). Se a métrica de retorno da família cair, vale reavaliar com você no futuro.

---

## 4 · O que entra até domingo, 07/12

**A Edilaine vai acessar no domingo.** Só entram dois itens pequenos, que ampliam a Central (J3, PR #220) sem tela nova e respeitam a decisão 8 (só operação, sem financeiro).

1. **FR-114 · Carga por Case Manager:** uma tabela “Equipe” na Central, com uma linha por CM: casos como responsável, casos em atenção e pendências vencidas. Toque na linha leva à carteira filtrada.
2. **FR-115 · Retorno à família:** dois números no bloco Operação. São os relatos aguardando retorno (com o mais antigo) e o tempo mediano de retorno nos últimos 30 dias.

Ambos reaproveitam `operacao.motivos_atencao` e a leitura do Diário. O esforço é **P**. O dono do J3 deve absorvê-los, para não haver dois donos da mesma função. **Orientação do dono:** qualidade acima do prazo. Os itens só entram no domingo se estiverem prontos com prova SQL positiva e negativa, revisão independente e capturas. Se o J3 ou os itens não estiverem realmente bons até sábado, eles entram logo depois, e tudo bem.

---

## 5 · Especificações geradas

- PR de documentação na branch `claude/jornadas-benchmark-specs` (a partir da `main`, que já tem a change `jornadas-por-perfil` desde o #221):
  - `openspec/changes/jornadas-por-perfil/specs/supervisao-e-resultados/spec.md`: FR-114 a FR-123, com cenários positivos e negativos;
  - `openspec/changes/jornadas-por-perfil/tasks.md`: seções 16 a 25 (B1 a B10), com objetivo, telas, servidor, testes, aceite, esforço, onda e a marca ANTES ou DEPOIS de domingo;
  - `design.md`: a seção “Benchmark de case management”, com os defaults e o que respeita das decisões de 04/12;
  - `proposal.md` e `estado.md`: os itens novos e as pendências;
  - `docs/processo/benchmark-case-management-05-12-2026.md`: cópia deste relatório.

---

## 6 · Limitações

- Não testei nenhum produto. As funções vêm de páginas dos fornecedores, documentação e sites de avaliação.
- Notas e contagens de G2 e Capterra mudam com o tempo e variam por região.
- Os percentuais de documentação vêm de estudos de setores diferentes (veteranos, saúde mental, proteção à infância e ABA) e não são comparáveis entre si. Os números de ABA são de fornecedores.
- Não achei documentação pública detalhada de agenda e tarefa da Welkin nem dos produtos de Aging Life Care. O nicho tem pouca transparência.
- Instrumentos como Zarit e Outcomes Star têm licença. Usá-los no produto exige verificação, e isso consta como pendência no FR-122.

## Fontes (todas consultadas em 05/12/2026)

**Padrões e prática:** [CMSA SOP](https://cmsa.org/sop) · [CMSA 2016 (PDF)](https://www.abqaurp.org/DOCS/2016%20CM%20standards%20of%20practice.pdf) · [CCMC Body of Knowledge](https://cmbodyofknowledge.com/sitemap) · [CCMC · Transitions of Care](https://ccmcertification.org/sites/ccmc/files/issue_brief_pdfs/CCMC%20Issue%20Brief%20-%20Transitions%20of%20Care_1.13.23_0.pdf) · [ALCA · What is Aging Life Care](https://aginglifecare.org/ALCAWEB/What_is_Aging_Life_Care) · [ALCA · Standards](https://www.aginglifecare.org/ALCAWEB/About_Us/Code_of_Ethics_and_Standards_of_Practice) · [KFF Health News](https://kffhealthnews.org/aging/new-old-age-aging-life-care-managers-geriatric-help/) · [AARP](https://www.aarp.org/caregiving/basics/geriatric-care-manager.html) · [NPR](https://www.npr.org/2023/12/11/1218635777/nurses-and-social-workers-increasingly-hired-by-solo-agers) · [NDIS · relatórios](https://ndis.gov.au/providers/working-participants/support-coordinators/what-are-support-coordinator-reporting-requirements) · [NDIS Commission](https://www.ndiscommission.gov.au/tools-and-resources/career-development/inclusion-and-accessibility/support-coordination) · [Endeavour · horas cobráveis](https://www.endeavour.com.au/disability-services/referring-a-client/support-coordinator-hub/support-coordinator-webinars/billable-hours) · [Carevo · modelo](https://carevo.com.au/blog/support-coordinator-progress-report-template-ndis) · [NHS · Social prescribing](https://www.england.nhs.uk/personalisedcare/social-prescribing/) · [NHS · Workforce framework](https://www.england.nhs.uk/long-read/workforce-development-framework-social-prescribing-link-workers/) · [PMC · tempo dos case managers](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC4818942/) · [Veterans Affairs Canada](https://www.veterans.gc.ca/en/about-vac/reports-policies-and-legislation/departmental-reports/departmental-audit-and-evaluation-reports/evaluation-case-management-services-march-2019/40-case-management-tools) · [Globe and Mail](https://www.theglobeandmail.com/canada/article-case-workers-say-paperwork-keeping-them-from-helping-veterans/) · [Merck · Avaliação geriátrica](https://merckmanuals.com/professional/geriatrics/approach-to-the-geriatric-patient/comprehensive-geriatric-assessment)

**Medidas e modelos:** [URAC · CM Measures](https://www.urac.org/wp-content/uploads/2021/12/2022_CM_Measures-at-a-Glance.pdf) · [AJMC · PAM](https://www.ajmc.com/view/impact-of-medical-care-coordination-intervention-on-patient-activation) · [CHCS · Camden](https://www.chcs.org/analysis-explores-nuanced-impact-of-camden-coalition-care-management-intervention-takeaways-for-the-field/) · [GAS e SMART (PubMed)](https://pubmed.ncbi.nlm.nih.gov/19237435/) · [NCQA · GAS](https://ncqa.org/wp-content/uploads/NCQA-GAS-Whitepaper-WEB.pdf) · [GAS com idosos (PMC)](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11080302/) · [Outcomes Star](https://www.plinth.org.uk/complete-guide/what-is-the-outcomes-star) · [Zarit (APA)](https://www.apa.org/pi/about/publications/caregivers/practice-settings/assessment/tools/zarit) · [Relias · acuidade](https://www.reliasmedia.com/articles/1724-acuity-system-keeps-cm-workloads-on-an-even-keel) · [ND · escala de acuidade](https://www.hhs.nd.gov/sites/www/files/documents/DOH%20Legacy/HIV/RWAcuityScale.pdf) · [Care Transitions Program](https://caretransitions.org/?p=68) · [AHRQ PSNet](https://psnet.ahrq.gov/innovation/transition-coachesr-reduce-readmissions-medicare-patients-complex-postdischarge-needs) · [CHI 2026 · LLM e metas](https://arxiv.org/html/2601.15163)

**Plataformas:** [Welkin · lançamento](https://businesswire.com/news/home/20210407005383/en/Welkin-Health-Launches-the-First-Dedicated-Care-Management-Platform-for-Healthcare-Professionals) · [Welkin · Capterra](https://www.capterra.com/p/191181/Welkin/) · [Healthie · Capterra](https://www.capterra.com/p/167439/Healthie/reviews/) · [Healthie · G2](https://www.g2.com/products/healthie/reviews) · [Casebook · G2](https://www.g2.com/products/casebook/reviews) · [Casebook · Capterra](https://www.capterra.com/p/200357/Casebook-Platform/reviews/) · [CaseWorthy · Capterra](https://www.capterra.com/p/154789/CaseWorthy/reviews/) · [Penelope · Capterra](https://www.capterra.com/p/80088/Bonterra-Penelope/reviews/) · [Penelope · TrustRadius](https://www.trustradius.com/products/penelope/reviews/pros-and-cons) · [Apricot · G2](https://www.g2.com/products/apricot/reviews) · [Apricot · GetApp](https://www.getapp.com/nonprofit-software/a/apricot/reviews/) · [Unite Us · privacidade](https://uniteus.com/blog/how-unite-us-advances-privacy/) · [Unite Us · ciclo fechado](https://uniteus.com/document/unite-us-closed-loop-referral-system-one-pager/) · [Duke · NCCARE360 (PMC)](https://pmc.ncbi.nlm.nih.gov/articles/11024758) · [Salesforce · Integrated Care Management](https://developer.salesforce.com/docs/atlas.en-us.health_cloud.meta/healthcare_admin.htm/hc_admin_integrated_care_management.htm) · [Salesforce · Trailhead](https://trailhead.salesforce.com/content/learn/modules/integrated-care-management/explore-integrated-care-management) · [Health Cloud · Capterra](https://www.capterra.com/p/172299/Health-Cloud/) · [Epic Healthy Planet (UH)](https://www.uhhospitals.org/for-clinicians/internal-communications/articles/2022/07/population-health-management-with-epic-healthy-planet) · [UChicago · alto risco](https://medchiefs.bsd.uchicago.edu/files/2017/12/Identifying-High-Risk-Patients.pdf) · [KLAS 2019](https://klasresearch.com/report/population-health-care-management-2019/1386) · [Oracle Health](https://www.oracle.com/health/clinical-applications/) · [Northern Light · fluxo do CM](https://hi.northernlighthealth.org/Flyers/Non-Providers/CM/Ambulatory/Care-Manager-and-CCT-Workflow.aspx) · [Lumeris Tom](https://insider.fitt.co/press-release/lumeris-introduces-ai-powered-tom/) · [Activate Care](https://elion.health/products/activate-care) · [ClinicTracker · Capterra](https://www.capterra.com/p/130373/ClinicTracker-Connect/reviews/) · [ShiftCare · Capterra AU](https://www.capterra.com.au/reviews/1016141/shiftcare) · [Brevity](https://www.brevity.com.au/?p=2891) · [Lumary · ProductReview](https://www.productreview.com.au/listings/lumary) · [CentralReach · G2](https://www.g2.com/products/centralreach/reviews) · [Rethink · G2](https://g2.com/products/rethink-behavioral-health/reviews) · [Rethink · documentação](https://www.rethinkbehavioralhealth.com/resources/aba-documentation-efficiency-tips/) · [PointClickCare · KLAS](https://klasresearch.com/comments/pointclickcare-ltc/231631) · [Cathy Cress · software de GCM](https://cathycress.com/what-are-your-choices-in-aging-life-or-gcm-client-software-2-2/) · [IKOR · CareTree](https://ikorcharlottesville.com/geriatric-care-management-technology-and-collaboration/) · [Therap · resumo por IA](https://briefglance.com/companies/therap-services-llc/pulses/44747) · [Conselhos do Reino Unido · IA](https://diginomica.com/how-two-uk-councils-are-using-ai-note-taking-cut-social-workers-admin-burden)
