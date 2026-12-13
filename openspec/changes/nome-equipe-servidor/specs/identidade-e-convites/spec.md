## ADDED Requirements

### Requirement: Nome da pessoa da equipe nas listas da Administração

O convite de equipe SHALL exigir o nome da pessoa. As listas de Equipe, Aprovadores, Quem aprova plano de crise e Quem vê o financeiro SHALL mostrar o nome em cima e o e-mail embaixo; sem nome cadastrado, só o e-mail, NUNCA um nome derivado do e-mail. O nome SHALL chegar só a quem já recebe a lista e SHALL ficar cifrado em repouso.

#### Scenario: convite com nome

- **WHEN** a Administradora convida alguém informando nome, e-mail, perfil e motivo
- **THEN** o nome é gravado cifrado na concessão, com os espaços de borda e repetidos normalizados, e aparece nas listas acima do e-mail

#### Scenario: convite sem nome ou com nome inválido

- **WHEN** o nome falta, tem menos de 2 ou mais de 120 caracteres, ou traz caractere de controle ou de formatação (inclusive tab e quebra de linha)
- **THEN** o convite é recusado com erro no campo Nome e nada é gravado

#### Scenario: pessoa sem nome cadastrado

- **WHEN** a lista mostra alguém convidado antes desta mudança e ainda sem nome
- **THEN** a linha mostra só o e-mail, sem nome inventado a partir dele

#### Scenario: conta criada em Acessos

- **WHEN** a pessoa tem conta criada em Configuração › Acessos e a concessão ainda não tem nome próprio
- **THEN** as listas mostram o nome dado na criação da conta

#### Scenario: publicação em etapas

- **WHEN** o banco já tem a mudança e a Edge ou o site ainda são os anteriores
- **THEN** as listas respondem como antes, porque o nome só é devolvido quando a versão nova o pede

### Requirement: Correção do nome pela Administradora

A Administradora SHALL poder preencher ou corrigir o nome de uma pessoa da equipe, com auditoria. Nenhum outro perfil SHALL alterar nome alheio.

#### Scenario: correção pela Administradora

- **WHEN** a Administradora preenche ou corrige o nome de uma pessoa da equipe
- **THEN** o nome novo passa a valer nas listas, a correção é auditada, uma correção feita sobre versão desatualizada é recusada e as sessões da pessoa não caem

#### Scenario: outros perfis

- **WHEN** Profissional, Financeiro ou Família tentam ler essas listas com nome ou corrigir um nome
- **THEN** o banco recusa, audita a recusa e o nome não muda nem é devolvido
