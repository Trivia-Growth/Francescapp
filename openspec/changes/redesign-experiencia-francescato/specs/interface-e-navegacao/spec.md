# Spec Delta

## Purpose

Organizar os percursos existentes do FFCMApp por tarefa e audiência, com linguagem visual editorial e carregamento progressivo que preserve autorização e recuperação.

Fase Inicial de apresentação. Cada fluxo conserva a fase, os IDs, as hipóteses e a disponibilidade da capability de origem. As referências a turno, documentos, financeiro, avisos e agenda valem somente para o que estiver entregue e autorizado no ambiente. O [inventário de informações](../../inventario-de-informacoes.md) classifica os blocos das referências R1–R13 pela fonte atual, derivação válida ou contrato pendente. O [gabarito visual vinculante](../../../../../docs/auditoria-visual-2026-12/gabarito-visual.html) governa composição, cor e organização da informação a partir dos originais. A prancha navegável é prova de comportamento. Cada dado real segue sua audiência e os contratos vigentes. Novo endpoint, regra de produto ou ampliação de acesso exige decisão própria.

Os deltas de `redesenhar-interface-ffcmapp` e `refinamento-visual-ffcmapp` convivem com a [capacidade vigente após a migração React](../../../../specs/interface-e-navegacao/spec.md). VIS-019 substitui, em VIS-001 e VIS-005 de `redesenhar-interface-ffcmapp`, a obrigação de reproduzir o mock e usar lateral branca. A direção de 02/12 adota Cormorant Garamond nos títulos e DM Sans no texto operacional. A marca intacta, a superfície de leitura estável e o restante dos cenários permanecem aplicáveis. VIS-020 torna a barra inferior a entrada primária no celular e mantém a gaveta sob Mais, com as garantias de VIS-003 de `redesenhar-interface-ffcmapp` e VIS-015 de `migrar-interface-para-react`. A referência de auditoria que propõe a gaveta como entrada primária cede a VIS-020. Os números VIS-012 a VIS-017 retomam o título e a mudança de origem quando citados, pois o delta de refinamento e a capacidade vigente usam numeração sobreposta.

## ADDED Requirements

### Requirement: VIS-019 — Identidade editorial Francescato em todas as superfícies

O produto SHALL reproduzir a composição e as cores dos originais definidos no gabarito vinculante, com navegação no oliva original, estado ativo dourado e base marfim. Nas telas com referência direta, SHALL manter layout, proporções, tipografia, imagem, superfícies e controles visualmente idênticos no quadro correspondente. Configuração e Equipe SHALL usar os módulos originais de R4/R11. A marca, o foco visível e os limites funcionais dos controles SHALL ser preservados.

#### Scenario: SC-VIS-019-A — Acesso, casca e leitura reconhecíveis

- **WHEN** a pessoa alterna entre acesso, convite ou recuperação, Seu dia, Carteira, Ficha, Administração e Como funciona
- **THEN** a marca e a composição usam os papéis de cor, a hierarquia tipográfica, o alinhamento e o espaçamento dos originais aplicáveis. Acolhimento clínico usa R2/R3. Navegação e reordenação móvel usam os recortes correspondentes de R9/R13, com R6 no portal familiar.

#### Scenario: SC-VIS-019-B — Contraste, foco e estado legíveis

- **WHEN** a pessoa lê ou navega por teclado no hero, na lateral, no trilho, em botões ou em uma sobreposição
- **THEN** a cor de cada superfície e estado corresponde à do original aplicável, inclusive menu oliva, destino ativo dourado e base marfim. Cada par de texto e fundo de uso normal atinge ao menos 4,5:1, o foco é visível sobre o fundo real e seleção, aviso, erro e sucesso têm rótulo ou sinal além da cor.

#### Scenario: SC-VIS-019-C — Acabamento e fallback

- **WHEN** uma tela apresenta dados, ações, menu ou diálogo, com ou sem fonte e imagem de marca disponíveis
- **THEN** títulos, ação e primeiro conteúdo útil têm hierarquia clara por espaço, fundo, alinhamento e sombra suave. A marca ou sua identificação textual preserva a usabilidade. Preferência por movimento reduzido apresenta o estado final imediatamente. Ícones, rótulos e contornos funcionais de campos continuam identificáveis e operáveis.

### Requirement: VIS-020 — Navegar por audiência, rota e contexto

O produto SHALL oferecer lateral expansível ou trilho no desktop, com controle no topo, e barra inferior por audiência em largura móvel. A navegação global SHALL indicar a área atual e preservar URL, rascunho e foco. Destinos complementares SHALL permanecer alcançáveis em Mais ou no contexto pertinente, conforme acesso.

#### Scenario: SC-VIS-020-A — Trilho desktop e localização

- **WHEN** a pessoa alterna o controle superior entre lateral e trilho durante uma tarefa
- **THEN** o foco segue no controle, a preferência guarda só o modo visual, o destino ativo tem rótulo e indicação semântica e a tarefa mantém posição e rascunho. Ícones recolhidos têm nome acessível e legenda visível em foco e mouse, dispensável com Esc. Na Ficha, Pessoas acompanhadas é a área global ativa.

No modo amplo, a lateral segue a composição de R2/R4/R7. Marca no topo, ícone e rótulo por destino, seleção visível e grupos correspondentes ao trabalho. A operação pode promover Central, Pessoas e a Agenda liberada; a gestão pode promover a rota de Equipe e o índice administrativo. Com caso validado, atalhos de Diário, Plano, Documentos ou Meu turno podem apontar para as rotas canônicas do caso. Cada grupo contém apenas destinos que aquele perfil consegue abrir.

#### Scenario: SC-VIS-020-B — Navegação móvel da equipe

- **WHEN** Administrador, Case Manager ou Profissional entra em largura móvel
- **THEN** a barra dá acesso a Seu dia e Pessoas acompanhadas quando autorizados, e a Mais. Agenda é destino direto quando houver rota e capacidade confirmadas; os pontos contextuais permanecem alcançáveis conforme as permissões vigentes. Mais contém os destinos complementares, como Administração quando houver área liberada, Como funciona e Conta. Avisos configurados para a pessoa têm acesso e indicador reconhecíveis conforme FR-072.

