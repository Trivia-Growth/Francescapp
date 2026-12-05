# Francescapp · de bonito a funcional

**Jornadas por perfil, auditoria do produto e plano em fatias**
Base auditada: `origin/main` em `c90a3448` (04/12/2026). Ambiente: pilha Supabase **local**, dados fictícios, nada em produção. Nenhum código do produto foi alterado.


> **Cópia versionada do relatório da auditoria de 04/12/2026 (item Orca 27).** As evidências — 364 capturas, inventário clique a clique, dados brutos, decisões do solicitante e roteiros — ficam fora do repositório, na pasta de relatórios da VM de desenvolvimento (`~/.orca/bots/devinho/reports/francescapp-jornadas-2026-12/`), pelo tamanho. Os nomes entre crases referem-se a arquivos dessa pasta. O plano vigente está em [`openspec/changes/jornadas-por-perfil`](../../openspec/changes/jornadas-por-perfil/proposal.md).


---

## Resumo executivo

1. **Não existe agenda para quem coordena.** Só o Profissional que entrou pelo Google vê “Minha agenda” (a agenda Google dele). Edilaine, Case Manager e Financeiro não têm calendário nenhum. A escala de turnos existe no banco, mas aparece só dentro de cada caso.
2. **Metade da lateral leva à mesma tela.** Seis dos treze itens da Administradora (Consultar documentos, Anexar documento, Abrir Diário, Registrar evolução, Rede de cuidado, Execução e relatórios) abrem “Escolher caso para…”, a mesma lista de pessoas. É daí que vem a sensação de “clico e nada muda”. As Ações rápidas do Seu dia repetem esses mesmos atalhos.
3. **Case Manager, Financeiro e Profissional veem o mesmo menu.** O sistema só tem três perfis de conta (administrador, profissional, família). “Case Manager” é o responsável registrado no caso, e “Financeiro” é uma marca na concessão de um profissional.
4. **Hoje o Financeiro enxerga conteúdo clínico.** Pela regra de 02/12, o financeiro exige vínculo com o caso. Com o vínculo, a pessoa do financeiro (que é uma conta Profissional) abre Diário, Anamnese, Plano, Meu turno e Tarefas.
5. **O Financeiro não cobre a pergunta do dono.** Existem valor por turno, despesas do caso e apuração de repasse. Não existem quanto cada família pagou, mensalidade/contrato nem notas fiscais: a proposta OpenSpec os exclui explicitamente.
6. **Para consultar valores, o Financeiro pede o “identificador” do profissional.** É um UUID digitado à mão, em vez de uma lista de nomes.
7. **A Administradora “vê todos os casos”, mas não todo o caso.** Sem vínculo, ela recebe “Operação não permitida” em Anamnese, escala de turnos, pendências da ficha de plantão e catálogo de execução (403 no servidor).
8. **O Case Manager não gerencia o próprio caso.** Ele não acessa Cadastro, Equipe com acesso, Acesso da família nem Exportação, e não tem “meus casos” nem fila própria.
9. **A família tem a melhor jornada, mas sem aviso.** Ela não recebe notificação de nada. A Agenda dela depende de a equipe digitar cada compromisso numa “publicação” manual, separada de qualquer agenda real.
10. **Plano final:** ver “Plano final (após as decisões de 04/12)”, abaixo. A recomendação original era: limpar a lateral por perfil (P) e lançar a **Agenda da operação** em leitura, a partir da escala de turnos que já existe (M). Depois vêm a Central da Edilaine e “Meus casos” do Case Manager. A frente do Financeiro (função própria, recebimentos e NF) depende de três decisões suas, listadas no fim.

**Capturas principais:** Seu dia · Admin (`administradora-005-entrada-inteira.png`) · “Escolher caso” · Admin (`administradora-013-lateral-abrir-diario.png`) · Financeiro · Admin (`administradora-086-admin-financeiro.png`) · Visão do caso com Anamnese negada (`administradora-059-secao-visao.png`) · Seu dia · Case Manager (`case-manager-097-entrada-inteira.png`) · Financeiro dentro de conta Profissional (`financeiro-191-lateral-administracao.png`) · Meu turno (`profissional-316-secao-meu-turno.png`) · Portal da família (`familia-326-entrada-inteira.png`)

---

## Como a auditoria foi feita

