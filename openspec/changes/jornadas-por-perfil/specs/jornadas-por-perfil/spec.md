# Spec Delta

## Purpose

Dar a cada perfil (Administradora, Case Manager, Financeiro, Profissional e Família) uma primeira tela, uma primeira ação e um dia a dia com função real, conforme as decisões do solicitante de 04/12/2026. Cada leitura e escrita é autorizada no servidor e no banco, sem ampliar audiências.

## ADDED Requirements

### Requirement: FR-100 — Identificar casos que pedem atenção por regra operacional configurável

**Fase de origem**: Evolução.

O produto SHALL marcar um caso como "pede atenção" quando houver pendência vencida, plano com revisão vencida, relato da família sem retorno solicitado ou nenhum registro há X dias, com X configurável pela Administradora. Cada motivo SHALL vir com data de referência, calculado no servidor dentro do alcance de quem consulta, e NÃO SHALL ser apresentado como avaliação clínica.

#### Scenario: Caso sem registro além do limite pede atenção
- **WHEN** X está configurado em 7 e um caso fictício não tem registro há 8 dias
- **THEN** o caso aparece com o motivo "sem registro" e a data do último registro

#### Scenario: Alterar X muda a marcação
- **WHEN** a Administradora altera X para 10 e o mesmo caso está há 8 dias sem registro
- **THEN** o motivo "sem registro" deixa de aparecer na consulta seguinte

#### Scenario: Profissional não vê atenção de caso sem vínculo
- **WHEN** um profissional sem vínculo vigente consulta os motivos de atenção de um caso, inclusive pela API
- **THEN** a consulta é recusada e nenhum motivo é revelado

### Requirement: FR-101 — Central da Administradora com casos em atenção e indicadores de operação

**Fase de origem**: Evolução.

A primeira tela da Administradora SHALL apresentar os casos que pedem atenção, ordenados pela quantidade de motivos e pelo motivo mais antigo. Abaixo deles, SHALL apresentar somente indicadores de operação, como casos por situação ou etapa, turnos do dia e turnos não encerrados. Valores financeiros NÃO SHALL aparecer na Central. Cada bloco SHALL ter carregamento, vazio e erro independentes.

#### Scenario: Central mostra atenção e operação, sem financeiro
- **WHEN** a Administradora entra com casos fictícios em atenção e turnos no dia
- **THEN** a Central lista os casos com seus motivos e os indicadores de operação, e nenhum valor financeiro é exibido

#### Scenario: Falha de um bloco não apaga os demais
- **WHEN** a leitura dos indicadores falha e a de atenção responde
- **THEN** os casos em atenção continuam visíveis e o bloco de indicadores oferece nova tentativa

### Requirement: FR-102 — Carteira do Case Manager ordenada por atenção

**Fase de origem**: Evolução.

O Case Manager SHALL ter a visão "Meus casos", restrita aos casos em que é responsável vigente ou substituto temporário vigente, ordenada pela regra de FR-100. Os casos em que apenas atua SHALL ficar distinguidos dos casos sob sua responsabilidade.

#### Scenario: Casos do responsável aparecem primeiro por atenção
- **WHEN** um CM fictício responsável por dois casos, um com dois motivos e outro sem motivo, abre "Meus casos"
- **THEN** o caso com dois motivos aparece primeiro e o outro aparece depois, sem motivo

#### Scenario: Caso de outro responsável não entra em "Meus casos"
- **WHEN** o CM tem vínculo de atuação em um caso cujo responsável é outra pessoa
- **THEN** esse caso não aparece em "Meus casos" e permanece na carteira geral como caso em que atua

### Requirement: FR-103 — Gestão do caso pelo Case Manager responsável

**Fase de origem**: Evolução.

O Case Manager responsável vigente SHALL poder conceder e revogar o acesso da família, gerir os profissionais com vínculo ao caso e exportar o caso, apenas nos casos sob sua responsabilidade. A autorização SHALL ser conferida no banco a cada operação, com auditoria de autor, instante, caso e motivo.

