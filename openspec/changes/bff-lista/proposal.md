## Por que

A Lista de casos é a tela mais lenta em produção: de 2,5 a 10 s, com a RPC da carteira em ~2,1 s (coordenação, 06/12/2026).

Na pilha local, sobre a `main` `65a57f82`, a abertura da Lista da Administradora fez **9 pedidos em 3 níveis e 72 transações**, em 1.050 ms. Desses pedidos, 5 são da própria Lista:

- `POST /api/pacientes/casos`: página, enriquecimento e Etapas, com **3 RPCs em série**, mais a revalidação da sessão;
- `GET /api/pacientes/resumo`;
- `GET /api/carteira/distribuicao-etapas`;
- os lembretes de relatório e de revisão do plano.

Cada pedido admite a sessão, verifica um atestado e abre a própria transação.

Os PRs #292 (plano genérico) e #293 (RLS com o contexto uma vez por instrução) já cortaram o custo de execução dessas leituras. Esta mudança corta o **número de pedidos, transações e admissões**, no padrão aprovado pelo dono para o BFF por tela (item 32) e já aplicado na ficha (`bff-ficha`).

## O que muda

- **Rota nova `POST /api/telas/lista`**: num único pedido, a primeira página da carteira (com os mesmos filtros simples da rota rica), o enriquecimento dessa página (código, responsável, último contato, próxima ação), a etapa de cada caso, o resumo da carteira e a distribuição por etapa. Cada bloco vem com `ok`, `sem_permissao`, `indisponivel` ou `erro`.
- **Uma função agregadora no banco, `api.tela_lista`:** uma admissão de sessão sem trava (D2), um atestado, uma transação. Ela chama a mesma regra de cada leitura de hoje, com owner próprio sem `BYPASSRLS`.
- **Continuam na rota rica atual:**
  - a busca por texto e o filtro por motivo, que varrem até 10 lotes;
  - a página seguinte (cursor);
  - a interseção com a agenda Google, quando algum caso da página a exigir, porque depende de uma leitura externa entre duas consultas.
  A tela devolve `agenda: "consultar"` nesses casos, e o front completa pela rota atual só para eles.
- **Auditoria por paridade:** os mesmos eventos de negócio que as rotas separadas gravam hoje, com um único `request_id` e um só evento de sessão.
- **Virada por configuração e reversível:** interruptor `ffcm.telas.lista.perfis` no catálogo administrado, nascido vazio. As rotas atuais continuam publicadas, e o front antigo fica até a mudança ser arquivada.

Metas, medidas antes e depois na pilha local, por abertura da Lista sem busca:

| Medida | Hoje | Com esta mudança |
|---|---|---|
| Pedidos da Lista (sem a moldura) | 5 | 3 (tela + 2 lembretes) |
| RPCs em série no pedido mais lento | 3 + revalidação | 1 |
| Admissões de sessão da Lista | 5 | 1 + lembretes |
| Transações da Lista | ~10 | ≤ 4 |

## Capacidades

### Capacidades modificadas

- `interface-e-navegacao`: requisito novo da Lista de casos montada em um pedido.

## Impacto

- **Banco:** migration aditiva a partir de `20261214800000`, com `api.tela_lista`, owner exclusivo, interruptor no catálogo e prova SQL de paridade por perfil sobre o esquema de produção.
- **Edge `api`:** rota no domínio `telas`, já sob o prefixo `/api/telas/*` (sem regra nova na Netlify), reaproveitando a projeção e a decifra da rota rica.
- **Front:** a Lista consome a tela quando o interruptor inclui o perfil e cai para as rotas atuais com 404 (uma vez por sessão, como na ficha).
- **Contratos:** esquema em `packages/contracts`, reaproveitando `paginaListaCasosSchema`, o resumo e a distribuição de Etapas.
- **Fora:** lembretes (domínio próprio, pedidos leves), moldura em um pedido, busca e varredura, agenda Google e qualquer mudança de quem vê o quê.

## Decisões de segurança (revisão de 06/12/2026, coordenação)

- **Revogação de um pedido em voo:** a tela termina as conferências de sessão no banco e só então decifra, projeta e sela o cursor na Edge. A rota rica ainda conferia a sessão na Edge depois da projeção. Uma revogação efetivada entre o fim da RPC e a entrega HTTP pode deixar terminar a resposta já autorizada, numa janela de no máximo um pedido em voo, limitada pelo prazo de 15 s da composição. A coordenação aceitou essa janela, dentro da folga de até 15 min de revogação aceita pelo dono, **desde que o pedido seguinte seja recusado**. A prova SQL confere essa recusa: sessão revogada → `nao_autenticado`; vínculo revogado entre pedidos → caso fora da página.
- **Família e Financeiro:** a tela não tem ramo familiar. A sessão familiar dedicada é recusada na entrada da Edge com **401** (sem contexto de equipe, como nas rotas só da equipe), e a Família gerenciada ou o Financeiro com **403**. Nos dois casos não sai bloco nem leitura de caso. O evento da recusa é o da porta de sessão D2 da Edge.
- **Repetição do atestado da tela:** sem consumo próprio, como na ficha. Repetir o mesmo transporte dentro dos 30 s refaz as leituras sob as mesmas regras e pode repetir os eventos no mesmo `request_id`; a trilha admite eventos repetidos.