- Usei uma worktree da `origin/main` e o build de produção (`VITE_FFCM_LISTA_CASOS_RICA=true`). A pilha local subiu com o esquema de produção e as migrations novas (todas aplicaram; a `20261203100000` já estava aplicada). Rodei tudo sob trava própria e baixa prioridade.
- Usei cinco contas fictícias. **Administradora** (U1). **Case Manager**: Profissional U4, com vínculo e responsável pelo caso P31. **Financeiro**: Profissional U5, com habilitação financeira e vínculo a P31. **Profissional** (U2, vínculo a P31). **Família** (U6, gerenciada). Há dois casos: P31 “Gabriel fictício” e P32 “Marina fictícia”.
- Um roteiro Playwright entrou como cada perfil, a 1440 px e a 390 px. Ele clicou em **cada item da lateral**, em **cada botão da entrada**, em **cada seção da Ficha** e em **cada área da Administração**. Também abriu **26 seções por endereço direto** e tentou abrir o caso sem vínculo. Foram **343 registros e 364 capturas**. Inventário clique a clique (`apendice-inventario.md`) · Dados brutos (`auditoria.json`) · Roteiros (`roteiros/`)
- **Ajustes de bancada.** O primeiro resultado parecia um produto quebrado, mas a causa era a bancada local, não o produto. Ela só servia 3 dos runtimes da Edge, e o catálogo de configuração vinha vazio: o dump de produção não tem dados, e o leitor só vê chaves com `exposicao='servidor'`. Corrigi isso localmente, encaminhando tudo para a agregadora `api` e ligando os interruptores, e repeti a auditoria. Os achados abaixo são da terceira rodada.
- **Não verificado nesta bancada:** Avisos (sino), Equipe/concessões, Acessos, Configuração, Credenciais, Agenda Google e a lista rica de casos (`POST /api/pacientes/casos` deu 404, e a tela caiu no modo compatível). Essas rotas seguiram com 503/404 por dependência de ambiente. Telas com esses dados aparecem como erro ou vazio nas capturas, e isso **não** é prova de defeito.

---

## O que cada perfil encontra hoje

| Perfil | Lateral (na ordem) | O que funciona de verdade |
|---|---|---|
| Administradora | Seu dia · Pessoas acompanhadas · Ver pendências · Consultar documentos · Anexar documento · Abrir Diário · Registrar evolução · Rede de cuidado · Execução e relatórios · Novo caso · Equipe · Administração · Como funciona | Seu dia com indicadores e fila; Carteira; Ficha completa; Novo caso (diálogo); 13 áreas administrativas incluindo Financeiro. **Sem agenda.** |
| Case Manager | Seu dia · Pessoas acompanhadas · Ver pendências · Consultar documentos · Anexar documento · Abrir Diário · Registrar evolução · Rede de cuidado · Meu turno · Tarefas · Como funciona | Igual ao Profissional. Pode alterar a etapa do caso. Sem gestão do caso, sem “meus casos”. |
| Financeiro | A mesma do Profissional + **Administração** (só “Financeiro”) | Valor por turno, Despesas do caso, Apuração. Também abre todo o conteúdo clínico dos casos vinculados. |
| Profissional | A mesma do Case Manager | Ficha, Diário, Plano, Tarefas, Meu turno, Escala (leitura). Agenda só com login Google. |
| Família | Meu acompanhamento · Diário · Documentos · Plano de cuidado · Orientações · Relatórios do cuidado · Como funciona | Portal com atalhos (Relatar no Diário, Documentos, Agenda, Falar com a equipe), mensagens, último turno e objetivos publicados. |

### Menus que não fazem o que o rótulo promete

| Item | O que acontece | Perfis |
|---|---|---|
| Consultar documentos, Anexar documento, Abrir Diário, Registrar evolução, Rede de cuidado, Execução e relatórios, Meu turno, Tarefas | Abrem a **mesma lista** “Escolher caso para…”. Só depois de escolher a pessoa chegam ao destino. | Todos da equipe |
| Ver pendências | Abre a lista de casos com um filtro, não uma fila de trabalho. | Equipe |
| Seu dia (quando já está nele), Visão do caso, Meu acompanhamento | Nada muda: é a tela atual. Esperado, mas sem retorno visual. | Todos |
| “Tentar novamente” em Próximos compromissos | Repete uma leitura que depende de Google. Sem Google conectado, fica “A agenda está indisponível”. | Case Manager, Profissional, Financeiro |
| Seções da Ficha sem permissão, por endereço | Voltam em silêncio para a Visão (equipe) ou para Dados (família), sem dizer o motivo. | Todos |
| Ações rápidas do Seu dia | Duplicam os atalhos da lateral (Registrar evolução, Abrir Diário, Anexar documento, Execução e relatórios). | Equipe |
| Financeiro · Valor por turno | Pede “Profissional (identificador)”, um UUID, para consultar. | Admin, Financeiro |

### O que o servidor e o banco já sabem e a interface não mostra

