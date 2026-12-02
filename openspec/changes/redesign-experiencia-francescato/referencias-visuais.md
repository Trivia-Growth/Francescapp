# Referências visuais do solicitante

Os identificadores R1–R13 seguem a ordem da última mensagem do solicitante. Os três recortes anteriores de Configuração, Ficha e Equipe documentam o problema na versão publicada. Para revisar a execução, abrir o [gabarito visual](../../../docs/auditoria-visual-2026-12/gabarito-visual.html) e comparar a captura da jornada com a imagem original correspondente. A Home abre em R8. O seletor oferece os 13 originais, com ampliação a tamanho nativo. R8 acompanha a branch. As outras imagens estão junto ao gabarito neste workspace. Em outro checkout, “Carregar arquivos originais” reconhece os PNGs enviados pelo conteúdo (SHA-256), inclusive quando o nome mudou.

| Ref. | Arquivo fornecido | Dimensões | Leitura principal | SHA-256, prefixo |
|---|---|---|---|---|
| R1 | Gestão de Casos Francescato Assessoria-6.png | 1536 × 1024 | Mosaico do sistema e cinco passagens no telefone. | `3090cf7a3b37831f` |
| R2 | Imagem do ChatGPT 1 de dez. de 2026, 22_41_41-1.png | 1586 × 992 | Central de Acolhimento com fotografia e painéis de trabalho. | `f1c1b4b08dcbdc8c` |
| R3 | Imagem do ChatGPT 1 de dez. de 2026, 22_41_58-1.png | 1586 × 992 | Segunda exportação da Central, com a mesma composição. | `f1c1b4b08dcbdc8c` |
| R4 | Imagem do ChatGPT 1 de dez. de 2026, 22_42_01-2.png | 1586 × 992 | Carteira com filtros, tabela e coluna de apoio. | `47724f85e907fae7` |
| R5 | Imagem do ChatGPT 1 de dez. de 2026, 22_42_02-3.png | 1586 × 992 | Detalhe com faixa de identidade, plano e linha do tempo. | `73191beefec9961c` |
| R6 | Painel Familiar Francescato em Verde Oliva-7.png | 897 × 1752 | Família no telefone, cartão de identidade, atalhos e barra inferior. | `59386bc1d63383d2` |
| R7 | Painel Familiar Francescato-1.png | 1672 × 941 | Portal familiar em desktop, último registro e próximos compromissos. | `ed5d01420bc146ae` |
| R8 | Painel Francescato Assessoria-1.png | 1672 × 941 | Home executiva com banner, ações, filas e destaques. | `180035b96fbdeab5` |
| R9 | Painel Francescato_ Gestão de Casos-2.png | 1536 × 1024 | Sistema adaptativo com Carteira, Ficha e Meu turno. | `4126945c696b13d8` |
| R10 | Painel Premium de Gestão de Casos-5.png | 1536 × 1024 | Portal de família e atividade profissional no celular. | `c56505c4d9ca1161` |
| R11 | Painel UI Francescato Assessoria-4.png | 1536 × 1024 | Visão de equipe, família e formulário de turno. | `d32072bf79b4e46c` |
| R12 | Portal de Cuidado Personalizado Francescato-2.png | 1536 × 1024 | Portal do cuidado, plano, atualizações e registro. | `1d1a2d31ab5abf97` |
| R13 | Showcase do sistema Francescato Assessoria-3.png | 1536 × 1024 | Continuidade entre home, carteira, detalhe e turno. | `3f90c0c5d458a0d1` |

## Comparação por superfície

| Superfície | Gabarito e pontos de alinhamento |
|---|---|
| Home executiva | R8 a 1672 × 941. Aplicar a assinatura institucional Francescato e a foto da poltrona escolhida pelo solicitante. A lateral termina em x=257. O banner começa em (275, 75) e termina em y=277. Os quatro atalhos ocupam a faixa y=295–384. Agenda e casos começam em y=404, com aproximadamente 40% e 60% da largura útil. Destaques começam em y=810. No telefone usar o recorte Home de R9. |
| Central de Acolhimento institucional | R2 e R3 são a mesma imagem. Em 1586 × 992 a lateral termina em x=228, o cabeçalho em y=69. Quatro indicadores precedem três painéis, depois dois e por fim a faixa de ações. Esta composição informa o acolhimento institucional quando aplicável. A página inicial da equipe usa R8. |
| Carteira | R4 em desktop. A tabela e seus filtros ocupam cerca de 71% da área útil e dividem o eixo esquerdo. Agenda, distribuição e prioritários formam a coluna direita. No telefone usar a lista de R9. |
| Ficha | R5 em desktop. Lateral até x=197, contexto no topo, identidade de y=163 a 325. Abaixo, linha do tempo e plano à esquerda, equipe, documentos e próximos passos à direita. No telefone seguir o detalhe de R13. |
| Família | R7 em desktop. Banner em (270, 70), identidade e quatro atalhos logo abaixo, último turno ao lado dos próximos compromissos. R6 no celular define a ordem entre saudação, identificação, atalhos, compromissos, último turno e mensagens. |
| Plantão | R11 para a entrada de dados em desktop e telefone. R13 para a lista de turnos e o total do dia. R10 detalha a leitura móvel do histórico. |
| Equipe e Configuração | As imagens não têm telas dedicadas para essas duas rotas. Usar a composição da lista em R4 para Equipe e o formulário de R11 para Configuração, com os campos e rótulos reais de cada rota. |

**Prova de fidelidade na implementação.** Capturar no mesmo tamanho útil do original, ocultando apenas a moldura do aparelho nos mosaicos. Comparar lado a lado e por sobreposição a 50%. Conferir posição do menu, cabeçalho e hero, largura dos painéis, tipografia, recorte da arte, forma dos botões, sombras e preenchimentos. Registrar cada desvio necessário por disponibilidade de dados, permissão, acessibilidade ou tamanho de tela. Espaçamento, marfim e sombras suaves separam grupos. Evitar réguas de grade e molduras adicionadas entre os itens. Conservar ícones, controles e indicação de foco.

[Direção de layout e matriz por tela](design.md) · [Conteúdo de cada painel](inventario-de-informacoes.md) · [Estudo de navegação](../../../docs/auditoria-visual-2026-12/prancha-redesign.html)
