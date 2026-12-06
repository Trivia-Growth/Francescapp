## Por que

O plano de arquitetura de 06/12/2026 (item 32) vai trocar a validação do token por pedido: em vez de perguntar ao GoTrue (`getUser`) a cada pedido, verificar o token localmente com a chave assimétrica do Auth. A revisão independente do plano pediu, antes dessa troca, juntar a autenticação num lugar só: o mesmo bloco estava copiado em cerca de 80 arquivos, e trocar `getUser` neles um a um seria arriscado e difícil de revisar.

Esta mudança é a **parte 1**: só consolida. Não muda comportamento, não troca o `getUser` e não toca no banco.

## O que muda

- **Módulo único** `netlify/functions/_shared/auth-nativo/autenticacao-pedido.ts`:
  - `verificarTokenAcesso(contexto, opcoes)`: o único `getUser` dos pedidos autenticados. Devolve `autenticado` (com `usuarioId` e `sessionId`, este `null` enquanto for `getUser`), `nao_autenticado` ou `servico_indisponivel` (com a causa, só para o registro).
  - `autenticarSessaoPedido(request, contexto, opcoes)`: token + `api.consultar_sessao_pedido_nativa` + comparação com o `x-sessao`, o padrão das rotas antigas.
  - Opções só para reproduzir variações que já existiam: ordem do cookie renovado frente ao erro (leituras de sessão), saída que ignora a renovação, classificação própria do erro (`operacao-protegida`).
- **~70 arquivos** passam a chamar o módulo no lugar da cópia. Origem, perfil e capacidade continuam em cada rota.
- **Fora, de propósito:** as entradas (login, callback, convite, confirmação de e-mail), que leem e-mail e identidades logo depois do login, e a agenda Google, que lê o `sub` Google.

## Prova de comportamento idêntico

- `paridade-autenticacao.test.ts` com o retrato `__paridade__/autenticacao.txt`, gerado sobre a `origin/main` antes da refatoração. Cada padrão da tabela de encaminhamento (a mesma da prova de roteamento do #276) atendido pela agregadora `api` recebe, por método aceito, 12 cenários de credencial. Auth, PostgREST e a conexão do cofre são dublês em memória. O retrato guarda status, código público, chaves do corpo, cookies, chamadas de saída (com quais identidades fictícias vão no corpo) e as etapas do `Server-Timing` do #275.
- `autenticacao-pedido.test.ts`: as variações de ordem que o retrato não alcança sozinho.

## Fora do escopo

- Trocar `getUser` pela verificação local (frente do verificador), renovação em segundo plano e mudanças de configuração do Auth.
- Cofre (#258) e a rota `/api/telas/ficha` (frente do BFF).

## Segurança

- Nenhuma decisão de autorização muda: os mesmos checks, na mesma ordem, com o mesmo resultado. O ganho é ter um ponto só para revisar e trocar.
- Equivalência não literal, documentada: em `equipe-caso`, a conferência do cookie depois da consulta de sessão passa a vir antes do erro da consulta. O cookie só muda numa renovação, que acontece no `getUser` anterior; depois dele a ordem não tem efeito observável.
