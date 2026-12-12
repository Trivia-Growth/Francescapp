## Context

O item LittleDev #53 traz o formato de consulta por tarefa do Guia do SO. Como funciona já atende as audiências internas e a família em `#regras`. O catálogo institucional tem ciclo de carregamento próprio.

## Goals / Non-Goals

- Facilitar a consulta durante o trabalho e manter regras, canais, tour e instalação alcançáveis na tela já existente.
- Usar a taxonomia de perfis como identificação editorial. A pessoa escolhe a função sobre a qual quer aprender.
- Manter as ações operacionais nos destinos atuais e respeitar as condições registradas em cada artigo.

## Decisions

- Uma seção recolhível na moldura de Como funciona dá entrada ao índice mesmo durante a leitura das regras. A lista alterna com o artigo na mesma região. O cabeçalho do artigo recebe foco ao abrir e o campo de busca o recebe na volta.
- DM Sans em lista, controles e texto, Cormorant Garamond nos títulos e divisores do tema entre tarefas. Um único painel de leitura com largura de até 68 caracteres. Busca e filtros empilham abaixo do tamanho adequado.
- Catálogo TypeScript estático em módulo isolado, editado a partir do conteúdo canônico validado. JSX renderiza texto e listas. Relações apontam para IDs do próprio catálogo. Os caminhos da operação aparecem como texto com os nomes usados na interface.
- Busca local por termos, sem diferença de caixa e diacríticos. Categoria e perfil combinam com a consulta. Estado de leitura e filtros dura apenas enquanto a tela estiver aberta.

## Risks / Trade-offs

- Os caminhos podem mudar em outras fatias. Na revisão, conferir rótulos e condições no código e no roteiro de demonstração. A ausência de um recurso é tratada na orientação do artigo.
- O conteúdo estático é geral para todas as sessões que já abrem Como funciona. Usar apenas dados fictícios e informações operacionais gerais.