#### Scenario: SC-VIS-020-C — Navegação móvel familiar

- **WHEN** Familiar ou cuidador usa o aplicativo por seu acesso vigente
- **THEN** encontra Meu acompanhamento, que abre o caso único após confirmar o vínculo, permite escolher entre vários e explica a carteira vazia com o canal institucional disponível. Diário e Documentos aparecem na barra somente para o caso atual e as seções liberadas, abrem consulta e mantêm posição durante o percurso do caso. Mais reúne Como funciona, Conta e entradas complementares autorizadas da Ficha naquele contexto. Seu dia, Administração e indicadores da equipe permanecem fora dessa audiência.

#### Scenario: SC-VIS-020-D — Toque, teclado, rotação e proteção

- **WHEN** a pessoa abre Mais, fecha sem navegar, escolhe um destino, gira a tela ou usa zoom de 200%
- **THEN** a gaveta modal contém foco e bloqueia o fundo, Esc ou fechamento devolve foco ao acionador, navegar foca o título e mudar de modo libera rolagem e sobreposição. Alvos e rótulos permanecem acionáveis e a barra respeita área segura e teclado virtual, mantendo o conteúdo e os controles de conclusão alcançáveis. Rotas diretas, novas guias e Voltar preservam autorização e confirmação de descarte.

#### Scenario: SC-VIS-020-E — Buscar destinos pelo cabeçalho

- **WHEN** alguém abre a busca do cabeçalho e digita parte do nome de um destino
- **THEN** consegue reconhecer o alcance da busca, navegar entre os destinos permitidos naquele perfil e contexto e escolher um deles por toque ou teclado. Abrir, digitar e fechar consomem zero leituras da API. Uma consulta sem correspondência tem estado vazio legível. Ao fechar sem navegar, o foco volta ao controle de origem. Ao mudar o acesso, a interface descarta as opções que perderam a elegibilidade.

### Requirement: VIS-021 — Localizar e retomar o trabalho da carteira

O produto SHALL apresentar Seu dia e Pessoas acompanhadas com entradas acionáveis pelo motivo e pela pessoa, busca e filtros com escopo explícito e retorno à posição de origem durante a sessão autorizada.

#### Scenario: SC-VIS-021-A — Da fila de atenção à próxima ação

- **WHEN** uma Case Manager vinculada ou integrante autorizado da equipe abre Seu dia
- **THEN** encontra a fila disponível com motivo operacional, distingue situação confirmada de informação insuficiente e abre a pendência ou o contexto correspondente conforme FR-006 e FR-026 a FR-028. Ao voltar, recupera posição e foco. Vínculo, responsabilidade e alçada seguem específicos do caso conforme FR-037.

#### Scenario: SC-VIS-021-B — Da busca ao caso

- **WHEN** a pessoa pesquisa, filtra ou muda de página e abre uma linha
- **THEN** leitura, busca e filtros indicam o conjunto ao qual se aplicam, inclusive o limite de busca na página atual. Nome, situação liberada e próximo destino cabem em linhas legíveis, e voltar recupera página, termos, filtros e foco enquanto o contexto permanece autorizado. Se a linha sumiu, o título assume o foco e a mudança é anunciada.

### Requirement: VIS-022 — Identificar a pessoa e concluir a tarefa certa na Ficha

Cada Ficha SHALL exibir um cabeçalho único que vincula a pessoa à seção atual e às ações nela autorizadas. O índice de seções SHALL agrupar destinos pelo trabalho e adaptar-se à largura e à audiência, preservando os endereços das seções.

#### Scenario: SC-VIS-022-A — Identidade única e índice de equipe

- **WHEN** Administrador, Case Manager ou Profissional abre a Ficha por clique, link direto ou Voltar
- **THEN** um cabeçalho identifica o caso e reúne retorno, posição atual e ações pertinentes, com seções frequentes e um índice acessível por tarefa. Acompanhamento, Plano e contexto, Trabalho e plantão, Documentos e Gestão do caso mostram somente destinos liberados, com alternativa compacta quando a faixa não couber. A escolha atualiza seção, título, foco e URL sem duplicar o nome do caso no caminho global.

#### Scenario: SC-VIS-022-B — Revisão, diário, plano e tarefa

- **WHEN** a equipe abre uma pendência, objetivo, tarefa ou Diário, ou seleciona uma ação explícita de criação
- **THEN** a leitura mostra informação e responsáveis autorizados onde existirem, a ação de consulta abre a leitura e “Novo objetivo”, “Novo relato” ou “Nova tarefa” abre o editor pertinente no primeiro acionamento quando a capacidade estiver confirmada. FR-006, FR-008 a FR-017 e FR-026 a FR-028 governam o conteúdo, a conferência de envio e as operações disponíveis.

#### Scenario: SC-VIS-022-C — Meu turno e passagem de cuidado

- **WHEN** o profissional abre a Ficha de um caso com contexto de turno autorizado
- **THEN** Meu turno fica encontrável junto ao contexto do caso, e o profissional distingue turno próprio, Diário, Ficha de plantão e as operações de execução liberadas. A partir dos fluxos efetivamente entregues, encontra registro, passagem, ciência ou recuperação no turno certo, conforme FR-055 a FR-057, FR-062 e FR-063.

#### Scenario: SC-VIS-022-D — Leitura e relato da família

- **WHEN** Familiar ou cuidador vinculado abre um caso
- **THEN** encontra Dados, Diário, Plano de cuidado, Orientações, Relatórios do cuidado e Documentos conforme os fundamentos vigentes. O índice torna Dados e Diário encontráveis e agrupa as leituras do cuidado. Pode concluir relato por texto quando autorizado e identificar publicação, autoria e audiência pertinentes. No Plano de consulta, o atalho promete leitura e o editor de objetivos permanece restrito. A recusa de documento, relatório ou outro conteúdo usa mensagem neutra sem confirmar conteúdo restrito, conforme FR-008 a FR-013, FR-015, FR-019, FR-029 a FR-031 e FR-036.

#### Scenario: SC-VIS-022-E — Troca de pessoa, rascunho e acesso direto