| Capacidade no servidor | Onde aparece hoje | Lacuna |
|---|---|---|
| Escala de turnos por caso (`/turnos/escala`, `turno_escala_passagem`) | Só dentro de cada Ficha, “Escala de turnos” | Não há visão de calendário que junte casos e profissionais. |
| Realização de compromisso (feito, falta, remarcado) | Só dentro da agenda Google do Profissional | Admin e Case Manager não acompanham. |
| Compromissos publicados à família (`publicacoes-familia`) | Portal, “Agenda” | Digitação manual, sem ligação com escala ou Google. |
| Etapa e andamento do caso, distribuição por etapa | Ficha e lista rica | Não há painel da operação. |
| Pendências, tarefas e passagem de turno com ciência | Dentro do caso | Não há fila consolidada “o que é meu”. |
| Avisos no app (FR-072) | Sino no topo, só equipe | Família não tem avisos, e não há e-mail nem push. |
| Apuração de repasse por profissional | Financeiro, por identificador | Sem nomes, sem total do mês, sem exportação. |
| Substituição temporária do Case Manager | Disponibilidade é consultada a cada abertura | Sem tela visível na jornada auditada. |
| Exportação do caso | Só Administradora | O Case Manager responsável não exporta. |

---

## Referências de mercado

Esses produtos não são concorrentes exatos. Cada um é referência de **um pedaço** da jornada.

| Produto | Para quem | Padrão que importa aqui |
|---|---|---|
| **CaringBridge** | Família e amigos | **Diário/Journal** como espinha. A pessoa publica atualizações, a rede comenta. O **Planner** é um calendário compartilhado com tarefas que alguém “assume” (o nome aparece embaixo). Tem visão mensal e lista da semana. |
| **Lotsa Helping Hands** | Família e voluntários | **Help Calendar**: pedidos de ajuda viram itens de agenda com inscrição. Tem **lembretes automáticos**, um Líder que convida Coordenadores e uma área de informações vitais. |
| **ianacare** | Cuidador familiar | Monta a **equipe de apoio**: pedidos, tarefas, calendário e **care log** compartilhados, mais um plano de ação. |
| **Carely / Caring Village / Carewall** | Família + prestador | Círculo da família, calendário compartilhado, tarefas atribuíveis, lembretes de medicação. O **relatório de visita** do prestador chega à família. |
| **CareZone** (descontinuado) | Família | Seções fixas: medicamentos, diário, contatos, calendário, tarefas, notas. Lição: listas simples e sempre no mesmo lugar. |
| **AxisCare / AlayaCare / WellSky** | Agências de home care | **Escala de cuidadores com check-in verificado (EVV)**, notas de visita, mensagens agência ↔ família ↔ cuidador e **portal da família com calendário, detalhes da visita, faturas e pagamento recorrente**. O faturamento nasce da visita realizada. |
| **CentralReach** (ABA) | Clínicas de terapia | Agenda, sessão, faturamento e **folha/repasse integrados**, produtividade por terapeuta e portal dos pais com intake digital. |
| **BAVI, ABAtech, TABA** (Brasil, ABA/TEA) | Clínicas multiprofissionais | **Agenda com salas**, prontuário/evolução, coleta em tempo real no celular, faturamento e convênios, relatórios e **portal da família** acompanhando a evolução. |
| **SpinCare** (Brasil) | Home care | Escalas, **check-in/check-out**, evoluções e intercorrências, inclusive offline, para profissional e família. |
| **iClinic, Ninsaúde** (Brasil) | Clínicas | Agenda + prontuário + financeiro, com pagamento integrado (iClinic Pay, Ninsaúde Pay) e **comissão/repasse**. |

### Padrões por tema

- **Agenda.** Todos os produtos de operação têm o calendário como destino de primeiro nível, com dia, semana e mês e filtro por pessoa ou profissional. Na agência, o calendário **é** a escala: cada item tem responsável, local, status (previsto, realizado, falta) e check-in. A família vê a mesma agenda filtrada, não uma cópia digitada.
- **Timeline.** A família quer “o que aconteceu desde a última vez”, em ordem cronológica, com autor (CaringBridge Journal, Carely Visit Reports). A equipe quer a timeline do caso com filtros.
- **Tarefas.** São atribuíveis, com dono visível e “assumir”. Concluir é um toque.
- **Comunicação.** O canal é ligado ao caso e tem histórico (AlayaCare: família ↔ cuidador ↔ gestor). O Diário como canal já segue esse padrão.
- **Documentos.** O escritório decide quais familiares veem cada documento (AxisCare). Isso já existe aqui por audiência.
- **Cobrança e repasse.** Nas agências, a **visita realizada** gera a linha de fatura da família **e** a linha de repasse do profissional. Por isso o portal mostra faturas e permite pagamento automático. As clínicas brasileiras integram pagamento e comissão.
- **Notificações.** Lembretes automáticos (Lotsa), aviso de nova atualização (CaringBridge), resumo por e-mail. Sem notificação, a família não volta.
- **Onboarding e primeira ação.** Lotsa e ianacare começam por “crie o círculo e convide”. As agências, por “cadastre o cliente e monte a escala”. A tela vazia sempre mostra **uma** ação principal.

---

## 1 · Edilaine · Administradora (dona)

