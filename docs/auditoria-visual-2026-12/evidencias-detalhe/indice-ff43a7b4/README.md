# Acesso às seções da Ficha em 820 px

Na Ficha profissional, **Seções** indica a seção atual e oferece os destinos autorizados. A prova com dados fictícios reproduziu a ausência de Documentos na base `8ee30d6d` e repetiu o percurso no ajuste `ff43a7b4`, integrado em `a593be2b`. Em 820 px, a faixa recebe 579 px para 778 px de abas.

| Ação no teclado | Resultado observado |
| --- | --- |
| Focar Seções e pressionar Enter | O índice exibe os destinos autorizados. A abertura gerou zero consultas. [Índice aberto](indice-aberto-820.png) |
| Selecionar Documentos | A Ficha abre Documentos, fecha o índice e devolve o foco ao controle que agora anuncia Documentos. [Documentos](documentos-820.png) |
| Voltar ao índice e selecionar Meu turno | A seção anuncia a situação do turno da pessoa da fixture. O foco volta ao controle que indica Meu turno. [Meu turno](meu-turno-820.png) |

A seleção de Documentos por teclado passou em 320, 390, 768, 820, 1024 e 1440 px. A página manteve a largura do viewport em todos os estados medidos. A 390 px, o estado do primeiro objetivo do Plano termina em y=769 e a barra inferior começa em y=773. [Medidas do Chromium com a fixture](medidas.json) · [Composição comparada a R5/R9/R13](../visual-647f09f6/README.md)