- **WHEN** a pessoa troca de caso, volta de um editor alterado ou abre um endereço inelegível
- **THEN** a guarda de descarte atua quando aplicável, o conteúdo anterior sai antes do próximo contexto e o acesso direto passa pelos controles vigentes. Um carregamento neutro, a falta confirmada de vínculo e a indisponibilidade de serviço têm estados distinguíveis, sem antecipar nome, metadado ou ação de escopo pendente.

### Requirement: VIS-023 — Encontrar Administração, Agenda e Financeiro pelo acesso vigente

Administração SHALL expor um índice de tarefas que mantém visível a área atual. Agenda e Financeiro SHALL comunicar a disponibilidade, o modo de operação e as permissões já aplicáveis, com recuperação no próprio contexto.

#### Scenario: SC-VIS-023-A — Índice administrativo e link direto

- **WHEN** uma pessoa autorizada entra na Administração ou abre link direto para Equipe, Auditoria ou Configuração
- **THEN** vê área e grupo ativos completos, com índice local em área ampla ou controle agrupado em área estreita. O índice oferece Pessoas e acessos, Modelos de cuidado, Operação financeira, Governança e Sistema quando houver destinos liberados. A entrada abre o índice autorizado ou a área única disponível. A rota copiada mantém a área exata mesmo quando seu acesso vem de um comando contextual, como Convidar alguém.

#### Scenario: SC-VIS-023-B — Permissões granularmente aplicadas

- **WHEN** a equipe tem agenda em consulta, perde permissão de editar agenda ou perde audiência financeira
- **THEN** modo de consulta, modo de edição e indisponibilidade são identificáveis. Revogar edição preserva somente a consulta de agenda ainda válida. Financeiro e seus dados saem quando o acesso financeiro termina, mesmo se a pessoa mantiver acesso ao cuidado. As negativas de rota direta seguem FR-023, FR-025, FR-037, FR-049 e FR-068 a FR-070.

#### Scenario: SC-VIS-023-C — Ajuda e integrações em falha

- **WHEN** Como funciona é aberto ou uma agenda, documento ou recurso financeiro fica indisponível
- **THEN** a pessoa encontra os canais e horários aplicáveis em Como funciona e pode recuperar a consulta ou voltar ao contexto permitido. Valores, sincronizações e gravações ficam condicionados à confirmação da fonte. Ausência de OAuth de agenda, consulta global não concedida e falha de integração são tratados segundo o contrato vigente, conforme FR-025, FR-030, FR-031, FR-041 e FR-050.

### Requirement: VIS-024 — Editar Configuração no contexto do ajuste

Configuração SHALL organizar ajustes autorizados por finalidade e mostrar formulário junto ao ajuste escolhido, ocupando a largura útil da grade administrativa quando elegível. Cada ajuste SHALL explicitar alcance, regras de valor, estado de gravação e recuperação no próprio grupo.

#### Scenario: SC-VIS-024-A — Formulário contextual e grade útil

- **WHEN** a pessoa autorizada abre ou edita um ajuste em tela ampla ou estreita
- **THEN** vê título, alcance institucional e valor pertinente em seu grupo, alcança os campos e Salvar junto daquele ajuste, e o formulário elegível usa a grade inteira e reordena campos em coluna no celular. A tela sem original próprio usa módulos de grade e formulário de R4/R11. Cada controle tem um único rótulo visível associado. Campos relacionados ocupam colunas apenas quando o espaço útil comporta rótulos, ajuda, erro e controle.

#### Scenario: SC-VIS-024-B — Versão, validação e recuperação

- **WHEN** um ajuste salva, recebe valor inválido, encontra versão concorrente ou tem falha de rede
- **THEN** o resultado confirmado e a ação de recuperação aparecem junto ao ajuste. O foco e outros ajustes ou rascunhos sem dependência da operação permanecem disponíveis nos limites da autorização. Catálogos, chaves, limites, tipos e audiência seguem FR-082 a FR-088. A alteração não cria privilégio nem libera funcionalidade.

### Requirement: VIS-025 — Distinguir Equipe, Acessos e escopos em registros comparáveis

Equipe SHALL agrupar ações pertinentes e separar situação de conta, função e situação de concessão. Listas comparáveis SHALL usar uma grade e um cabeçalho por conjunto em tela ampla, com linhas rotuladas ou detalhe em tela estreita e acesso equivalente aos dados permitidos.

#### Scenario: SC-VIS-025-A — Conta, convite e vínculo distintos

- **WHEN** Administrador autorizado cria conta em Acessos, convida em Equipe ou concede acesso na Ficha
- **THEN** Equipe usa os módulos de lista e organização de R4/R11 para apresentar Convidar alguém e ações auxiliares agrupadas, ações de registro no contexto da pessoa, e conta, função e concessão separadas. O resultado especifica o escopo confirmado, inclusive quando conta ou convite ainda depende de concessão ao caso. Revogação identifica pessoa e escopo antes da confirmação, conforme DF-023 de `administrar-acessos-sistema`, FR-035, FR-037, FR-039 e FR-051 a FR-054.

#### Scenario: SC-VIS-025-B — Alinhamento dos registros

- **WHEN** a pessoa consulta Carteira, Equipe, Acessos, Auditoria ou Financeiro conforme seu acesso
- **THEN** título, ações, cabeçalho e registros compartilham o mesmo eixo de início e largura útil. Colunas e pares rótulo–valor se leem pelo alinhamento e pelo respiro entre registros, sem malha ou linha visível entre linhas ou colunas. Datas, nomes, permissões e quantias continuam distinguíveis quando a tabela vira lista em largura estreita. Um registro inválido degrada de forma localizada.

### Requirement: VIS-026 — Preencher por região após o acesso confirmado

O produto SHALL mostrar moldura neutra antes da autorização, publicar cada região autorizada quando sua leitura terminar e limitar espera e erro ao escopo afetado. Retenção transitória SHALL respeitar identidade, sessão, caso, audiência e parâmetros, com invalidação na revalidação exigida ou perda de acesso.

#### Scenario: SC-VIS-026-A — Leitura independente e capacidade pendente

- **WHEN** a lista da Carteira termina antes das sondagens de edição, a fila de Seu dia termina antes do resumo ou uma região secundária falha
- **THEN** a região autorizada pronta se torna utilizável, comandos dependentes continuam indisponíveis até confirmação e a região afetada descreve espera, falha ou recuperação. Uma negativa que invalida o acesso da área prevalece sobre o resultado parcial.