#### Scenario: CM responsável concede acesso à família
- **WHEN** o CM responsável concede acesso de um familiar fictício ao próprio caso, com motivo
- **THEN** o acesso é criado e auditado com autor, instante, caso e motivo

#### Scenario: CM de outro caso é negado
- **WHEN** um CM tenta conceder acesso, alterar a equipe ou exportar um caso de que não é responsável, inclusive pela API
- **THEN** a operação é recusada, nada é alterado e a recusa é auditada

#### Scenario: Fim da responsabilidade encerra a alçada
- **WHEN** a responsabilidade do CM é transferida e ele tenta revogar um acesso no caso
- **THEN** a operação é recusada

#### Scenario: Exportar é só do CM responsável e da Administradora
- **WHEN** um profissional com vínculo vigente que não é o CM responsável vigente (titular ou substituto vigente), a Família ou o Financeiro tenta exportar o caso ou listar suas exportações, inclusive pela API
- **THEN** a operação é recusada, nada é gravado e a recusa é auditada; o CM responsável vigente com vínculo e a Administradora exportam (decisão do dono de 06/12/2026, que substitui a de 12/11/2026)

### Requirement: FR-104 — Compromissos do caso nascem no sistema

**Fase de origem**: Evolução.

O produto SHALL manter compromissos do caso versionados, com tipo, profissional, horário, local ou modalidade, audiência e situação. O Case Manager responsável e os profissionais com vínculo vigente SHALL criar e alterar. Colegas do caso SHALL ver só horário e tipo dos compromissos alheios. Compromissos de audiência familiar SHALL chegar à família sem publicação manual, e o Google, quando existir, SHALL ser só espelho.

#### Scenario: Profissional do caso cria compromisso
- **WHEN** um profissional com vínculo vigente cria um compromisso fictício no caso
- **THEN** o compromisso é persistido com autor, versão e instante do servidor, e aparece na agenda da operação

#### Scenario: Colega vê só horário e tipo
- **WHEN** outro profissional do mesmo caso consulta a agenda
- **THEN** vê início, fim e tipo do compromisso, sem local, participantes ou observações

#### Scenario: Sem vínculo não cria nem lê
- **WHEN** um profissional sem vínculo tenta criar ou ler compromissos do caso pela API
- **THEN** a operação é recusada e nenhum dado é revelado

#### Scenario: Compromisso só da equipe não chega à família
- **WHEN** um compromisso tem audiência "equipe"
- **THEN** ele não aparece no Portal da família nem na consulta familiar direta

### Requirement: FR-105 — Família pede remarcação com antecedência mínima de 24 horas

**Fase de origem**: Evolução.

O familiar com acesso vigente SHALL poder pedir a remarcação de um compromisso visível a ele, com motivo e sugestão opcional, somente quando faltarem 24 horas ou mais para o início. O Case Manager responsável SHALL aceitar, gerando nova versão do compromisso, ou recusar com motivo. Cada desfecho SHALL gerar aviso à família. Se o compromisso começar com o pedido ainda aberto, o pedido SHALL expirar sem resposta (decisão do dono de 07/12/2026): só quem pediu, com acesso vigente, SHALL receber o aviso "Seu pedido de remarcação expirou sem resposta" no aplicativo e no aparelho, sem nome nem conteúdo, e quem gere o caso SHALL ver os pedidos expirados sem resposta nos últimos 7 dias na fila de remarcações, sem aviso extra.

#### Scenario: Pedido dentro do prazo é registrado
- **WHEN** o familiar pede remarcação de um compromisso que começa em 48 horas
- **THEN** o pedido fica aberto para o CM, com motivo e sugestão

#### Scenario: Pedido com menos de 24 horas é recusado
- **WHEN** o familiar pede remarcação de um compromisso que começa em 20 horas, inclusive pela API
- **THEN** o pedido é recusado no servidor e a mensagem orienta falar com a equipe pelo Diário

