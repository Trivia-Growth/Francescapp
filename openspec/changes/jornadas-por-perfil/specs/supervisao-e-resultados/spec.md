# Spec Delta

## Purpose

Completar o ciclo de case management (triagem, avaliação, estratificação, plano, coordenação, seguimento, transição e avaliação de resultados) com o que o benchmark de 05/12/2026 mostrou faltar. São eles: supervisão de carga, retorno à família, registro de contato, metas medidas, complexidade do caso, modelos de plano, transições de cuidado, consentimentos, instrumentos e painel de resultados.

Nada aqui reabre as decisões de 04/12/2026 (`design.md`). A regra de atenção (FR-100) e seus motivos continuam como estão: os indicadores novos aparecem ao lado deles, sem criar motivo. A Central continua sem financeiro, e a família continua sem financeiro e sem canal externo. Toda leitura e escrita é autorizada no servidor e no banco. Escalas e níveis são registros operacionais da equipe, não avaliação clínica automática.

[Benchmark e fontes](../../../../../docs/processo/benchmark-case-management-05-12-2026.md)

## ADDED Requirements

### Requirement: FR-114 — Carga da carteira por Case Manager na Central

**Fase de origem**: Evolução.

A Central da Administradora SHALL mostrar, no bloco de operação, uma linha por Case Manager com os casos ativos em que é responsável vigente, quantos pedem atenção (FR-100) e quantas pendências vencidas somam, mais uma linha para casos sem responsável. O cálculo SHALL ser no servidor, só para a Administradora, sem nome de paciente, conteúdo clínico ou valor financeiro. Com FR-118, a linha SHALL mostrar a carga ponderada.

#### Scenario: Carga por responsável
- **WHEN** a Administradora abre a Central com dois CMs fictícios, um com 3 casos (1 em atenção) e outro com 1 caso, mais 1 caso ativo sem responsável
- **THEN** a Central mostra as duas linhas com 3/1 e 1/0, mais a linha "sem responsável" com 1, e tocar numa linha abre a carteira filtrada por aquele responsável

#### Scenario: Só a Administradora lê a carga
- **WHEN** um Case Manager, um Profissional ou o Financeiro chama a leitura de indicadores, inclusive direto pela API
- **THEN** a leitura é recusada, nenhuma contagem é revelada e a recusa é auditada

#### Scenario: Caso encerrado não conta
- **WHEN** um caso do CM passa a encerrado ou transferido
- **THEN** ele deixa de contar na carga desse CM na leitura seguinte

### Requirement: FR-115 — Retorno à família na Central

**Fase de origem**: Evolução.

O bloco de operação da Central SHALL mostrar quantos relatos familiares aguardam retorno, com a data do mais antigo, e o tempo mediano de retorno nos últimos 30 dias. As duas medidas SHALL usar a definição de "família sem retorno" de FR-100. O cálculo SHALL ser no servidor, só para a Administradora, e NÃO SHALL expor conteúdo de relato ou evolução.

#### Scenario: Mediana de retorno
- **WHEN** nos últimos 30 dias houve três relatos com retorno solicitado, respondidos em 1, 2 e 5 dias
- **THEN** a Central mostra mediana de 2 dias e zero aguardando, se não houver outro relato pendente

#### Scenario: Sem dado suficiente
- **WHEN** não houve relato com retorno solicitado nos últimos 30 dias
- **THEN** a Central informa "sem relatos no período", sem mostrar zero como se fosse tempo medido

#### Scenario: Conteúdo não vaza
- **WHEN** a resposta da rota de indicadores é inspecionada
- **THEN** ela contém só contagens, datas e duração, sem texto de relato, evolução ou identificador de registro

### Requirement: FR-116 — Registro de contato de coordenação

**Fase de origem**: Evolução.

O Case Manager e os profissionais com vínculo vigente SHALL registrar um contato de coordenação no caso, com quando, com quem, meio e resumo obrigatórios, e duração e próximo passo opcionais. O próximo passo SHALL poder virar tarefa (FR-017) na mesma ação. O contato SHALL ser um modelo do registro rápido (FR-108), gravado no registro versionado do Diário com audiência equipe por padrão, e SHALL contar como registro da equipe em FR-100.

#### Scenario: Contato com próximo passo vira tarefa
- **WHEN** o CM registra uma ligação com a escola, com o próximo passo "enviar relatório" para si em 3 dias
- **THEN** o contato aparece na linha do tempo do caso e uma tarefa é criada com responsável e prazo, ligada ao contato

#### Scenario: Contato conta como registro da equipe
- **WHEN** um caso estava em atenção por "sem registro" e o CM registra um contato de coordenação
- **THEN** o motivo "sem registro" deixa de aparecer na leitura seguinte

#### Scenario: Sem vínculo não registra
- **WHEN** um profissional sem vínculo vigente tenta registrar contato no caso, inclusive pela API
- **THEN** o registro é recusado no servidor e no banco