#### Scenario: SC-VIS-026-B — Atualização, deduplicação e troca rápida

- **WHEN** duas leituras idênticas no mesmo escopo estão em voo, a pessoa atualiza o painel ou troca rapidamente de aba e caso
- **THEN** consultas idênticas são compartilhadas, a atualização mantém conteúdo anterior somente enquanto o acesso e o escopo seguem confirmados, e resposta tardia de outro destino, identidade ou geração jamais altera a tela atual. O sistema retém apenas em memória o contexto transitório protegido e mantém a regra de FR-071 para a casca sem rede.

#### Scenario: SC-VIS-026-C — Retorno à aba, revogação e troca de identidade

- **WHEN** a regra vigente exige nova prova de acesso, a sessão termina ou o servidor informa revogação de vínculo, substituição ou audiência
- **THEN** regiões que exigem nova prova ficam neutras até conclusão, acesso perdido retira imediatamente conteúdo, ações, contagens e contexto transitório afetados sem animação, e a resposta tardia não reintroduz a informação. A troca de identidade descarta o contexto anterior e os acessos diretos continuam sujeitos ao servidor e ao banco, conforme FR-036 a FR-039 e FR-042.

#### Scenario: SC-VIS-026-D — Consumidores reais e distintivos de espera

- **WHEN** uma sessão fria abre Como funciona, Auditoria ou endereço de Ficha e uma consulta demora, termina sem itens ou falha
- **THEN** Como funciona sem consumidor de Carteira faz zero consultas de pacientes. Auditoria faz no máximo um GET para a mesma primeira página da Carteira. A Ficha mostra moldura neutra enquanto confirma o vínculo pelos contratos disponíveis. Região que demora mostra espera específica e estável, ausência confirmada tem estado próprio e falha oferece recuperação. Zero confirmado permanece distinto de indisponibilidade.

### Requirement: VIS-027 — Manter recuperação e gravar com confirmação

O produto SHALL preservar a barreira e a reconciliação vigentes das escritas, com feedback no campo, na ação ou no registro afetado. O término do envio SHALL corresponder a resultado confirmado, com foco útil e dados relacionados atualizados de acordo com a autorização.

#### Scenario: SC-VIS-027-A — Editor, alternativa por texto e retorno

- **WHEN** a pessoa preenche Diário, Plano, Tarefas, ficha de plantão ou outro formulário liberado
- **THEN** encontra campos agrupados, autoria ou audiência quando aplicável, ação principal alcançável e indicação de gravação sem envio duplicado. Áudio é opcional, transcrição fica como rascunho revisável e o fluxo aceita texto. Sucesso confirmado devolve foco à confirmação ou ao registro, e erro aparece de imediato junto ao contexto recuperável.

#### Scenario: SC-VIS-027-B — Resposta incerta e invalidação dirigida

- **WHEN** a resposta de escrita se perde, uma autorização muda, ou a pessoa sai com gravação em curso
- **THEN** a escrita incerta exige conferência antes de novo envio nos fluxos com essa barreira. O resultado só é publicado na tela ainda pertinente, sem duplicação nem falso sucesso. Recursos dependentes são atualizados ou revalidados conforme a operação. Permissões alteradas prevalecem sobre conteúdo retido, sem reenviar automaticamente.

### Requirement: VIS-028 — Demonstrar leitura, desempenho e estabilidade da composição

O redesign SHALL ser verificável em comparação com a inspeção da base usando dados fictícios equivalentes, com marcos independentes de carregamento, qualidade do primeiro quadro útil e execução dos percursos por perfil.

#### Scenario: SC-VIS-028-A — Primeira dobra e controles acessíveis

- **WHEN** a mesma Carteira e o mesmo Plano da inspeção são exibidos em Chromium a 390 × 844 px
- **THEN** a primeira linha da Carteira começa até 330 px no estado equivalente à base e o primeiro objetivo em repouso mostra descrição e estado na primeira dobra. Havendo reconciliação, identidade e recuperação obrigatória aparecem antes de nova escrita. A matriz de 320, 390, 768, 1024 e 1440 px, nomes longos e zoom de 200% confirma área ativa legível, sem rolagem horizontal do documento ou controles cobertos. Nas 35 combinações dessas larguras com Central, Carteira, Ficha, Meu acompanhamento, Meu turno, Configuração e Equipe, as capturas mostram cartões de borda fina e quente, separadores horizontais suaves quando ajudam a leitura e composição de cabeçalho, lateral e abas por espaço, alinhamento e preenchimento. A aba ativa segue identificável pelo preenchimento e peso ou ícone, e os campos e indicadores de foco permanecem visíveis.

#### Scenario: SC-VIS-028-B — Latência e falha controladas

- **WHEN** os percursos locais são repetidos com 0, 300 e 1.200 ms de atraso por chamada e uma dependência secundária é atrasada isoladamente ou falha
- **THEN** mede-se primeira pintura, confirmação de sessão, primeiro quadro útil, primeira ação disponível, deslocamento de layout e chamadas por rota. O ambiente controlado tem como metas feedback visual em até 100 ms após interação, moldura útil ou espera específica em até 400 ms desde a abertura e primeira linha acionável em até 100 ms após resposta autorizada da Carteira, mesmo com capacidade pendente. Medições, desvios e causas são registrados, distinguindo latência de serviço, carregamento de módulo e apresentação.

#### Scenario: SC-VIS-028-C — Jornadas observadas e revisão visual

- **WHEN** perfis fictícios percorrem as tarefas representativas com as permissões correspondentes
- **THEN** registra-se conclusão, tempo, primeiro toque, desvios, compreensão e recuperação para Familiar ou cuidador, Profissional, Case Manager e Administrador, incluindo cenários sem vínculo e revogados. A comparação aplica SC-001, SC-002 e SC-010 conforme o método de cada critério e registra provas ausentes. O aceite visual compara as capturas na escala correspondente com R8 para Home, R2/R3 para acolhimento clínico, R4 para Carteira, R5 para Ficha, R7/R6 para Família em desktop/celular e R11/R13 para Turno. R9/R13 governam os recortes móveis correspondentes. Configuração e Equipe são comparadas aos módulos usados de R4/R11. O aceite exige correspondência de cor, proporção, ordem dos blocos, densidade, imagem, controles e seleção ao gabarito.

