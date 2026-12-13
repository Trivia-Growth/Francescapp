## ADDED Requirements

### Requirement: Manual de uso por tarefa em Como funciona

Na fase Inicial, Como funciona SHALL oferecer um manual versionado com índice de tarefas, busca em português tolerante a caixa e diacríticos, categorias e perfis de uso. Cada tarefa SHALL informar resumo, quando usar, caminho, passos, configuração quando aplicável, conferência, dúvidas e vínculos com tarefas relacionadas quando existirem. A disponibilidade das ações SHALL seguir a interface vigente.

#### Scenario: Buscar e consultar por teclado em telas largas e estreitas

- **WHEN** a pessoa abre o manual e procura uma tarefa sem os acentos do título
- **THEN** pode selecionar categoria e perfil, abrir um resultado, ler os passos e voltar ao índice mantendo os filtros.

#### Scenario: Consulta sem resultados

- **WHEN** nenhum artigo corresponde à busca e aos filtros
- **THEN** o manual informa a ausência e permite limpar os filtros.

#### Scenario: Ajuda para uma ação condicionada

- **WHEN** a pessoa consulta uma tarefa que depende de vínculo, permissão ou configuração
- **THEN** o artigo identifica a condição e usa dados fictícios. Ler a instrução SHALL NOT consultar ou abrir um caso, conceder acesso ou expor dados operacionais.

#### Scenario: Regras e recursos de acolhimento

- **WHEN** a pessoa abre ou usa o manual
- **THEN** as regras e canais continuam acessíveis, com o tour e a instalação disponíveis nas mesmas condições e caminhos.