**Hoje.** Ela entra em Seu dia, com saudação, quatro indicadores (casos ativos, pendências, cadastros na semana, retorno de encaminhamento), fila de atenção e “Esperando combinar” (captura (`administradora-005-entrada-inteira.png`)). Não há agenda, financeiro nem equipe na entrada. Seis itens da lateral são atalhos para “Escolher caso”. Na Ficha, a Anamnese diz “Operação não permitida” (captura (`administradora-059-secao-visao.png`)), e Escala, Ficha de plantão e Execução também negam sem vínculo. O índice da Administração tem 13 áreas boas e bem agrupadas (captura (`administradora-086-admin-financeiro.png`)).

### Roteiro de apresentação

- **Ao entrar:** “Central da operação”, com o que precisa dela hoje:
  - casos que exigem decisão (etapa parada, revisão vencida, periodicidade não acordada);
  - turnos de hoje (previstos, abertos, não encerrados);
  - equipe (convites pendentes, profissional sem vínculo);
  - o mês financeiro em três números (recebido, a repassar, despesas). Esses números só aparecem com audiência.
- **Primeira ação:** com casos, abrir o primeiro item de “Precisa de você”. Sem casos, a Central mostra um passo a passo de três itens: cadastrar o primeiro caso, convidar a equipe, montar a escala.
- **Tarefas do dia a dia:**
  1. Ver a **agenda da semana** de toda a operação, por caso ou por profissional.
  2. Acompanhar casos **por etapa** e por responsável (carteira com colunas).
  3. Resolver exceções: turno não encerrado, falta, passagem sem ciência.
  4. Admitir pessoas: convidar, conceder vínculo ao caso e revogar.
  5. Ler a evolução de um caso: timeline, plano e relatos da família.
  6. Fechar o mês: conferir a apuração e aprovar (ou delegar ao Financeiro).
  7. Ajustar modelos e configurações (raro, no índice da Administração).
- **Nunca vê:** nada lhe é vedado pelo negócio. A política atual de vínculo (Anamnese/turno) precisa ser confirmada por você.

### Navegação proposta

Início (Central) · **Agenda** · Casos · **Equipe** · **Financeiro** · Administração · Como funciona. Os atalhos “Escolher caso para…” saem da lateral. As ações de caso vivem no cabeçalho da Ficha, e a busca global (“Buscar destinos”) passa a encontrar **pessoas**, não só destinos.

### Existe × falta

| Tela | UI | Servidor | Dados |
|---|---|---|---|
| Central da operação | Falta (Seu dia é genérico) | Parcial: resumo, distribuição, pendências | Escala e realização existem |
| Agenda da operação | Falta | Falta a leitura consolidada | Escala existe, compromissos do caso não |
| Casos por etapa e responsável | Existe na lista rica | Existe | Existe |
| Equipe (convite, vínculo, revogação) | Existe | Existe | Existe |
| Financeiro do mês | Parcial (3 abas técnicas) | Parcial | Faltam recebimentos e NF |
| Ficha completa sem vínculo | Bloqueada em 4 seções | Gate de vínculo | Depende da sua decisão |

---

## 2 · Case Manager

**Hoje.** O menu é idêntico ao do Profissional (captura (`case-manager-097-entrada-inteira.png`)). Seu dia mostra “Próximos compromissos: a agenda está indisponível” (sem Google). Ele pode alterar a etapa, mas não abre Cadastro, Equipe com acesso, Acesso da família, Exportação nem Execução e relatórios: ao tentar pelo endereço, volta à Visão sem explicação. Nada distingue os casos pelos quais ele responde dos casos em que só atua. Todo caso da amostra exibe “Periodicidade de acompanhamento ainda não acordada”, que deveria ser a primeira ação dele, mas não há botão para resolver na fila.

### Roteiro de apresentação

- **Ao entrar:** “Meus casos hoje”, com:
  - os casos em que é responsável, com motivo e prazo;
  - a agenda do dia dos seus casos;
  - relatos da família pedindo retorno;
  - passagens de turno sem ciência.
- **Primeira ação:** acordar a periodicidade e a próxima revisão do caso mais atrasado, direto da fila.
- **Tarefas do dia a dia:**
  1. Responder ao relato da família (Diário, “retorno da coordenação”).
  2. Preparar a revisão: Visão, Plano, objetivo e próxima revisão.
  3. Ver e ajustar a **escala** dos seus casos (trocas, faltas).
  4. Registrar evolução e orientações.
  5. Criar tarefa para alguém da equipe e acompanhar.
  6. Publicar à família o que ela deve ver: compromisso, orientação, retrato.
  7. Gerir quem atua no caso e o acesso da família (se você delegar).
  8. Exportar o caso para reunião ou família (se você delegar).
- **Nunca vê:** valores (repasse, despesas, recebimentos), casos fora da carteira, Administração do sistema.

