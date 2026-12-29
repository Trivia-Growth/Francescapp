## ADDED Requirements

### Requirement: Coordenação reconhece o caso e o próximo passo

A aplicação SHALL destacar o trabalho de hoje, preservar os nomes, as datas e as origens disponíveis e distinguir atividade da equipe, relato familiar e tarefa atribuída.

#### Scenario: Fila e carteira

- **WHEN** a Case Manager abre o dia com múltiplos motivos no mesmo caso
- **THEN** encontra uma entrada prioritária por pessoa e pode abrir a ação pertinente
- **AND** a carteira mostra o nome completo, o escopo da busca e a situação recebida sem depender de passar o ponteiro

#### Scenario: Atalhos de acompanhamento

- **WHEN** a Case Manager escolhe Pendências abertas ou Revisões vencidas na navegação
- **THEN** Casos abre com o filtro correspondente e preserva a busca ao voltar de uma ficha desse recorte
- **AND** a entrada Casos permite sair do recorte e retomar a carteira completa

#### Scenario: Consulta da entrevista

- **WHEN** há mais de uma seção ou um atalho para a matriz disponível
- **THEN** navegar pela entrevista não cria respostas nem marca alterações
- **AND** os caminhos para continuar no caso respeitam as seções autorizadas e aguardam a gravação do rascunho

#### Scenario: Visão e entrevista

- **WHEN** existe história registrada, inclusive em seções antigas
- **THEN** a ficha apresenta motivo e fonte disponíveis, diferencia objetivo vigente de expectativa e separa histórico de próximos passos
- **AND** consultar ou reutilizar dados da entrevista não altera valores anteriores sem edição explícita

#### Scenario: Registro familiar e privacidade

- **WHEN** a equipe segue o aviso de um relato
- **THEN** a tela destaca somente uma versão retornada na leitura autorizada do caso ou mostra os retornos disponíveis
- **AND** o fluxo de resposta informa a audiência e não anuncia envio antes da confirmação

### Requirement: Controle e navegação legíveis em cada perfil

A interface SHALL usar seleção sálvia de contraste legível, texto e foco visível, com alvos para toque e ações proporcionais às linhas.

#### Scenario: Ficha e administração

- **WHEN** a pessoa alterna entre ficha, navegação global, pessoas, acessos e padrões
- **THEN** a navegação da ficha tem nome próprio e a tabela de pessoas reserva espaço para foto, perfil, conta e acesso
- **AND** controles administrativos indisponíveis ao perfil não são oferecidos como se estivessem liberados

### Requirement: Contas e vínculos na administração

O serviço SHALL oferecer somente à administração autorizada a contagem opcional de casos distintos com vínculo não revogado, sem revelar quais são os pacientes no agregado.

#### Scenario: Consulta de contas

- **WHEN** a Administradora solicita a página com totais
- **THEN** a lista distingue zero confirmado, total conhecido, perfil não aplicável e ausência do dado
- **AND** o filtro e o atalho de vincular caso dependem de uma conta ativa de perfil elegível e total zero confirmado
- **AND** o assistente revalida o titular sem criar nem conceder automaticamente

#### Scenario: Recusa e compatibilidade

- **WHEN** a solicitação vem de perfil financeiro ou de uma sessão sem alçada
- **THEN** o servidor recusa sem dados
- **AND** a consulta de consumidores antigos preserva o formato sem a nova propriedade

### Requirement: Orientação das respostas na entrevista vigente

O sistema SHALL manter as 39 perguntas da carteira na mesma ordem e orientar o preenchimento conforme o tipo de resposta.

#### Scenario: Entrevista nova ou pergunta sem resposta

- **WHEN** uma pergunta é adicionada ou está pendente sem definição salva
- **THEN** a ficha oferece uma lista para escolhas únicas com quatro ou mais alternativas, botões de opção para listas curtas, caixas para seleções múltiplas e exemplos para respostas narrativas
- **AND** nenhuma opção é presumida e o servidor valida cada nova definição no roteiro vigente

