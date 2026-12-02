# Estado — redesign-experiencia-francescato

**Atualizado em 01/12/2026 · Branch `codex/redesign-experiencia-francescato` · Codex**

## Onde está

[PR de planejamento em rascunho](https://github.com/Trivia-Growth/Francescapp/pull/143). Planejamento baseado em `origin/main` no commit `bea442a`. Os relatórios de inspeção preservam os resultados do build local. A proposta, o design e os cenários convertem as referências do solicitante em direção para o frontend. O gabarito exibe os PNGs originais. O estudo de interação usa dados fictícios e a poltrona fornecida para a Home e o ramo de oliveira de R7 para a Família. O comportamento do aplicativo publicado continua sendo a linha de base.

## Última tarefa concluída

Entrega documental solicitada. `pnpm exec openspec validate redesign-experiencia-francescato --strict` passou. Foram rastreados 15 requisitos, 41 cenários únicos e 16 tarefas abertas. Os 41 cenários aparecem na lista de tarefas. Os 13 arquivos originais foram identificados em `referencias-visuais.md` e abertos no gabarito em Chromium. A ampliação para o tamanho nativo e a recuperação de um arquivo ausente por SHA-256 funcionaram em cópia isolada. Playwright Chromium abriu sete vistas em 320, 390, 768, 1024 e 1440 px. Em 35 combinações, nenhuma rolagem horizontal do documento, erro de JavaScript ou requisição externa. A 1440 px, Configuração e Equipe compartilharam os eixos x=286 e x=1382. Após a revisão de legibilidade, a Home abre diretamente com a saudação. O menor texto visível medido nas 35 vistas foi de 11 px. O detector Impeccable passou sem alertas obrigatórios ou novas exceções. As capturas documentam o protótipo local e o inventário documenta os contratos observados na base.

## Prévia para aprovação

A [Home isolada](../../../docs/auditoria-visual-2026-12/home.html) reproduz R8 com dados fictícios de cuidado. A 1672 × 941, banner, painéis e destaques começam em y=76, 406 e 811 (R8: 75, 404 e 810). Chromium verificou seis larguras entre 320 e 1672 px, quatro atalhos, filtro por pessoa, estado vazio, menu móvel e detalhe local. O marfim do gabarito tem exceção Impeccable restrita à Home. O solicitante aprovou a composição da Home e pediu a fotografia da poltrona e o logo oficial. Ambos foram aplicados. A navegação, o atalho Gestão de casos e o link Ver todos abrem a Carteira.

A [Carteira de casos](../../../docs/auditoria-visual-2026-12/casos.html) aguarda aprovação. Segue R4 com sete casos fictícios e retratos sintéticos. A agenda, os filtros, os quatro indicadores e a distribuição por etapa usam dados de demonstração. Em 1586 × 992 a tabela começa em (244, 436) e a agenda em (1194, 296). Chromium verificou oito larguras de 320 a 1586 px, navegação Home → Casos → Home, contagens, filtros combinados, estado vazio e detalhes por pessoa.

## Próximo passo

Usar o [gabarito original](../../../docs/auditoria-visual-2026-12/gabarito-visual.html) como alvo de aceite. Após o pedido de implementação, iniciar 1.1 e 1.2 em [tasks.md](tasks.md). A primeira demonstração liga a casca à Carteira, abre um caso e retorna à lista. A frente de Administração pode começar após a base comum da primeira fatia.

## Bloqueadores

Nenhum para a entrega de planejamento. Tempos e achados da aplicação provêm de Chromium local com dados fictícios. Aceite visual pelo solicitante, uso por pessoas reais, integração e resultados de desempenho em aparelho de uso são verificações futuras.

## Decisões vigentes nesta mudança

O pedido final fixa as cores, o posicionamento e a arte dos originais. A Home segue R8, com menu oliva, seleção dourada e superfície marfim. O mapeamento por rota e largura está em referencias-visuais.md. O [design](design.md) acompanha o [delta de apresentação](specs/interface-e-navegacao/spec.md). As 14 áreas administrativas e os destinos da ficha preservam seus contratos e endereços. Rupturas de contrato, regra de acesso ou escopo de negócio exigem decisão separada.

## Pendente de confirmação do solicitante

Preferência entre os nomes e atalhos propostos por público, avaliação das cinco jornadas e das duas vistas administrativas e prioridades para a primeira entrega. Marca final e novos materiais institucionais seguem com o marketing. A direção pode ser avaliada com os materiais já disponíveis.