### Navegação proposta

Início (Meus casos hoje) · **Agenda** · **Meus casos** (filtro “sou responsável” × “atuo”) · Fila (pendências e tarefas) · Como funciona. Dentro do caso, os grupos já desenhados: Acompanhamento, Plano e contexto, Trabalho e plantão, Documentos e **Gestão do caso**. Este último grupo depende da sua decisão.

### Existe × falta

| Tela | UI | Servidor | Dados |
|---|---|---|---|
| Meus casos (responsável) | Falta o filtro | `acompanhamento_caso.responsavel_usuario_id` existe | Existe |
| Fila do CM | Falta | Pendências e tarefas por caso existem | Existe |
| Acordar periodicidade a partir da fila | Falta (a pendência só informa) | `/pendencias/acordo` existe | Existe |
| Gestão do caso pelo CM | Bloqueada | Gate por perfil administrador | Decisão |
| Agenda dos meus casos | Falta | Falta | Escala existe |

---

## 3 · Financeiro

**Hoje.** Não existe o papel “Financeiro”. Existe a **audiência financeira**: uma marca `habilitado_financeiro` na concessão de equipe, aceita **só para perfil Profissional** (restrição no banco), mais o vínculo com o caso desde 02/12. Na prática, a pessoa do financeiro é uma conta Profissional. Ela recebe a lateral clínica inteira (Meu turno, Tarefas, Diário…) e a Administração só com “Financeiro” (captura (`financeiro-191-lateral-administracao.png`)). Com o vínculo, ela lê Anamnese, Diário e Plano do caso. A área tem três abas:
- **Valor por turno:** consulta por identificador digitado.
- **Despesas do caso:** registro com comprovante.
- **Apuração:** repasse por profissional a partir do turno encerrado.

Faltam recebimento das famílias, contrato/mensalidade e nota fiscal, todos excluídos da proposta `financeiro-despesa-e-repasse`.

**O que isso implica.** Para o Financeiro ver a despesa de um caso, ele precisa de vínculo com o caso, e esse vínculo abre o prontuário. Isso contradiz a decisão de 17/11 (“separação entre acesso financeiro e dados de saúde”) e o pedido de agora (“nada clínico”). A saída que não quebra a regra de vínculo é uma **função de conta própria “financeiro”**, com políticas que liberam só as tabelas financeiras de todos os casos (ou dos casos de uma carteira) e **nunca** as tabelas clínicas.

### Roteiro de apresentação

- **Ao entrar:** “Mês corrente”, com:
  - recebido das famílias × previsto;
  - a repassar aos profissionais (turnos realizados × valor acordado);
  - despesas do mês;
  - pendências (turno não encerrado, despesa sem comprovante, NF faltando).
- **Primeira ação:** conferir a apuração do mês e marcar o que está pronto para pagar.
- **Tarefas do dia a dia:**
  1. Registrar o **recebimento** de uma família (valor, data, forma, referência do contrato).
  2. Conferir o **repasse** por profissional, com nomes, turnos e total, e exportar.
  3. Lançar **despesa** de um caso com comprovante, escolhendo o caso pelo nome.
  4. Registrar a **nota fiscal** emitida à família e a recebida do profissional (número, valor, arquivo).
  5. Manter o **valor por turno** de cada profissional, escolhido numa lista.
  6. Ver o extrato por família (contrato, pagamentos, saldo).
- **Nunca vê:** Diário, Anamnese, Plano, Saúde, relatórios de turno, documentos clínicos, nomes de diagnósticos. Do caso, vê só nome, situação e responsável.

### Navegação proposta

Início financeiro · Recebimentos · Repasses · Despesas · Notas fiscais · Valores por profissional. **Sem** Pessoas acompanhadas clínicas, sem Meu turno, sem Diário.

### Existe × falta

| Tela | UI | Servidor | Dados |
|---|---|---|---|
| Função de conta “financeiro” | Falta | Falta (`funcaoConta` tem `case_manager`, mas a sessão só conhece 3 perfis) | Migration nova |
| Valor por turno com lista de nomes | Parcial (UUID) | Existe | Existe |
| Apuração legível e exportável | Parcial | Existe | Existe |
| Despesas por caso (escolha por nome) | Parcial | Existe, com gate de vínculo | Existe |
| Recebimentos e contrato da família | Falta | Falta | Falta |
| Notas fiscais (registro e anexo) | Falta | Falta | Falta |

---

## 4 · Profissional (terapeuta, enfermagem, cuidador)