#### Scenario: Consulta e retomada da entrevista

- **WHEN** uma resposta já existe ou o roteiro chega durante uma edição
- **THEN** a definição registrada, o texto anterior e a edição em curso mantêm o significado original
- **AND** salvar outra resposta não associa uma definição nova a uma pendência intocada

### Requirement: Rotinas por perfil e apresentação assistida

O sistema SHALL guiar cada pessoa por objetivos, respeitar a audiência do caso e manter a navegação disponível no computador e no celular.

#### Scenario: Abrir a ficha e decidir a próxima ação

- **WHEN** a equipe abre um caso com tarefas
- **THEN** vê primeiro a tarefa aberta com prazo mais próximo, a atribuição disponível e a ação para a lista completa
- **AND** pode consultar a rede por ação explícita e navegar apenas entre as seções permitidas
- **AND** o Portal permite localizar novidades sem marcá-las como lidas

#### Scenario: Ajudar, anotar e preparar uma mensagem

- **WHEN** a pessoa abre a ajuda ou anota um ajuste
- **THEN** encontra roteiros por objetivo e pode revisar e exportar notas locais da própria conta sem identificadores automáticos de pacientes
- **AND** a equipe pode editar e copiar uma mensagem por público e motivo sem envio pelo aplicativo

#### Scenario: Preparar uma reunião

- **WHEN** a coordenação autorizada escolhe uma síntese
- **THEN** a prévia identifica caso, data, marca e limites das fontes
- **AND** imprimir exige destinatário, propósito, confirmação do acesso e registro da exportação sem declarar entrega

#### Scenario: Organizar os acessos e o financeiro

- **WHEN** alguém abre a área do caso para vincular uma conta
- **THEN** a concessão identifica conta e caso antes do envio e a criação pela ficha restringe o perfil à família
- **AND** quem tem permissão financeira encontra período, pendências e fechamento sem alteração automática de valores

### Requirement: Leitura contextual da ficha e do plano

A ficha SHALL separar leitura de preenchimento e distinguir as informações da fonte dos registros de execução.

#### Scenario: Retomar uma entrevista salva

- **WHEN** a pessoa autorizada entra na Anamnese com respostas salvas
- **THEN** lê perguntas e respostas por seção, sem passar por um formulário vazio
- **AND** consegue iniciar ou retomar a edição autorizada sem alterar a versão por navegar

#### Scenario: Interpretar o caso e conduzir o plano

- **WHEN** a equipe abre a ficha ou o plano
- **THEN** lê nomes sem prefixo técnico de teste, entende o que o relato responde e distingue coordenação citada de atribuição efetiva
- **AND** reconhece os objetivos, os responsáveis disponíveis, os marcos de revisão e como registrar o acompanhamento sem deduzir cumprimento pelo prazo

### Requirement: Consultar autonomia e organizar as revisões da equipe

A aplicação SHALL distinguir ausência de avaliação, respostas explícitas e observações salvas e apresentar as próximas decisões do plano por área e data.

#### Scenario: Partir da autonomia para o plano

- **WHEN** a equipe consulta uma avaliação de autonomia salva
- **THEN** identifica a atividade, o apoio registrado, as observações e a origem disponível
- **AND** só pode seguir pelo atalho ao plano com acesso e sem abandonar alterações pendentes

#### Scenario: Planejar por área

- **WHEN** a pessoa autorizada inicia ou revisa uma meta
- **THEN** pode indicar uma área terapêutica, funcional ou livre e localizar as revisões por área declarada
- **AND** a escolha de área não aprova uma versão nem cria outro plano

#### Scenario: Preparar a pauta da reunião