#### Scenario: Aceite gera nova versão e aviso
- **WHEN** o CM aceita o pedido com novo horário
- **THEN** o compromisso recebe nova versão, a anterior permanece consultável e a família recebe aviso de compromisso alterado

#### Scenario: Pedido sem resposta expira e avisa só quem pediu
- **WHEN** o compromisso começa com o pedido de remarcação ainda aberto
- **THEN** o pedido expira sem resposta, quem pediu recebe o aviso no sino e no aparelho (se ativado), outra família do caso, família de outro caso e a equipe não recebem, e o CM responsável vê o pedido em "Expiraram sem resposta (últimos 7 dias)"

### Requirement: FR-106 — Avisos à família dentro do aplicativo

**Fase de origem**: Evolução.

O familiar com acesso vigente SHALL receber avisos dentro do aplicativo, com indicador de não lido, nestes casos: resposta a relato, compromisso novo ou alterado, documento publicado para a família e plano revisado com item publicado. Nenhuma notificação SHALL sair do aplicativo. Abrir o aviso NÃO SHALL registrar ciência. Retirar a publicação ou o acesso SHALL retirar o aviso na consulta seguinte.

#### Scenario: Documento publicado gera aviso
- **WHEN** a equipe publica um documento fictício para a família
- **THEN** o familiar com acesso vê um aviso não lido que leva ao documento

#### Scenario: Aviso some com a revogação
- **WHEN** o acesso do familiar ao caso é revogado
- **THEN** os avisos daquele caso deixam de ser listados e o acesso direto é recusado

#### Scenario: Nenhuma mensagem externa
- **WHEN** qualquer aviso familiar é gerado
- **THEN** nenhum e-mail, push, SMS ou WhatsApp é enviado

### Requirement: FR-107 — Revisão do plano com cadência por caso e lembrete

**Fase de origem**: Evolução.

Cada caso SHALL ter uma cadência de revisão do plano, com padrão de 30 dias, ajustável por caso pelo Case Manager responsável ou pela Administradora, com histórico versionado. A próxima revisão SHALL ser calculada a partir da última revisão registrada. Ao vencer, o produto SHALL avisar o CM responsável dentro do aplicativo e marcar o motivo "plano vencido" de FR-100.

#### Scenario: Cadência padrão gera lembrete
- **WHEN** um caso com cadência padrão tem a última revisão há 31 dias
- **THEN** o CM responsável vê um aviso de revisão vencida e o caso recebe o motivo "plano vencido"

#### Scenario: Revisão registrada limpa o motivo
- **WHEN** o CM registra a revisão do plano
- **THEN** a próxima revisão é recalculada, o motivo deixa de aparecer e, se houver item publicado à família, ela recebe o aviso "plano revisado"

### Requirement: FR-108 — Hoje do Profissional e registro rápido

**Fase de origem**: Evolução.

A primeira tela do Profissional SHALL mostrar o próximo turno ou compromisso dos seus casos, com abertura do turno em até dois toques. O Profissional SHALL registrar pelo registro rápido no celular (modelo por tipo, texto ou voz transcrita para rascunho revisável) ou pelo formulário completo do Diário, e as duas formas SHALL gravar o mesmo registro, com a mesma audiência e autorização.

#### Scenario: Turno do dia abre em dois toques
- **WHEN** o profissional tem turno previsto hoje em caso com vínculo
- **THEN** a primeira tela oferece abrir o turno, e o turno é aberto em no máximo dois toques

#### Scenario: Voz vira rascunho, não registro
- **WHEN** o profissional dita um registro rápido
- **THEN** a transcrição fica como rascunho para revisão e só é registrada após confirmação humana

#### Scenario: Registro rápido sem vínculo é recusado
- **WHEN** o vínculo do profissional é revogado antes do envio
- **THEN** o registro é recusado no servidor e o rascunho local é preservado