#### Scenario: Família não vê contato interno
- **WHEN** um contato tem audiência equipe
- **THEN** ele não aparece no Portal da família nem entra no pacote do relatório mensal (FR-109)

### Requirement: FR-117 — Objetivos mensuráveis com escala de progresso

**Fase de origem**: Evolução.

Cada objetivo do plano (FR-015) SHALL ter a situação inicial (obrigatória, FR-015), que é o ponto de partida da medida, e SHALL poder ter resultado esperado e prazo, opcionais; o indicador observável é o campo obrigatório "Como observar o progresso". Por decisão do dono (07/12/2026), a antiga "linha de base" opcional foi juntada à situação inicial: objetivos já gravados com os dois mostram `situação inicial · Linha de base: linha de base`, sem perda de texto nem reescrita de versões. Na revisão (FR-107), quem revisa SHALL poder registrar o grau de alcance de −2 (muito abaixo do esperado) a +2 (muito acima), com observação. O histórico por objetivo SHALL ficar visível no tempo. A família SHALL ver só objetivos e níveis publicados à sua audiência.

#### Scenario: Revisão registra o nível
- **WHEN** o CM revisa um objetivo com situação inicial "sai de casa 0 vezes por semana" e resultado esperado "2 vezes por semana até março", e registra +1
- **THEN** o objetivo guarda o nível com data, autor e observação, e o histórico mostra a sequência de revisões

#### Scenario: Objetivo sem medida continua válido
- **WHEN** um objetivo é salvo sem resultado esperado, prazo nem nível
- **THEN** o plano é salvo normalmente e o objetivo aparece como "sem medida definida"

#### Scenario: Objetivo antigo com linha de base
- **WHEN** um objetivo foi gravado antes de 07/12/2026 com situação inicial "Não sai sem a família" e linha de base "0 vezes por semana"
- **THEN** a equipe, a família (se publicado), o painel de progresso e o PDF mostram a situação inicial "Não sai sem a família · Linha de base: 0 vezes por semana", sem campo "Linha de base" separado, e a versão gravada não é alterada

#### Scenario: Família vê só o publicado
- **WHEN** um objetivo tem audiência equipe e outro está publicado à família
- **THEN** o Portal mostra só o publicado, com o último nível publicado

#### Scenario: Sem acesso ao plano não registra nível
- **WHEN** um profissional sem acesso ao plano tenta registrar nível, inclusive pela API
- **THEN** a gravação é recusada no servidor e no banco

### Requirement: FR-118 — Complexidade operacional do caso

**Fase de origem**: Evolução.

O Case Manager responsável e a Administradora SHALL classificar cada caso ativo como de complexidade baixa, moderada ou intensiva, com justificativa, em registro versionado. A complexidade é critério operacional de intensidade e distribuição: NÃO SHALL ser apresentada como avaliação clínica nem aparecer para a família. Os pesos (padrão 1, 2 e 3) SHALL ser configuráveis pela Administradora e alimentar a carga ponderada de FR-114.

#### Scenario: CM classifica e a carga pondera
- **WHEN** o CM responsável marca um caso como intensivo, com justificativa
- **THEN** a classificação fica versionada e a carga ponderada desse CM na Central sobe de acordo com o peso configurado

#### Scenario: Caso ativo sem classificação mantém o nível vazio
- **WHEN** a Administradora altera o peso de Baixa e há casos ativos sem classificação
- **THEN** a Central mostra os pesos vigentes e recalcula a carga com o novo peso sem gravar uma classificação, e a Gestão do caso mostra “Sem classificação”

#### Scenario: Acesso auditado da Administradora a qualquer caso ativo
- **WHEN** a Administradora consulta e classifica um caso ativo sem vínculo
- **THEN** ela pode ler e gravar a justificativa, e ambas as ações são auditadas

#### Scenario: CM de outro caso é negado
- **WHEN** um CM que não é responsável vigente nem substituto tenta classificar o caso, inclusive pela API
- **THEN** a gravação é recusada

#### Scenario: Família não vê a complexidade
- **WHEN** a família abre o Portal ou chama as rotas familiares
- **THEN** nenhuma informação de complexidade é exibida ou devolvida

### Requirement: FR-119 — Modelos de plano por programa

**Fase de origem**: Evolução.

A Administradora SHALL manter uma biblioteca de modelos de plano por programa, com objetivos e tarefas sugeridos e editáveis. O Case Manager SHALL aplicar um modelo a um caso, gerando um rascunho que ele edita antes de salvar, sem sobrescrever objetivos existentes. O conteúdo clínico de cada modelo SHALL ser validado pela equipe antes do uso com dados reais.

#### Scenario: Aplicar modelo gera rascunho
- **WHEN** o CM aplica o modelo "Acompanhamento de idoso com demência" a um caso com um objetivo existente
- **THEN** os objetivos e tarefas sugeridos aparecem como rascunho para edição, e o objetivo existente permanece intacto

