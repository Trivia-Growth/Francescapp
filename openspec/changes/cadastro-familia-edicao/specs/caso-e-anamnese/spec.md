## ADDED Requirements

### Requirement: Correção do nome de preferência pela família para FR-001

Na fase Inicial, o Portal SHALL permitir à conta familiar vinculada corrigir o nome de preferência do paciente diretamente no cadastro oficial, com histórico, aviso à equipe e reversão por quem gere o caso.

#### Scenario: Corrigir o nome de preferência

- **WHEN** uma conta familiar ativa, com vínculo vigente, escreve um novo nome de preferência, confere antes e depois e confirma
- **THEN** o cadastro oficial passa a ter o novo nome e a versão do paciente aumenta
- **AND** o histórico guarda o valor anterior e o novo cifrados, com autoria da conta, vínculo e instante, sem texto em auditoria, aviso ou log
- **AND** o CM titular recebe um aviso no sino, sem o conteúdo da alteração.

#### Scenario: Campos fora do alcance da família

- **WHEN** um pedido da família tenta alterar nome civil, nascimento, situação, responsável, vínculo, contatos da equipe ou financeiro
- **THEN** servidor e banco SHALL recusar o pedido como entrada inválida, sem gravar nada.

#### Scenario: Duas pessoas da família editam ao mesmo tempo

- **WHEN** outra conta da família já salvou uma versão mais nova
- **THEN** a gravação com a versão anterior é recusada como conflito, a tela mostra o valor atual e devolve ao campo o texto digitado
- **AND** a repetição do mesmo comando após resposta perdida devolve o mesmo recibo, e o mesmo comando com outro texto é recusado.

#### Scenario: Acesso por outra conta, outro caso ou vínculo revogado

- **WHEN** um profissional, a Administradora, o financeiro, uma família de outro caso ou uma conta com vínculo revogado usa a ação da família
- **THEN** servidor e banco SHALL recusar, inclusive por chamada direta, sem indicar a existência de dados.

#### Scenario: A equipe desfaz uma alteração da família

- **WHEN** o CM responsável com vínculo ou a Administradora ativa desfaz uma alteração da família cujo valor ainda está vigente
- **THEN** o valor anterior volta ao cadastro como nova linha de histórico do tipo reversão, sem apagar nada, e a família passa a ver "Restaurado pela equipe"
- **AND** profissional sem a gestão do caso, financeiro e família são recusados, e uma alteração já superada ou já desfeita não é desfeita de novo.

#### Scenario: Entrada ou chave desligadas

- **WHEN** a entrada da Edge ou a chave `ffcm.portal_familia.edicao_cadastro_ativa` está desligada
- **THEN** as rotas respondem 404 antes de autenticação, banco ou cofre (entrada) ou o banco responde como indisponível sem gravar (chave), e nenhuma interface da edição aparece no Portal nem em "Gestão do caso".