### Requirement: FR-109 — Relatório mensal para a família

**Fase de origem**: Evolução.

O produto SHALL oferecer mensalmente ao Case Manager responsável, por caso, um rascunho de relatório escrito por IA a partir somente do conteúdo publicável à família naquele caso e mês, incluindo os objetivos do plano já publicados à família. O rascunho NÃO SHALL usar conteúdo de audiência interna, conteúdo clínico restrito nem dados de outros casos. A publicação SHALL exigir revisão do Case Manager responsável, e só o publicado SHALL ficar visível à família, com aviso.

#### Scenario: Rascunho mensal fica com o CM
- **WHEN** começa o mês seguinte de um caso fictício com objetivos publicados e registros compartilhados com a família
- **THEN** Seu dia e Meus casos do CM responsável mostram "Relatório de <mês> pronto para gerar" para o caso, um clique gera o rascunho e abre a Ficha, e a família não o vê até a publicação

#### Scenario: Conteúdo interno não entra no prompt
- **WHEN** o mês tem registros de audiência somente equipe, Anamnese ou registros de outro caso
- **THEN** o pacote enviado à IA e o rascunho não contêm esses registros

#### Scenario: Publicar sem revisão é recusado
- **WHEN** o rascunho gerado por IA é enviado para publicação sem revisão registrada do CM responsável, inclusive pela API
- **THEN** a publicação é recusada e a família não vê o relatório

#### Scenario: Rascunho só com o mês de competência
- **WHEN** o caso tem registros publicados à família um instante antes e um instante depois do mês de competência, no fuso de São Paulo, ou um objetivo publicado só depois do fim do mês
- **THEN** nem o pacote enviado à IA nem a compilação determinística usam esses itens; os objetivos publicados até o fim do mês entram como plano vigente, sem data de acontecimento

#### Scenario: Notas para quem revisa ficam fora do texto
- **WHEN** o modelo devolve, junto com o relatório, notas, separadores ou observações dirigidas a quem revisa
- **THEN** o texto salvo como rascunho, e portanto o que pode ser publicado à família, não contém essas notas; resposta que é só nota cai na compilação determinística

### Requirement: FR-110 — Recebimentos da família, repasse e notas fiscais

**Fase de origem**: Evolução.

O perfil Financeiro e a Administradora SHALL registrar contrato da família, cobranças de mensalidade e avulsos, recebimentos e notas fiscais nas duas direções, como registro com anexo. O repasse SHALL ser apurado por turno ou sessão realizada, e retificações SHALL preservar o histórico. Família, Case Manager e Profissional NÃO SHALL acessar esses dados, nem pelo Portal nem pela API.

#### Scenario: Extrato da família soma cobranças e recebimentos
- **WHEN** o Financeiro registra a mensalidade, um avulso e um recebimento de uma família fictícia
- **THEN** o extrato do mês mostra o total cobrado, o recebido e o saldo, com autor de cada lançamento

#### Scenario: NF exige anexo
- **WHEN** uma nota fiscal é registrada sem arquivo
- **THEN** o registro é recusado

#### Scenario: Família e equipe clínica são negadas
- **WHEN** um familiar, um CM ou um profissional consulta cobranças, recebimentos ou notas, inclusive pela API
- **THEN** a consulta é recusada sem dados

### Requirement: FR-111 — Tour de primeiro acesso por perfil

**Fase de origem**: Evolução.

No primeiro acesso de cada perfil, o produto SHALL oferecer um tour de cinco a oito passos que destaca os controles e blocos reais do perfil e leva à sua primeira ação. O tour SHALL poder ser pulado e reaberto. A conclusão SHALL ser lembrada por usuário, no servidor. O tour SHALL ser operável por teclado e leitor de tela.