- **WHEN** a coordenação consulta a síntese de evolução dos objetivos
- **THEN** distingue datas passadas, de hoje e futuras dos objetivos ativos, sem inferir que a meta foi atingida ou que uma revisão deixou de acontecer
- **AND** a síntese informa sua cobertura e não acrescenta campos de texto clínico à impressão

#### Scenario: Comparar versões sem substituir o registro atual

- **WHEN** a equipe autorizada consulta o histórico do objetivo ou da entrevista
- **THEN** identifica cada versão, data e autoria disponíveis e pode ler os dados da época sem gravar
- **AND** as diferenças entre objetivos só são indicadas quando as duas versões consecutivas estão presentes

### Requirement: Organizar e consultar os planos individuais

O sistema SHALL separar o Plano Terapêutico Individualizado do Plano Funcional Individualizado para consulta e emissão interna pela coordenação, preservando a área, o histórico e as aprovações de cada objetivo.

#### Scenario: Selecionar uma perspectiva do cuidado

- **WHEN** a equipe abre o plano e escolhe PTI ou PFI
- **THEN** aparecem os objetivos explicitamente classificados nessa perspectiva com o responsável e revisão disponíveis
- **AND** a equipe pode localizar metas ainda sem classificação e revisar a informação sem atribuir plano automaticamente nem trocar a área livre

#### Scenario: Preparar cada documento interno

- **WHEN** a coordenação solicita a síntese de PTI ou PFI na Visão do caso
- **THEN** a prévia com a marca distingue escopo, versão das metas e existência de aprovação individual, informa lacunas e inclui somente dados pertinentes ao plano escolhido
- **AND** se a fonte mudar antes da impressão a síntese anterior não é impressa e não há publicação familiar

### Requirement: Detalhe funcional por atividade

A entrevista SHALL aceitar os quatro níveis descritos no item 7 e gravar detalhes opcionais por domínio com origem e data.

#### Scenario: Reavaliação sem converter a escala anterior
- **WHEN** a equipe edita uma avaliação existente
- **THEN** níveis anteriores permanecem íntegros e cada atividade aceita descrição observável, contexto, responsável, meta, prazo e data de reavaliação
- **AND** a leitura distingue ausência de resposta de não avaliado, preservando a versão anterior sem inferir um indicador clínico

### Requirement: Consulta de evoluções sem nova publicação

O Diário da equipe SHALL agrupar evoluções vigentes por período com base na data civil do atendimento.

#### Scenario: Equipe consulta evoluções do período
- **WHEN** a equipe solicita a síntese com o Diário já aberto e atualizado
- **THEN** a consulta exclui contatos e relatos familiares, identifica os registros vigentes e não publica, exporta ou cria conclusões sem fonte

### Requirement: Progresso no link externo

A página externa SHALL indicar o progresso do preenchimento sem gravar rascunhos no dispositivo.

#### Scenario: Preenchimento interrompido
- **WHEN** o informante tenta fechar ou recarregar com respostas ainda não enviadas
- **THEN** o navegador é solicitado a confirmar a saída quando suportado, sem persistir dados ou o endereço de acesso

### Requirement: Continuidade da conta institucional

A Agenda SHALL descartar respostas de conexão que já não pertencem à sessão ou tela iniciadora.

#### Scenario: Administradora deixa a configuração durante uma conexão
- **WHEN** o retorno do Google chega depois que a pessoa saiu da tela ou trocou de sessão
- **THEN** a interface não inicia o redirecionamento tardio

### Requirement: Leitura em grupos discretos

A consulta do caso SHALL agrupar informação relacionada em superfícies discretas, com título e conteúdo em ordem natural.

#### Scenario: Revisão durante a conversa com a família
- **WHEN** a equipe consulta o contexto, a entrevista, as revisões ou as sínteses em celular e computador
- **THEN** a pergunta permanece junto à resposta, cartões da mesma linha são alinhados e o texto pode crescer sem corte ou rolagem horizontal
- **AND** o acesso às fontes, à edição e ao histórico continua disponível para quem tem permissão
- **AND** quando o atalho de anotações está ativo no celular da equipe, a barra inferior reserva espaço para ele sem cobrir respostas

