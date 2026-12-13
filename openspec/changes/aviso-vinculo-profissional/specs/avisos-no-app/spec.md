# Spec Delta

## ADDED Requirements

### Requirement: FR-072 — Avisar ao profissional sobre novo vínculo com o caso

**Fase de origem**: Evolução.

O aplicativo SHALL apresentar no sino da equipe um aviso interno por concessão efetiva nova, destinatário e caso. A conta profissional ativa SHALL ter sessão admitida e o mesmo vínculo vigente por caso. O aviso SHALL levar à seção Tarefas quando houver atribuição vigente à pessoa e o destino estiver disponível e autorizado. Nos demais casos, o aviso SHALL levar à Visão autorizada do caso. A seção Tarefas continua sendo a fonte do estado e do teor da tarefa.

#### Scenario: Concessão inicial com repasse ao case manager

- **WHEN** o cadastro cria uma concessão efetiva nova e a tarefa de repasse ao case manager
- **THEN** somente o destinatário elegível recebe o aviso, com ação para consultar as tarefas autorizadas, e a tarefa original permanece no fluxo de tarefas

#### Scenario: Vínculo sem tarefa atribuída

- **WHEN** o destinatário tem uma concessão efetiva nova e não tem atribuição vigente ou a seção Tarefas está indisponível
- **THEN** o aviso oferece a Visão autorizada do caso

#### Scenario: Comando de concessão repetido

- **WHEN** o comando é repetido para a mesma concessão efetiva
- **THEN** a chave do aviso permanece igual e o indicador conta no máximo um aviso para essa concessão, destinatário e caso

#### Scenario: Aviso abre ficha fora da primeira página

- **WHEN** o destinatário abre o aviso de um caso ativo que não está na primeira página da Carteira
- **THEN** a ficha usa a leitura autorizada por ID, com ou sem BFF, e a ausência de caso ou revogação impede a abertura

#### Scenario: Leitores de versões diferentes coexistem

- **WHEN** um leitor legado consulta a lista ou marca um aviso anterior enquanto a 3A está instalada
- **THEN** o banco calcula a lista e o indicador sem a origem nova, preservando o contrato legado
- **AND** o leitor compatível continua aceitando respostas do servidor legado durante o corte

#### Scenario: Audiência exclusiva e revogação

- **WHEN** outro profissional, inclusive substituto, uma pessoa ex-vinculada, uma conta familiar ou uma conta financeira tenta consultar ou marcar o aviso
- **THEN** o banco não apresenta o aviso nem concede acesso ao destino por essa via
- **AND** o destinatário perde o aviso e o acesso quando o vínculo é revogado

#### Scenario: Revogação depois de carregar a Carteira

- **WHEN** a Home ou Carteira ainda retém o caso, mas o vínculo é revogado antes de abrir o aviso
- **THEN** a ficha exige nova leitura por ID e a recusa ou ausência de resultado impede a exibição do cabeçalho e a montagem dos blocos
- **AND** o retorno descarta os dados retidos do caso e uma resposta cancelada ou de sessão anterior não abre a ficha

#### Scenario: Leitura e sigilo

- **WHEN** o destinatário marca o aviso como lido
- **THEN** o indicador é recalculado e a origem segue vigente com a sua tarefa preservada
- **AND** o aviso expõe apenas tipo, referências e instante no aplicativo da equipe, sem motivo da concessão, teor da tarefa ou emissão de push
