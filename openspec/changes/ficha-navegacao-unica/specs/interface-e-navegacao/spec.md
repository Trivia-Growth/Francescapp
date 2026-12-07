## ADDED Requirements

### Requirement: Navegação única da ficha do caso

A ficha do caso da equipe SHALL ter uma única navegação entre seções: abas fixas por tarefa e um controle "Mais" com o restante, cada seção num só lugar. A lateral e a gaveta do app SHALL NOT repetir as seções do caso para a equipe. Cada perfil SHALL ver somente as seções que sua audiência já entrega (VIS-015, VIS-018).

#### Scenario: Seção fora das abas fixas

- **WHEN** a pessoa da equipe abre "Mais" e escolhe uma seção
- **THEN** a seção abre, "Mais" fecha e passa a mostrar o nome da seção aberta.

#### Scenario: Celular a 390 px

- **WHEN** a ficha é aberta a 390 px
- **THEN** as abas rolam de lado sem rolagem horizontal da página, a aba atual fica visível e "Mais" fica acessível.

#### Scenario: Link profundo e recusa

- **WHEN** a pessoa abre `#paciente/<id>/<seção>` de uma seção do seu acesso ou fora dele
- **THEN** a seção abre na aba ou em "Mais", ou a recusa é anunciada como antes.