#### Scenario: Tour aparece uma vez
- **WHEN** um familiar fictício entra pela primeira vez e conclui o tour
- **THEN** o tour não reaparece em outro aparelho e pode ser reaberto em "Como funciona"

#### Scenario: Destaque responsivo e retomada
- **WHEN** a pessoa percorre o roteiro a 390 ou 1440 px
- **THEN** o tour rola até o controle ou bloco, escurece o entorno e contorna o alvo
- **AND** uma seta liga o balão ao alvo, com espaço entre o balão e o conteúdo destacado
- **AND** no celular o balão fica ancorado embaixo, com o alvo no espaço visível
- **AND** as setas percorrem os passos e Esc pula, com foco contido no balão e anúncio da descrição
- **AND** recarregar a página antes de concluir ou pular retoma o passo neste navegador

#### Scenario: Alvo ou diálogo indisponível
- **WHEN** o tour pode começar, mas outro diálogo está aberto ou um alvo está indisponível
- **THEN** aguarda o diálogo fechar e percorre apenas os alvos visíveis e disponíveis

### Requirement: FR-112 — Busca global respeitando o acesso

**Fase de origem**: Evolução.

O produto SHALL oferecer, no topo, uma busca por caso, pessoa, documento e compromisso. Cada resultado SHALL respeitar a autorização do domínio de origem para o perfil, o vínculo e a audiência de quem busca. A busca NÃO SHALL revelar a existência de itens fora do alcance.

#### Scenario: Profissional não encontra caso sem vínculo
- **WHEN** um profissional busca o nome de um caso fictício com o qual não tem vínculo
- **THEN** nenhum resultado desse caso é retornado, e a contagem não o inclui

#### Scenario: Família busca só o publicado
- **WHEN** um familiar busca um documento de audiência interna do seu caso
- **THEN** o documento não aparece nos resultados

### Requirement: FR-113 — Tom dos textos por perfil

**Fase de origem**: Evolução.

Os textos de interface SHALL usar linguagem acolhedora e simples nas telas da família e linguagem objetiva e técnica nas telas da equipe, conforme um guia de tom versionado no repositório. Textos obrigatórios não configuráveis SHALL permanecer protegidos.

#### Scenario: Mesma situação, tom por audiência
- **WHEN** uma consulta da família e uma da equipe ficam vazias
- **THEN** cada tela usa o texto do guia para sua audiência, sem jargão técnico na tela da família

### Requirement: FR-124 — Ecomapa da rede de cuidado

**Fase de origem**: Evolução (pedido do solicitante de 05/12/2026, item 27; complementa FR-002).

A Rede de cuidado SHALL ser mostrada também como mapa, com a pessoa acompanhada no centro e a rede agrupada em Família, Profissionais e Serviços, com lista equivalente acessível que abre o mesmo detalhe. Para a equipe, o traço SHALL indicar a natureza do vínculo quando registrada. A família SHALL ver só as pessoas publicadas para ela, com nome, grupo e tipo de serviço, nunca a natureza do vínculo, o contato ou a observação.

#### Scenario: Família vê só o publicado, sem a natureza do vínculo
- **WHEN** a equipe publica uma familiar com vínculo marcado como tensão e não publica outra pessoa
- **THEN** o Portal mostra só a pessoa publicada, com nome e grupo, sem a natureza, o contato ou a observação, e a outra pessoa não aparece

#### Scenario: Equipe vê a natureza e o registro antigo
- **WHEN** a Administradora abre a Rede de cuidado de um caso com uma pessoa marcada como vínculo forte e outra registrada antes dos campos novos
- **THEN** o mapa desenha o traço forte e o traço neutro "vínculo não informado", e a lista diz o mesmo em texto

#### Scenario: Quem não tem acesso ao caso não recebe a rede
- **WHEN** um familiar com acesso revogado, um familiar de outro caso ou alguém da equipe chama a leitura da rede da família
- **THEN** a leitura é recusada e auditada, sem conteúdo