#### Scenario: Menos texto na consulta e no preenchimento
- **WHEN** a equipe abre uma entrevista com quatro ou mais seções respondidas
- **THEN** vê as respostas da primeira e os títulos das demais, pode consultar um tema pelo índice e expandir todas as seções sem criar um rascunho
- **AND** cada pergunta em edição mantém visíveis os seus controles, a fonte e a data quando aplicáveis

#### Scenario: Localizar pessoas, prazos e registros
- **WHEN** uma pessoa autorizada consulta os contatos, preferências, acessos ou Diário do caso
- **THEN** identifica a pessoa, o prazo ou o registro pelo respectivo grupo, sem perder autoria, alertas, audiência nem ações permitidas

### Requirement: Jornada da equipe e da família no plano
A equipe SHALL conseguir montar objetivos e iniciar tarefas sem perder a edição, com revisão do responsável, do prazo e do status.

#### Scenario: Executar e acompanhar uma meta
- **WHEN** o profissional inicia a montagem e a verificação de escrita permite criar
- **THEN** abre o editor e cada objetivo salvo permite propor uma tarefa no caso
- **AND** a tarefa tem situação, prazo, anotações e atribuição conforme a autorização da conta

#### Scenario: Consultar o plano no Portal
- **WHEN** a família abre o relatório
- **THEN** só constam objetivos compartilhados com o caso, sem notas internas ou históricos privados
- **AND** a equipe pode preparar uma mensagem semanal manual sem publicar dados ao copiar

#### Scenario: Acessar pessoas e permissões
- **WHEN** a Administração acessa a central de pessoas
- **THEN** encontra equipe, contas, delegação financeira e habilitação de crise, respeitadas as capacidades de cada conta
- **AND** confirmações breves deixam de ocupar a área de trabalho, sem omitir a verificação ou o erro

#### Scenario: Vincular pelo e-mail de quem já aceitou convite
- **WHEN** a Administradora ou o CM responsável informa o e-mail atual confirmado de uma conta Família ativa e única, gerenciada ou com aceite comprovado de convite
- **THEN** a concessão justificada vale somente para o caso escolhido e informa se a conta já o acompanha
- **AND** um endereço antigo, convite pendente, perfil de equipe, bloqueio ou ambiguidade não concede acesso nem revela os dados da pessoa

#### Scenario: Revisar e publicar metas em conjunto
- **WHEN** a equipe registra ou altera uma meta
- **THEN** ela fica interna e a publicação exige aprovação da versão vigente, alçada e confirmação explícita de quem publica
- **AND** o primeiro aviso não se repete a cada meta, e uma interrupção identifica o que foi confirmado

#### Scenario: Acompanhar uma meta do início à devolutiva
- **WHEN** a coordenação abre a visão de um caso e seu plano
- **THEN** distingue avanços parciais de objetivos atingidos, atendimento de lançamento, responsáveis e ações em aberto
- **AND** pode usar a síntese da entrevista, vincular uma tarefa ao objetivo do mesmo caso e conferir o que a família pode ler sem enviar mensagens

#### Scenario: Abrir o portal e reconhecer os próximos passos
- **WHEN** uma família abre um caso vinculado
- **THEN** vê somente o conteúdo compartilhado, medidas legíveis e estado de execução sem prefixos técnicos ou escala sem explicação

#### Scenario: Conferir as alterações de uma tarefa
- **WHEN** uma pessoa da equipe com acesso ao caso abre o histórico da tarefa
- **THEN** consulta sob demanda até 20 versões da mesma tarefa, da mais recente para a mais antiga
- **AND** a operação exige sessão válida, registra a consulta e recusa família, financeiro, outro caso e combinação com exportação
