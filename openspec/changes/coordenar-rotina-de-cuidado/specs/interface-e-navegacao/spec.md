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