### Requirement: VIS-029 — Central de acolhimento apresenta contexto e trabalho do dia

Seu dia SHALL apresentar hero breve com imagem e saudação, indicadores operacionais autorizados, atalhos acionáveis e filas separadas por finalidade. Cada bloco SHALL indicar o estado de sua fonte e preservar as ações úteis durante falha independente.

#### Scenario: SC-VIS-029-A — Central em desktop e celular

- **WHEN** a equipe autorizada abre a Central de acolhimento em tela ampla ou estreita
- **THEN** vê a composição da Home de R8, com a foto fornecida da poltrona e a assinatura oficial da Francescato, indicadores do dia, atalhos existentes e filas de trabalho. Cores, posicionamento e proporção seguem os originais indicados. O celular usa a reorganização de R9/R13, com o primeiro conteúdo autorizado e acionável acima da navegação. Motivo, destino e responsável liberado ficam junto à fila correspondente.

#### Scenario: SC-VIS-029-B — Indicador com origem e escopo

- **WHEN** o sistema apresenta indicadores de pessoas acompanhadas, pendências, atendimento ou agenda do dia
- **THEN** cada valor identifica seu recorte e período pertinente. Um total global depende de resposta global autorizada, e um recorte paginado é apresentado com seu limite explícito. Contagem conhecida igual a zero, consulta em curso, falta de fonte e erro têm apresentações distintas. Compromissos e ações só figuram após confirmação do acesso e da origem.

#### Scenario: SC-VIS-029-C — Hero ou bloco auxiliar indisponível

- **WHEN** a imagem do hero falha ou uma consulta de KPI, agenda ou resumo permanece pendente
- **THEN** o hero reserva o mesmo espaço, usa o fundo do gabarito e mantém o texto e a composição funcionais. Filas e ações já autorizadas permanecem acionáveis e a falha ou espera é localizada. Uma negativa de acesso que invalida a área retira os dados da área.

#### Scenario: SC-VIS-029-D — Da ação rápida ao fluxo autorizado

- **WHEN** alguém da equipe escolhe na Home uma ação disponível no seu perfil, como agendar um compromisso, registrar evolução ou anexar documento
- **THEN** chega ao fluxo real correspondente, escolhendo a pessoa quando a operação exige um caso. A seção confirma o vínculo, a audiência e os requisitos da operação. A abertura da Home não consulta em lote os registros de cada pessoa. Uma conta de consulta não recebe uma ação de escrita indisponível e nenhum comando grava apenas por ser aberto.

#### Scenario: SC-VIS-029-E — Conteúdo disponível e lacunas da referência

- **WHEN** a referência mostra indicadores, próximos compromissos, lista de casos com andamento, destaques, metodologia e equipe
- **THEN** a Home apresenta o conteúdo existente para o perfil e uma ação utilizável para o caso ou a informação institucional pertinente. Escopo, período e significado correspondem à fonte. Recência, porcentagem de progresso, prioridade clínica, composição da equipe e passos do método exigem dados ou definições que os sustentem. O inventário registra as parcelas ausentes e seu encaminhamento.

### Requirement: VIS-030 — Carteira combina filtros, colunas e contexto secundário

A Carteira SHALL mostrar busca e filtros próximos dos resultados, lista ou tabela comparável e painel secundário com contexto oficial disponível. Em largura estreita, a lista SHALL manter nomes, estados e destinos legíveis, com contexto secundário reordenado ou aberto por controle identificado.

#### Scenario: SC-VIS-030-A — Composição comparativa e abertura da Ficha

- **WHEN** a pessoa abre a Carteira de R4 em desktop e repete a tarefa no celular com a organização móvel de R9/R13
- **THEN** encontra a ordem título e ação autorizada, busca e filtros, resultado, linhas e painel secundário. Em tela ampla, colunas alinham os atributos autorizados e o painel contextual usa sua própria faixa quando a largura comporta. Em tela estreita, linha rotulada oferece o mesmo acesso à Ficha, e o complemento fica sob controle nomeado ou em seguida à lista. O primeiro registro autorizado segue encontrável na primeira dobra do cenário de referência.

#### Scenario: SC-VIS-030-B — Recorte, painel vazio e retorno

- **WHEN** a pessoa muda filtro ou página, volta da Ficha ou perde acesso ao conteúdo secundário
- **THEN** resultados e contagem anunciam seu escopo, a posição de busca e página é recuperada dentro da sessão válida e o painel mostra apenas contexto de origem autorizada. Sem conteúdo elegível, o painel libera largura ou apresenta recuperação quando pertinente.

### Requirement: VIS-031 — Visão da Ficha reúne resumo e próximos passos

A Visão do caso SHALL combinar identidade única, resumo autorizado, linha do tempo, plano, equipe ou rede, documentos e próximos passos. A composição SHALL usar hierarquia de leitura por tarefa e mostrar cada bloco conforme disponibilidade, audiência e acesso confirmados.

#### Scenario: SC-VIS-031-A — Ficha de trabalho em duas larguras

- **WHEN** integrante da equipe abre a Visão de um caso com fontes preenchidas
- **THEN** a composição de R5 reúne identidade e ação pertinente, resumo do cuidado, linha do tempo e blocos de plano, equipe, documentos e próximos passos. Em tela ampla, o contexto secundário usa coluna de apoio, e no celular o resumo e o próximo passo autorizado antecedem detalhes conforme R9/R13. Cada item aponta para a seção ou recurso existente quando houver endereço autorizado.

#### Scenario: SC-VIS-031-B — Lacunas, audiência e compromisso clínico

- **WHEN** a linha do tempo, o plano, a equipe ou um documento tem acesso parcial, dado ausente ou serviço indisponível
- **THEN** o bloco aplica o estado permitido à sua fonte, com recusa neutra onde a existência do conteúdo for protegida. Uma fonte disponível permanece legível quando outra falha. Próximos passos provêm de tarefas, revisões ou orientações vigentes, preservando autoria, estado e alcance. Medidas, classificações, prazos clínicos ou consentimentos vistos nas referências dependem das respectivas capacidades confirmadas.