**Hoje.** A entrada é Seu dia, com indicadores, “Próximos compromissos” (só com Google) e Ações rápidas. Para trabalhar ele precisa: Pessoas acompanhadas → pessoa → Meu turno → marcar “Confirmo que desejo abrir meu turno” → Abrir meu turno (captura (`profissional-316-secao-meu-turno.png`)). A escala aparece só no caso, em leitura (captura (`profissional-317-secao-escala-turnos.png`)). No celular, a gaveta “Mais” lista nove atalhos que levam a “Escolher caso” (captura (`profissional-248-celular-menu.png`)). Funciona bem o que importa: só casos com vínculo, outro caso negado (captura (`profissional-319-outro-caso-direto.png`)).

### Roteiro de apresentação

- **Ao entrar:** “Hoje”, com:
  - o próximo turno ou atendimento (pessoa, horário, local) e o botão **Abrir turno / Check-in** em um toque;
  - a passagem anterior para dar ciência;
  - as tarefas que são dele.
- **Primeira ação:** abrir o turno do dia, ou registrar a evolução do atendimento que acabou.
- **Tarefas do dia a dia:**
  1. Ver a **minha agenda** (escala de todos os casos + Google, quando houver).
  2. Abrir e encerrar turno, com localização opcional.
  3. Registrar evolução no Diário (texto ou áudio).
  4. Executar a ficha de plantão: sinais, medicação, ocorrência.
  5. Dar ciência na passagem e deixar a próxima.
  6. Concluir tarefas atribuídas.
  7. Consultar plano, orientações e documentos do caso.
- **Nunca vê:** casos sem vínculo vigente, valores (nem os próprios, decisão de 17/11), Administração.

### Navegação proposta

Hoje · **Agenda** · Meus casos · Como funciona, com o botão “Registrar” fixo no celular. Os atalhos “Escolher caso para…” saem.

### Existe × falta

| Tela | UI | Servidor | Dados |
|---|---|---|---|
| Hoje (próximo turno, abrir em 1 toque) | Falta (o turno está a 4 toques) | Turno atual, escala e passagem existem | Existe |
| Minha agenda sem Google | Falta | Falta a leitura consolidada | Escala existe |
| Meu turno, ficha de plantão, passagem | Existe | Existe | Existe |
| Tarefas atribuídas a mim, entre casos | Falta | Só por caso | Existe |

---

## 5 · Família

**Hoje.** É a jornada mais redonda (captura (`familia-326-entrada-inteira.png`)): Bem-vinda, identidade da pessoa, atalhos (Relatar no Diário, Documentos, Agenda, **Falar com a equipe** → Diário, como decidido), último turno compartilhado, próximos compromissos, mensagens, objetivos do plano e equipe de cuidado. Tudo vem só do que foi publicado. O outro caso é negado (captura (`familia-364-outro-caso-direto.png`)).

Os buracos:
- a **Agenda** depende de a equipe publicar cada compromisso à mão (captura (`familia-361-secao-agenda-familiar.png`));
- não há **avisos** (sem sino, e-mail ou push);
- a saudação é genérica (“Bem-vinda, família.”);
- “Falar com a equipe” abre o formulário completo do Diário, com seis campos (captura (`familia-362-secao-falar-com-equipe.png`)).

### Roteiro de apresentação

- **Ao entrar:** o nome de quem entra, “o que mudou desde a sua última visita”, o próximo compromisso e a última mensagem da equipe.
- **Primeira ação:** ler a novidade, ou relatar no Diário com dois campos (quando e o quê) e o resto opcional e recolhido.
- **Tarefas do dia a dia:**
  1. Ver a agenda do familiar: próximas sessões e turnos, com profissional e horário.
  2. Ler o relatório do turno ou da sessão compartilhado.
  3. Relatar e pedir retorno (Diário).
  4. Consultar orientações e o plano publicado.
  5. Abrir documentos liberados.
  6. Receber aviso quando algo novo for publicado.
- **Nunca vê:** conteúdo interno da equipe, valores e repasses, outros pacientes, quem é o autor interno de relatos não publicados.

### Navegação proposta

Mantida. Acrescentar **Avisos** e deixar **Agenda** na lateral, porque hoje ela só está nos atalhos.

### Existe × falta

| Tela | UI | Servidor | Dados |
|---|---|---|---|
| Agenda alimentada pela escala e pelos compromissos | Existe a tela | Falta a projeção a partir da escala | Escala existe; publicação manual existe |
| Avisos à família | Falta | Avisos só da equipe | Falta tipo familiar |
| “Desde a sua última visita” | Falta | Falta | Marca de leitura existe para avisos |
| Diário simplificado | Parcial | Existe | Existe |

---

## Plano final (após as decisões de 04/12)

O plano da primeira versão deste relatório foi substituído por este, que incorpora D1 a D5 e as 20 decisões da sessão de perguntas (decisões (`decisoes-grill.md`)). Ele está registrado no repositório como a change OpenSpec [**`jornadas-por-perfil`**](../../openspec/changes/jornadas-por-perfil/proposal.md) (proposal, design, tasks, estado e requisitos FR-100 a FR-113), que é a fonte para os workers seguintes.

