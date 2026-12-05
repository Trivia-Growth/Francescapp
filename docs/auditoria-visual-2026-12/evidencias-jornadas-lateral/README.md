# Jornadas · Fatia 1 · Lateral por perfil

Evidência do [PR #217](https://github.com/Trivia-Growth/Francescapp/pull/217) (VIS-037, SC-VIS-037-A/B). Antes: `origin/main` em `4a2bc138`. Depois: branch `claude/jornadas-fatia1-lateral` em `1abe1ab5`, já com a Agenda da operação (#214) na lateral. Tudo roda na pilha Supabase **local**, com dados fictícios e nada em produção.

## Como foi medido

- O roteiro é [`scripts/prova-celular/jornadas-lateral-conectada.sh`](../../../scripts/prova-celular/jornadas-lateral-conectada.sh), com o Playwright em [`.ts`](../../../scripts/prova-celular/jornadas-lateral-conectada.ts). Ele usa a mesma semente, as mesmas cinco contas e o mesmo encaminhamento à agregadora `api` da auditoria de jornadas de 04/12/2026. Os dois builds rodam na mesma pilha.
- A pilha é descartável (`pnpm run pilha rodar`). No slot 1 as leituras funcionam; nos slots 2 e 3, nesta data, as leituras de dados responderam 503 (limitação de bancada a investigar no roteiro de slots), por isso a rodada final foi feita no slot 1.
- Para cada perfil, a 1440 px o roteiro clica em cada item da lateral e a 390 px em cada item da barra e da gaveta “Mais”. Cada clique parte da entrada. A **tela** é o endereço com `#carteira/<atalho>` e `#carteira/pendencias` contados como a mesma lista. Diálogo novo conta como tela própria.
- “Financeiro” é a conta Profissional com habilitação financeira e vínculo a P31, como na auditoria. O perfil de conta `financeiro` (D1) ainda não existe na sessão. A lateral só financeira dele está provada em `web/navegacao-casca.test.tsx`.

## Resultado

| | Antes | Depois |
|---|---|---|
| Itens que abrem a mesma tela de outro item | 8 a 9 itens na lista “Escolher caso…” em todos os perfis da equipe, nas duas larguras | **nenhum** |
| Clique sem efeito fora do item atual | 0 | 0 |
| Seção sem permissão por endereço | volta em silêncio nos 10 casos (5 perfis × 2 larguras) | **anuncia** “Você não tem acesso a esta seção.” nos 10 casos |
| Itens da lateral (Admin · CM · Fin · Prof · Família) | 13 · 11 · 12 · 11 · 7 | 7 · 4 · 5 · 4 · 7 (com Agenda, da fatia 2) |

Dados: [lateral-antes.json](lateral-antes.json) · [lateral-depois.json](lateral-depois.json). Na rodada “antes”, o 9º item da Administradora a 390 px (“Novo caso”) foi um falso positivo do classificador: a gaveta fecha quando o diálogo abre. O classificador foi corrigido para comparar diálogos pelo nome antes da rodada “depois”.

## Pranchas (antes × depois)

Para cada perfil: `*-1440-entrada` (lateral), `*-390-gaveta-mais`, `*-1440-ficha-lateral` (Neste caso e, para a Administradora, **Gestão do caso**), `*-390-secao-negada-*`, e `*-busca-gab` a 1440 e 390 (a busca encontra Gabriel fictício). A Família mantém a lateral e não tem busca.

- [Administradora · lateral](administradora-1440-entrada.webp) · [gaveta](administradora-390-gaveta-mais.webp) · [Ficha com Gestão do caso](administradora-1440-ficha-lateral.webp) · [seção negada](administradora-390-secao-negada-meu-turno.webp) · [busca 1440](administradora-1440-busca-gab.webp) · [busca 390](administradora-390-busca-gab.webp)
- [Case Manager · lateral](case-manager-1440-entrada.webp) · [gaveta](case-manager-390-gaveta-mais.webp) · [Ficha](case-manager-1440-ficha-lateral.webp) · [seção negada](case-manager-390-secao-negada-cadastro.webp) · [busca](case-manager-1440-busca-gab.webp)
- [Financeiro · lateral](financeiro-1440-entrada.webp) · [gaveta](financeiro-390-gaveta-mais.webp) · [Ficha](financeiro-1440-ficha-lateral.webp) · [seção negada](financeiro-390-secao-negada-cadastro.webp) · [busca](financeiro-1440-busca-gab.webp)
- [Profissional · lateral](profissional-1440-entrada.webp) · [gaveta](profissional-390-gaveta-mais.webp) · [Ficha](profissional-1440-ficha-lateral.webp) · [seção negada](profissional-390-secao-negada-cadastro.webp) · [busca](profissional-1440-busca-gab.webp)
- [Família · lateral](familia-1440-entrada.webp) · [gaveta](familia-390-gaveta-mais.webp) · [Ficha](familia-1440-ficha-lateral.webp) · [seção negada](familia-390-secao-negada-visao.webp)

### Financeiro: escolha por nome

Na pilha local, o catálogo da equipe (`/api/admin/concessoes-equipe`) responde 503, a mesma limitação de bancada da auditoria. A tela cai no identificador, que é o comportamento previsto quando a lista falha. A escolha por nome está provada na prova de navegador com dublês (`roteamento-casca.pw.ts`, “Financeiro escolhe profissional e caso pelo nome”, 390 e 1440). Ela consulta o profissional escolhido pelo identificador certo.

- [Valor por turno · 1440](financeiro-valor-por-turno-1440.webp) · [390](financeiro-valor-por-turno-390.webp) · [Despesas, depois](financeiro-despesas-depois.webp)

## Limitações

- Quem tem só a habilitação financeira, sem `administrar_concessoes`, não lê o catálogo da equipe e continua informando o identificador do profissional.
- A busca e o seletor de caso usam a primeira página da carteira (25 casos). Com mais páginas, a busca avisa e o seletor de caso volta ao identificador.
- O grupo “Gestão do caso” aparece para o Case Manager responsável quando a Fatia 4 liberar as seções e a leitura do responsável.
