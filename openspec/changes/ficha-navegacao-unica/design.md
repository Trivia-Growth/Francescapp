## Context

Esboço aprovado pela coordenação em 07/12/2026, com dois ajustes: Tarefas como aba fixa logo depois de Pendências e "Relatório à família" como único nome. Família fora do escopo.

## Decisions

- As abas fixas são uma lista em `web/main.ts` (`abasFixasDaFicha`), filtrada pelas seções que a audiência do perfil já entrega. Nenhuma permissão nova; `FichaComAudiencia` continua filtrando o que o servidor confirma.
- "Mais" contém só as seções fora das abas fixas, nos grupos Acompanhamento, Plano e contexto, Trabalho e plantão, Documentos e relatórios, Gestão do caso. Seção sem grupo cai em "Outras seções".
- "Mais" continua `<details>` (sem nova dependência). Na equipe, abre sobreposto à direita da faixa; Esc, toque fora e escolha o fecham. A seção escolhida leva o foco ao painel.
- Ids e endereços das seções não mudam, então links profundos, atalhos do Seu dia e "Ver em …" da Visão continuam valendo sem redirecionamento. Seção fora do acesso segue anunciada como antes.
- A lateral e a gaveta do app não renderizam mais "Neste caso"/"Gestão do caso" para a equipe; os destinos seguem na busca. A família conserva "Neste caso" e a barra do celular; o relatório dela passa a se chamar "Relatório do mês" também na lateral (ajuste da coordenação de 07/12/2026).
- As abas fixas por perfil ficam em `destinosPrimarios` (`web/ficha-paciente.ts`), testadas por perfil. Tarefas entra para a Administradora sem código novo quando a atribuição por conta (#300) lhe entregar a seção.

## Risks / Trade-offs

Quem usava a lateral para trocar de seção passa a usar as abas. A gaveta do celular fica mais curta. Até o #300 entrar na `main`, a Administradora não tem a aba Tarefas (a audiência dela ainda não entrega a seção).