Escala de esforço: **P** até 3 dias · **M** de 4 a 7 · **G** de 8 a 10. Toda rota nova entra na agregadora `api` da Edge, com RPC e gate no banco. Cada fatia tem testes SQL positivos e negativos.

### Já em andamento (não duplicar)

| Fatia | O que é | Onde |
|---|---|---|
| J1 | Lateral por perfil e menus honestos | dispatch `ctx_23a773a8e888` |
| J2 | Agenda da operação (leitura) | PR #214 |
| J7 | Financeiro como perfil próprio (D1) | frente em andamento |
| D5 | Administradora lê Anamnese, escala e ficha de plantão, com auditoria | PR #215 |

### Novas fatias

| Fatia | Objetivo | Telas | Servidor e migrations | Aceite principal | Esforço | Depende de |
|---|---|---|---|---|---|---|
| **J3 Central da Edilaine + regra de atenção** | Abrir o dia nos casos que pedem atenção | Início da Admin: “Pedem atenção” + “Operação” (sem financeiro). Ajuste “Dias sem registro” em Configuração | `operacao.motivos_atencao` / `casos_em_atencao`; `GET /api/operacao/atencao` e `/indicadores`; chave `ffcm.atencao.dias_sem_registro` | Mudar X muda a marcação; Profissional sem vínculo é negado; bloco que falha não apaga o outro | M | J1 |
| **J9 Revisão do plano por caso** | Cadência por caso (padrão 30 dias) com lembrete | Plano: “Próxima revisão”, ajustar cadência, registrar revisão | `cadastro.cadencia_revisao_plano`; motivo `plano_vencido`; aviso ao CM | 31 dias avisa o CM e marca atenção; revisão limpa | M | J3 (só o motivo) |
| **J8 Avisos à família no app** | Avisar resposta ao relato, compromisso, documento e plano revisado, só no app | Sino no Portal | FR-072 com audiência `familia` e 4 tipos derivados | Revogação retira o aviso; nada sai do app | M | `pwa-e-avisos-no-app`; J5 e J9 para 2 tipos |
| **J15 App instalável** | Ícone e tela cheia no celular | — | Concluir `pwa-e-avisos-no-app` (aparelhos e ativação) | Instalado em iPhone e Android | P | — |
| **J16 Tom por perfil** | Família acolhedora, equipe objetiva | Portal primeiro, depois cada fatia | Guia `docs/projeto/tom-por-perfil.md` | Vazio e erro com texto por audiência | P/M | — |
| **J4 Meus casos do CM + gestão do caso** | CM vê os seus casos por atenção e gere família, equipe e exportação (D3) | “Meus casos” (responsável × atuo); grupo “Gestão do caso” na Ficha | Filtro responsável + gate “responsável vigente ou substituto” nas RPCs | CM de outro caso é negado; transferência encerra a alçada | M | J3 |
| **J5 Compromissos do caso** | A agenda nasce no sistema (D4); CM e profissionais criam; colegas veem só horário e tipo | Criar e alterar na Agenda e na Ficha; agenda da família automática | `cadastro.compromisso_caso` versionado; domínio `agenda`; projeção restrita e familiar | Sem vínculo é negado; audiência equipe não chega à família | G | J2; reconciliar `agenda-local-e-lembretes` |
| **J10 Hoje do Profissional + registro rápido** | Turno em 2 toques; registro por voz ou modelo no celular, e formulário completo | Início do Profissional; tela de registro rápido | RPC “minhas tarefas”; catálogo de modelos; transcrição existente | Voz vira rascunho revisável; revogado é recusado e o rascunho fica | M+M | J2 |
| **J12a Contrato e recebimentos** | “Quanto cada família pagou”: mensalidade + avulsos | Contratos, Cobranças, Recebimentos, Extrato | `financeiro.contrato_familia`, `cobranca`, `recebimento` | Família, CM e Profissional negados; extrato soma | G | J7 |
| **J6 Remarcação pela família** | Pedido com ≥ 24 h e confirmação do CM | Agenda da família: “Pedir remarcação”; fila do CM | `cadastro.pedido_remarcacao`; regra de 24 h no banco | 20 h recusado; aceite versiona e avisa | M | J5, J8 |
| **J11 Relatório mensal** | Rascunho escrito por IA a partir do publicável do mês; o CM revisa e publica | Ficha: relatórios; Portal: publicados | Job mensal (pg_cron) + OpenRouter, uma chamada por caso, só conteúdo publicável, nada clínico restrito; publicar exige revisão | Pacote sem conteúdo interno nem de outro caso; sem revisão não publica | M/G | J8, J9 |
| **J12b Notas fiscais** | NF à família e NF ou recibo do profissional, com anexo | Notas fiscais | `financeiro.nota_fiscal` | Sem anexo é recusado | M | J12a |
| **J12c Repasse legível e por sessão** | Repasse por turno ou sessão, com nomes e total | Apuração com seletor por nome e exportação | Valor por sessão; apuração com compromisso realizado | Apuração mista correta | M | J5, J7 |
| **J14 Busca global** | Caso, pessoa, documento e compromisso pelo topo | Busca no topo | `GET /api/busca` reaproveita as leituras autorizadas | Sem vínculo não encontra; família só o publicado | G | J5, J1 |
| **J13 Tour por perfil** | 3 a 5 passos até a primeira ação | Tour pulável e reabrível | `identidade.preferencia_usuario` | Não reaparece em outro aparelho | P/M | J3, J4, J8, J10 |