### Requirement: VIS-032 — Meu acompanhamento apresenta identidade e último compartilhamento

Meu acompanhamento SHALL reunir acolhimento, identidade validada, último compartilhamento consultável, atalhos e compromissos elegíveis. As regiões SHALL refletir as fontes e audiências liberadas à própria pessoa no caso, com a mesma composição reconhecível em celular e desktop.

#### Scenario: SC-VIS-032-A — Portal familiar e adição de relato

- **WHEN** Familiar ou cuidador abre um caso autorizado com conteúdo realmente compartilhado
- **THEN** a composição de R7 no desktop e de R6 no celular mostra acolhimento e identificação do caso, último compartilhamento dentro do universo consultado e atalhos para Diário, Plano, Documentos ou outros destinos liberados. Compromissos aparecem somente com fonte consultável nessa audiência. A leitura e o relato por texto são alcançáveis no celular e o desktop dá espaço adicional ao conteúdo sem repetir identificação.

#### Scenario: SC-VIS-032-B — Sem compartilhamento ou vínculo e com acesso revogado

- **WHEN** há zero ou vários vínculos, leitura de compartilhamentos sem itens, fonte de compromissos pendente ou revogação do caso
- **THEN** o portal orienta liberação, seleção de caso ou estado adequado da fonte, conforme o que já se confirmou. O último compartilhamento é apresentado com fonte e escopo, sem supor ordenação global entre fontes independentes. Informações de caso e ações desaparecem ao perder autorização.

#### Scenario: SC-VIS-032-C — Atualizações e resumo familiar sob flag

- **WHEN** o portal está habilitado e o familiar seleciona um caso com vínculo vigente
- **THEN** o portal mostra uma página de publicações autorizadas conforme o [ADR do Portal da família](../../adr-portal-da-familia.md). A data da versão vigente ordena os itens exibidos. Cada item oferece acesso à fonte publicada. A consulta preserva a leitura do Diário, e a marca explícita de visto vale para aquele familiar e caso. O resumo de objetivos publicados carrega separadamente, com o escopo informado pela fonte. A região de equipe fica vazia até existir publicação autorizada. Flag desligada e perda do vínculo bloqueiam o feed e a marca.

#### Scenario: SC-VIS-032-D — Identidade, agenda, turno e mensagens publicados

- **WHEN** a sessão dedicada ou gerenciada confirma vínculo familiar vigente em R6/R7
- **THEN** o cartão usa fotografia autorizada ou as iniciais e apresenta somente etiquetas publicadas. Quando publicada, a idade deriva do nascimento cadastrado sem divulgar a data. Agenda mostra os próximos compromissos explicitamente publicados para o caso, e o atalho abre a lista correspondente. A prévia de último turno mostra profissional, instante e observações da versão familiar, conforme a autorização do registro de turno. Mensagens resume o item mais recente entre o último recado publicado e o último retorno ao relato do próprio familiar. Para o retorno, mostra um trecho autorizado e abre o Diário na entrada correspondente. Também abre as publicações e o histórico do Diário. Falar com a equipe e o Diário continuam disponíveis quando a leitura da agenda falha. Falar com a equipe abre um novo relato com a solicitação de retorno da coordenação inicialmente marcada, sujeita à confirmação do familiar.

#### Scenario: SC-VIS-032-E — Publicação deliberada e retirada de acesso

- **WHEN** a equipe prepara foto, etiquetas, compromissos ou recados, a publicação é retirada ou uma sessão ou vínculo deixa de valer
- **THEN** Somente o Administrador publica, altera ou retira a identidade (fotografia e etiquetas). Administrador e profissional com vínculo vigente podem publicar compromissos e recados. A visibilidade exige escolha explícita e inicia fechada. A gravação e a retirada são auditadas por publicação e versão, sem conteúdo. Cada gravação confere a versão esperada, e o conflito informa a versão vigente somente a quem tem alçada sobre a publicação. O reenvio do mesmo comando devolve o recibo sem reaplicar conteúdo retirado ou editado depois. O acesso familiar exige sessão e vínculo vigentes e filtra tanto a audiência do caso como o destinatário de um retorno do Diário. Casos anteriores sem dado publicado continuam acessíveis, com estados vazios e iniciais. Com o portal desligado, conserva-se o percurso familiar anterior, e um endereço salvo de Falar com a equipe abre o Diário sem a solicitação pré-marcada.

### Requirement: VIS-033 — Meu turno combina horas confirmadas e registro pertinente

Meu turno SHALL apresentar identidade do caso, estado e horas disponíveis do turno autorizado, registro pertinente e acesso à passagem. A composição SHALL priorizar o trabalho corrente em tela estreita e manter revisão, confirmação e alçadas dos fluxos vigentes.

#### Scenario: SC-VIS-033-A — Acompanhar horas e registrar em turno autorizado

- **WHEN** Profissional abre turno próprio autorizado, com marca temporal confirmada, e inicia um registro disponível
- **THEN** a composição de R11/R13 mostra o contexto e estado do turno, início e encerramento confirmados quando existentes, duração somente quando derivável com referência temporal verificável, e ações junto a registros, passagem ou encerramento liberados. A organização móvel segue os recortes de R9/R13 para preservar ordem, compreensão e acesso ao comando principal.

#### Scenario: SC-VIS-033-B — Horas ausentes e escrita em recuperação

- **WHEN** a leitura falha, não existe turno aberto, a confirmação de abertura ou encerramento é incerta ou o acesso foi revogado
- **THEN** o painel distingue ausência confirmada, indisponibilidade, recuperação obrigatória e perda de autorização. Horas confirmadas seguem os dados vigentes e desaparecem ao perder o acesso. Localização declarada, tempo de trabalho, ponto, repasse e ações clínicas conservam os respectivos significados e permissões de FR-055 a FR-067 e FR-070.

#### Scenario: SC-VIS-033-C — Registro de atividade com compartilhamento explícito

