## ADDED Requirements

### Requirement: Espelho institucional por profissional

A Fase 1 do item 38 SHALL espelhar os compromissos do caso (FR-104) e a escala (FR-056) para calendários secundários individuais da conta institucional agenda@. A agenda SHALL ser compartilhada para leitura somente com o profissional elegível, ainda que sua entrada no FFCMApp seja por senha. Somente sessão administrativa vigente SHALL iniciar e finalizar o consentimento institucional.

#### Scenario: Consentimento institucional autorizado

- **WHEN** a Administradora em sessão válida consente no Google com a conta institucional prevista
- **THEN** a conexão fica disponível à sincronização e nenhuma credencial é entregue ao navegador.

#### Scenario: Consentimento recusado

- **WHEN** a solicitação vem de sessão sem perfil administrativo, com state expirado ou consumido, ou com outra conta Google
- **THEN** a conexão institucional não é criada nem substituída.

#### Scenario: Carga inicial com elegibilidade

- **WHEN** a primeira sincronização executa
- **THEN** enfileira somente compromissos previstos e turnos de escala vigentes ou futuros, com profissional ativo e vínculo atual com o caso
- **AND** o título leva o nome da pessoa acompanhada e a descrição usa somente tipo, horário, local ou modalidade e link para o sistema.

### Requirement: Convergência do espelho

O sistema SHALL registrar trabalho pendente na transação da alteração e processá-lo em lotes com retentativa. IDs Google SHALL ser derivados dos IDs das origens.

#### Scenario: Alteração, cancelamento e repetição

- **WHEN** o mesmo item é reenviado, alterado, cancelado ou passa a outro profissional
- **THEN** o calendário converge sem duplicação, removendo o evento cancelado ou o do responsável anterior e atualizando o evento elegível.

#### Scenario: Recuperar intenção comprovadamente preparada

- **WHEN** o despacho anterior caiu e a intenção durável ainda não registra início de envio
- **THEN** a fila descarta a intenção preparada e seleciona o próximo trabalho após validar conta, concessão e vínculos atuais.

#### Scenario: Prazo expira antes de chamar o transporte

- **WHEN** o prazo expira entre a confirmação durável do início do envio e a chamada ao transporte
- **THEN** a fila registra que a requisição ficou sem envio e seleciona novamente o trabalho após revalidar conta, concessão e vínculos atuais
- **AND** se o transporte foi chamado e o desfecho externo continua incerto, a fila preserva a reconciliação.

#### Scenario: Provisão inicial sem resultado conclusivo

- **WHEN** a primeira criação enviada de um calendário secundário permanece indeterminada e a geração nunca recebeu itens ou compartilhamento
- **THEN** o sistema pode isolá-la uma vez, preserva sua marca e usa uma marca diferente se a provisão continuar elegível
- **AND** se a agenda já foi materializada ou a primeira tentativa já foi isolada, o sistema conserva a pendência para reconciliação.

### Requirement: Isolamento e revogação do espelho

O servidor e o banco SHALL impedir leitura da fila, credenciais e mapeamentos por usuários comuns. A sincronização SHALL usar apenas o vínculo vigente com o caso e a conta profissional ativa.

#### Scenario: Revogação de acesso a um caso

- **WHEN** o profissional perde o vínculo com um caso
- **THEN** o compartilhamento é removido antes da exclusão seletiva dos eventos desse caso
- **AND** a leitura somente volta após a limpeza confirmada e se houver vínculos elegíveis
- **AND** falha de limpeza mantém a leitura suspensa e enfileira nova tentativa.

#### Scenario: Revogação da conta profissional

- **WHEN** a conta profissional é revogada
- **THEN** o compartilhamento é removido e envios ou retentativas não o recuperam enquanto vigorar a revogação.


#### Scenario: Evidência de revogação em condição de falha

- **WHEN** uma leitura ou retirada no Google dá resultado indeterminado durante a limpeza
- **THEN** a fila preserva a suspensão e a evidência confirmada da ACL mesmo após a queda do despacho
- **AND** confirma ausência de evento ativo somente após consultar a coleção completa, com acesso de proprietário em cada página e comprovação de que a agenda é da conta institucional
- **AND** usa a versão para condicionar a limpeza e impedir que uma retirada atrasada alcance um evento restaurado
- **AND** evita restaurar a ACL enquanto uma retirada dessa regra permanece indeterminada.