### Ordem e paralelismo

| Onda | Fatias, em paralelo | Observação |
|---|---|---|
| 0 | J1, J2, J7, D5 | em andamento |
| 1 | **J3, J9, J8, J15, J16** | J3 e J9 combinam o motivo `plano_vencido`; telas da casca depois do merge de J1 |
| 2 | **J4, J5, J10, J12a** | um dono por arquivo de casca (`main.ts`) por onda |
| 3 | **J6, J11, J12b, J12c, J14** | dependem de J5, J8 e J9 |
| 4 | **J13** | precisa das primeiras ações prontas |

**O que você vê primeiro depois das frentes atuais:** a Central da Edilaine (J3), os avisos da família (J8) e o app no celular (J15).

### Defaults da coordenação e pendência

- **X padrão:** 7 dias, ajustável pela Edilaine.
- **Agenda local por pessoa:** absorvida pelos compromissos do caso (J5).
- **Avulsos:** lançados pelo Financeiro, com sugestão automática a partir do realizado.
- **Valor por sessão:** mesma tabela do valor por turno.
- **Tour:** passos rascunhados por perfil para o dono revisar.
- **Decidido pelo dono:** o rascunho do relatório mensal é escrito por IA, com o prompt restrito ao publicável do caso, e a revisão do CM é obrigatória antes de publicar.

---

## Anexos

- Inventário clique a clique, por perfil (`apendice-inventario.md`)
- Capturas (`capturas/`) · 364 imagens. O nome segue `perfil-nnn-origem-item.png`. As de `celular-` são 390 × 844; as demais, 1440 × 900 ou página inteira.
- Dados brutos da auditoria (`auditoria.json`) · Log (`auditoria.log`)
- Roteiros usados (`roteiros/`): lançador da pilha (baseado em `scripts/prova-celular/acompanhamento-familia-conectado.sh`) e roteiro Playwright. Eles ficaram fora do repositório.

### Fontes de mercado

- CaringBridge: [How it works](https://caringbridge.org/how-it-works) · [Planner](https://caringbridge.org/resources/caringbridge-planner-makes-it-easy-to-request-help) · [Coordenar tarefas](https://dailycaring.com/coordinate-caregiving-private-website)
- Lotsa Helping Hands: [Site](https://lotsahelpinghands.com/) · [How it works](https://lotsahelpinghands.com/?p=81)
- ianacare: [App Store](https://apps.apple.com/us/app/ianacare-caregiving-support/id1441737626) · [AARP Care Connect](https://www.aarp.org/caregiving/care-connect/organizer/)
- Carely e apps de família: [Carely Family](https://apps.apple.com/us/app/carely/id703761701) · [Caring Village · 11 apps](https://caringvillage.com/blog/caregiver-tech/caregiver-apps-for-families/)
- CareZone: [Revisão](https://freeappsforme.com/carezone-meds-app-review/) · [Apps de medicação](https://caringvillage.com/blog/caregiver-tech/medication-management-apps/)
- Home care: [AxisCare · Portal da família](https://axiscare.com/client-and-family-portals/) · [AxisCare · Visão geral](https://axiscare.com/overview/) · [AlayaCare · Recursos](https://www.g2.com/products/alayacare-alayacare/features) · [Home care software por caso de uso](https://careacademy.com/blog/home-care-software/)
- ABA e terapias: [CentralReach · Gestão](https://centralreach.com/products/practice-management) · [BAVI](https://www.b2bstack.com.br/product/bavi) · [TABA (CNN Brasil)](https://www.cnnbrasil.com.br/tecnologia/nova-ia-facilita-atendimento-de-pacientes-com-autismo-entenda-como/) · [SpinCare](https://apps.apple.com/br/app/spincare-app/id1579096479)
- Clínicas no Brasil: [Ninsaúde · Financeiro](https://ninsaude.com/en/medical-clinic-financial-management-software) · [iClinic e serviços financeiros](https://finsidersbrasil.com.br/reportagem-exclusiva-fintechs/iclinic-da-afya-vai-acelerar-oferta-de-servicos-financeiros-este-ano)

As descrições de mercado vêm em grande parte de material dos próprios fornecedores e de sites de avaliação. Não testei esses produtos.