- **WHEN** o profissional titular e vinculado salva o registro de seu turno aberto
- **THEN** o sistema persiste um tipo de atividade do inventário R11/R13, a descrição e a escolha “Compartilhar com a família”. A escolha começa desligada, inclusive para turnos legados. Após resposta incerta, o reenvio repete o mesmo comando. Atualizar ou retornar relê a versão salva e sua audiência, com rascunho preservado para revisão de concorrência. Alterar uma descrição publicada exige novo opt-in para publicar a versão editada. A família continua vendo a versão anterior até o salvamento. A síntese da passagem conserva sua própria audiência.

#### Scenario: SC-VIS-033-D — Ler o último turno compartilhado do caso

- **WHEN** uma sessão familiar dedicada ou gerenciada solicita o último turno compartilhado de um caso com vínculo vigente
- **THEN** a leitura do Supabase devolve, no máximo, o profissional, o instante oficial de abertura e a descrição do registro explicitamente compartilhado no turno mais recente. Sem registro elegível o resultado é vazio. A leitura exige a rota atestada da Edge. A revogação da sessão retorna 401. Com sessão vigente, a revogação do vínculo do caso retorna 403, inclusive quando era o único vínculo da sessão dedicada. O tipo de atividade, a síntese de passagem e as descrições com a chave desligada ficam fora da projeção.

### Requirement: VIS-034 — Preencher Gestão de Casos com medidas e motivos autorizados

O sistema SHALL aplicar a composição R4 ao conteúdo da carteira definido no [inventário](../../inventario-de-informacoes.md). A consulta dos indicadores SHALL agregar no servidor, em um único consumo da interface, apenas o conjunto completo permitido à sessão e a cada fonte. O servidor SHALL omitir medidas sem alçada. O painel SHALL explicitar escopo e período.

#### Scenario: SC-VIS-034-A — Carteira completa, período e retorno distinto

- **WHEN** a carteira tem duas páginas, uma pessoa tem dois encaminhamentos em retorno pendente, outro encaminhamento já saiu dessa etapa e dois cadastros caem em lados opostos da virada semanal
- **THEN** o cartão de retornos conta cada caso elegível uma vez considerando a etapa vigente, o cartão semanal conta a criação no período civil documentado e os totais permanecem os mesmos ao buscar na página ou trocar o filtro da lista. O gráfico administrativo inclui as situações a completar e a soma das categorias corresponde à carteira autorizada inteira.

#### Scenario: SC-VIS-034-B — Indicador restrito e negativa direta

- **WHEN** Administrador, Profissional vinculado, Case Manager e Familiar pedem o resumo diretamente, inclusive após revogação do vínculo ou mudança de conta
- **THEN** a resposta aplica no servidor e no banco o escopo da carteira e de cada fonte. O Administrador pode receber situação e distribuição. Profissional e Case Manager veem o total de seus casos elegíveis. Familiar não recebe o resumo da equipe. Caso inacessível não altera os números visíveis. Zero só aparece para medida autorizada com leitura completa confirmada.

#### Scenario: SC-VIS-034-C — Tabela real com agenda independente

- **WHEN** a coordenação abre Casos com imagem indisponível, agenda desconectada e lista autorizada
- **THEN** já consegue identificar a pessoa por nome ou preferência, ler o motivo de atenção e abrir a ficha. Responsável e situação seguem a projeção administrativa. A tabela recolhe campos sem fonte, como próxima tarefa e última atualização, e mantém a busca rotulada com o alcance da página. O painel de agenda trata o seu próprio estado.

### Requirement: VIS-035 — Antecipar a próxima navegação sem expor dados de outra audiência

O sistema SHALL distinguir pré-carga de módulo estático e leitura de dados protegidos. SHALL antecipar o destino provável no fluxo Home–Casos quando houver intenção navegável e autorização vigente, conforme o [contrato de consumo](../../consumo-e-desempenho.md). Consulta antecipada e navegação efetiva SHALL compartilhar chave, transporte em andamento e regras de revalidação do projeto.

#### Scenario: SC-VIS-035-A — Entrada fria e região lenta

- **WHEN** a aplicação abre com sessão por confirmar e um painel auxiliar recebe atraso artificial de 1.200 ms ou falha
- **THEN** a primeira pintura contém apenas estrutura pública. Assim que a sessão e a leitura primária autorizadas terminam, a primeira linha ou fila oferece sua ação antes da resposta auxiliar. Falha de rede provoca recuperação local. Negativa de acesso limpa o escopo atingido.

#### Scenario: SC-VIS-035-B — Intenção, clique e retorno quente

- **WHEN** com sessão vigente a pessoa foca o atalho de Casos na Home e navega enquanto a primeira página autorizada está em voo
- **THEN** o clique aproveita a mesma leitura, com uma chamada de dados por chave simultânea. Um toque direto também funciona sem evento de hover. Na volta da ficha, a pessoa recupera filtros, posição e foco quando o escopo continua válido. Uma exigência de revalidação volta a proteger o conteúdo antes de exibi-lo.

#### Scenario: SC-VIS-035-C — Resposta tardia e invalidação

- **WHEN** a pessoa troca de sessão, perde vínculo, muda de caso ou altera rapidamente os filtros durante uma leitura, ou uma escrita confirmada afeta a lista e o resumo
- **THEN** dados tardios nunca ocupam outra sessão, rota ou recorte. A interface remove acesso revogado, invalida chaves afetadas e atualiza as regiões independentes conforme sua autorização. O pré-carregamento não grava conteúdo pessoal em armazenamento persistente.

#### Scenario: SC-VIS-035-D — Custo limitado e comparação reproduzível

- **WHEN** a equipe compara a mesma jornada fria e quente com 0, 300 e 1.200 ms de latência simulada, inclusive desistência da navegação antecipada
- **THEN** registra chamadas por chave, bytes, primeiro quadro útil e primeira ação. Abrir a carteira não gera leitura de uma ficha por pessoa, varredura de páginas para contar, pré-carga de documentos ou consulta de agenda sem consumidor. No cenário auxiliar lento, a captura mostra a linha acionável enquanto o painel ainda aguarda.

### Requirement: VIS-036 — Consultar a Agenda da operação

A equipe SHALL encontrar a Agenda pelo endereço e pela navegação, consultar Dia, Semana ou Lista, filtrar por caso e profissional, e abrir a Ficha pelos itens. Em tela estreita a apresentação semanal SHALL ser uma lista por data. Cada item SHALL identificar pessoa, profissional, horário e origem operacional (turno previsto, aberto ou encerrado).