#### Scenario: Só a Administradora mantém a biblioteca
- **WHEN** um CM ou profissional tenta criar ou alterar um modelo, inclusive pela API
- **THEN** a gravação é recusada; a leitura dos modelos continua permitida à equipe admitida

### Requirement: FR-120 — Transição de cuidado com seguimento

**Fase de origem**: Evolução.

O Case Manager SHALL registrar transições de cuidado (internação, alta, mudança de residência, troca de cuidador principal ou de Case Manager), com data e um checklist de quatro itens: medicação conferida, registro pessoal atualizado, seguimento marcado e sinais de alerta orientados. A transição SHALL gerar tarefas de seguimento em 3 e 30 dias, que alimentam "pendência vencida" (FR-100). O produto NÃO SHALL sugerir conduta clínica.

#### Scenario: Alta gera seguimentos
- **WHEN** o CM registra uma alta hospitalar em 10/03
- **THEN** o caso ganha tarefas de seguimento com prazo em 13/03 e 09/04, e a transição aparece na linha do tempo

#### Scenario: Seguimento vencido pede atenção
- **WHEN** a tarefa de 3 dias não é concluída até o prazo
- **THEN** o caso aparece na Central com o motivo "pendência vencida", sem criar motivo novo

#### Scenario: Sem vínculo não registra transição
- **WHEN** um profissional sem vínculo vigente tenta registrar a transição, inclusive pela API
- **THEN** a gravação é recusada

### Requirement: FR-121 — Registro de consentimentos e termos por caso

**Fase de origem**: Evolução.

O caso SHALL ter um registro versionado de termos e consentimentos, com tipo de um catálogo administrável, versão do termo, quem consentiu (titular ou responsável legal), data, validade opcional e anexo. A revogação SHALL valer para o futuro e preservar o histórico. A Central SHALL contar os casos ativos sem termo obrigatório, como indicador. Catálogo, obrigatórios e efeitos dependem de validação jurídica antes de dados reais.

#### Scenario: Revogação vale para o futuro
- **WHEN** a responsável legal revoga o termo de uso de imagem
- **THEN** o termo fica marcado como revogado, com data e autor do registro, o histórico permanece e o caso aparece sem esse termo vigente

#### Scenario: Caso sem termo obrigatório no indicador
- **WHEN** o catálogo marca "contrato de acompanhamento" como obrigatório e um caso ativo não o tem vigente
- **THEN** a Central conta esse caso no indicador "sem termo obrigatório"

#### Scenario: Acesso ao registro de termos
- **WHEN** um profissional sem vínculo, o Financeiro ou a família de outro caso tentam ler os termos do caso, inclusive pela API
- **THEN** a leitura é recusada; a família do caso lê somente os termos em que ela é a parte que consentiu

### Requirement: FR-122 — Instrumentos padronizados escolhidos pela equipe

**Fase de origem**: Evolução.

Este requisito realiza FR-045. A Administradora SHALL manter um catálogo de instrumentos escolhidos pela equipe, com versão, itens, pontuação, faixas de interpretação, quem aplica e licença. Profissionais autorizados SHALL aplicar o instrumento ao caso, com pontuação calculada no servidor. O histórico SHALL comparar só a mesma versão. O instrumento privativo SHALL ficar restrito à profissão, e a ativação SHALL exigir licença registrada.

#### Scenario: Pontuação no servidor
- **WHEN** o profissional autorizado aplica um instrumento fictício de 4 itens
- **THEN** a pontuação é calculada no servidor, a faixa é exibida e o histórico do caso mostra a aplicação

#### Scenario: Versões diferentes não se comparam
- **WHEN** o caso tem aplicações das versões 1 e 2 do mesmo instrumento
- **THEN** o gráfico de evolução não junta as duas versões numa mesma série

#### Scenario: Instrumento sem licença não é ativado
- **WHEN** a Administradora tenta ativar um instrumento sem a licença registrada
- **THEN** a ativação é recusada

### Requirement: FR-123 — Painel de resultados por caso e por carteira

**Fase de origem**: Evolução.

A Administradora SHALL ver um painel de resultados da operação, e o Case Manager o mesmo painel restrito aos seus casos. O painel reúne objetivos por situação, variação dos níveis de FR-117, revisões em dia, retorno à família e seguimentos de transição no prazo. Ele SHALL mostrar o número de casos de cada medida, NÃO SHALL se apresentar como prova de eficácia clínica e NÃO SHALL incluir valor financeiro.

#### Scenario: CM vê só a própria carteira
- **WHEN** o CM abre o painel
- **THEN** as medidas consideram apenas os casos de que é responsável vigente ou substituto, e a chamada pela API para outra carteira é recusada

#### Scenario: Amostra pequena sinalizada
- **WHEN** uma medida tem menos de 5 casos
- **THEN** o painel mostra o número de casos e a marca "amostra pequena", sem percentual isolado