#### Scenario: SC-VIS-036-A — Consultar a escala e os turnos

- **WHEN** a administradora ativa abre uma semana com turnos em dois casos
- **THEN** ambos aparecem e podem ser filtrados, e uma semana sem dados tem estado vazio distinto da falha de leitura.

#### Scenario: SC-VIS-036-B — Restringir a Agenda à equipe autorizada

- **WHEN** um profissional consulta a Agenda antes e depois de perder o vínculo com um caso
- **THEN** a próxima leitura deixa de mostrar esse caso, inclusive por filtro direto, que recebe recusa. A habilitação financeira segue o mesmo vínculo. A família não pode consultar a Agenda da operação.

#### Scenario: SC-VIS-036-C — Situar plantões abertos que cruzam datas

- **WHEN** um turno continua aberto na leitura
- **THEN** a Semana o mostra nos dias cruzados entre a abertura e a leitura. A partir de 24 horas em aberto, o cartão mostra o tempo decorrido e pede verificação, sem projeção para datas futuras.

### Requirement: VIS-037 — Consulta administrativa auditada na Ficha

A Ficha SHALL permitir à Administradora admitida consultar a versão atual da Anamnese, escala de turnos, pendências escritas do plantão e catálogo de execução de qualquer caso. O servidor SHALL conferir a sessão e o banco SHALL confirmar perfil e operação e auditar cada leitura permitida, com ator, instante, caso e seção.

#### Scenario: SC-VIS-037-A — Consulta administrativa sem vínculo

- **WHEN** a Administradora sem vínculo abre uma dessas seções de um caso existente
- **THEN** a consulta mostra os dados autorizados ou o estado vazio. O retorno válido tem um evento de auditoria correspondente. As permissões de escrita continuam sujeitas às condições anteriores.

#### Scenario: SC-VIS-037-B — Acesso negado fora da alçada

- **WHEN** um profissional sem vínculo vigente tenta consultar essas seções ou a Administradora sem vínculo tenta gravar onde o vínculo é obrigatório
- **THEN** a operação é negada. Uma consulta direta às tabelas, sem passar pelas RPCs atestadas, não obtém o conteúdo.

### Requirement: VIS-038 — Lateral por perfil com destinos próprios

Cada item da lateral e da gaveta “Mais” SHALL levar a uma tela própria, distinta da tela de outro item. Atalhos que abrem a lista “Escolher caso para…” SHALL ficar fora da lateral, da gaveta e de Seu dia; as ações de caso ficam no cabeçalho da Ficha. A busca do topo SHALL encontrar pessoas da carteira já autorizada, sem contrato novo. Endereço de seção da Ficha fora do acesso da conta SHALL anunciar “Você não tem acesso a esta seção.” em vez de voltar em silêncio. O perfil de conta `financeiro` SHALL receber somente destinos financeiros (as abas da fatia 7), além da ajuda institucional (Como funciona), sem busca de pessoas nem seções de caso.

#### Scenario: SC-VIS-038-A — Nenhum item repete a tela de outro

- **WHEN** cada perfil (Administradora, Case Manager, Financeiro, Profissional e Família) aciona cada item da lateral a 1440 e a 390 px
- **THEN** nenhum item abre a mesma tela de outro, nenhum leva a `#carteira/<atalho>`, e só o item da tela atual pode não mudar nada.

#### Scenario: SC-VIS-038-B — Seção negada é anunciada

- **WHEN** um profissional abre por endereço uma seção que a Ficha não oferece a ele, como Cadastro
- **THEN** ao abrir a Ficha pelo endereço, ela mostra a Visão e anuncia a recusa numa região viva; com a Ficha já aberta, permanece na seção atual (preservando o que estiver em edição) e anuncia a mesma recusa. Um endereço desconhecido não anuncia recusa, e escolher outra seção retira o aviso.

### Requirement: VIS-039 — Movimento ampliado e ilustração no vazio (reabre VIS-013 em 05/12/2026)

O dono reabriu o vocabulário fechado de `refinamento-visual-ffcmapp` (VIS-013) para dar mais presença à interface. Passam a ser permitidos, e só eles: (1) a transição nativa entre Home, Casos e Ficha (View Transitions) em navegação pedida pela pessoa; (2) a contagem de 500 ms de um indicador inteiro na primeira exibição; (3) o cartão de ação que sobe 2 px com sombra suave no hover e no foco por teclado; (4) a entrada em sequência de até cinco blocos, 60 ms entre eles, no Portal da família e na Central; (5) um ramo de oliveira decorativo no estado vazio; (6) a confirmação “Salvo.” com filete oliva. Valem as mesmas durações e curvas. Continuam proibidos: animar mensagem de erro, retirar conteúdo protegido com transição, contar valor monetário, laço além da espera, parallax, brilho, celebração e revelação por rolagem. Com `prefers-reduced-motion`, nada disso se move: o número já aparece final, o cartão não sobe, a transição não abre e a entrada é seca. A ilustração é decorativa (`aria-hidden`), sem rede e sem peso de biblioteca. Custo somado: até ~100 ms de CPU, sem piorar o LCP de forma visível, medido antes e depois com `scripts/prova-celular/medir-lcp-inp.mjs`.

#### Scenario: SC-VIS-039-A — Troca de tela orientada e encerrada ao sair
- **WHEN** a pessoa abre uma ficha e volta, e depois a sessão termina durante uma transição
- **THEN** cada navegação abre uma transição que termina e deixa tela, endereço e foco iguais aos da troca seca, e o fim da sessão descarta a imagem da tela anterior no ato

#### Scenario: SC-VIS-039-B — Contagem só na primeira exibição
- **WHEN** a Central mostra seus indicadores pela primeira vez na página e depois atualiza ou reabre a tela
- **THEN** só a primeira exibição conta de zero ao valor, o valor final é o do servidor e a atualização muda o número sem animar

#### Scenario: SC-VIS-039-C — Movimento reduzido desliga tudo
- **WHEN** o sistema da pessoa indica movimento reduzido
- **THEN** o número aparece final no primeiro quadro, o cartão não sobe, nenhuma transição abre e a entrada em sequência não anima
