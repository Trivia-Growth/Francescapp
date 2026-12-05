# Ficha da equipe · R5

Os comparativos mostram a referência à esquerda e a primeira dobra do build à direita. A prancha de 390 px usa um recorte da coluna de leitura da referência desktop. A captura integral da Visão mostra também o Plano de cuidado, a Rede, os Documentos, os Próximos passos e as Observações da família abaixo da dobra. [Original R5](../referencias/R5.png) · [390 px](comparativo-r5-390.webp) · [1440 px](comparativo-r5-1440.webp)

| Tela | 390 px | 1440 px | O que conferir |
| --- | --- | --- | --- |
| Visão | [Captura](visao-normal-390.webp) | [Captura](visao-normal-1440.webp) | Foto publicada, histórico por fonte, Plano com responsável, revisão e estado, Rede, documentos, tarefas e relato com autor e data. |
| Saúde | [Captura](saude-normal-390.webp) | [Captura](saude-normal-1440.webp) | Registros de avaliação e de diagnóstico com origem, data e distinção entre hipótese e confirmação. |
| Rede | [Captura](rede-normal-390.webp) | [Captura](rede-normal-1440.webp) | Um cartão por pessoa, iniciais, papéis cadastrados, contato e observação. |
| Rotina | [Captura](contexto-normal-390.webp) | [Captura](contexto-normal-1440.webp) | Categorias de rotina e recursos, edição e associação a objetivos pelo controle existente. |
| Pendências | [Captura](pendencias-normal-390.webp) | [Captura](pendencias-normal-1440.webp) | Sinal, próxima revisão e tratativa. A periodicidade usa a coluna de apoio no desktop. |
| Documentos | [Captura](documentos-normal-390.webp) | [Captura](documentos-normal-1440.webp) | Nome, categoria, disponibilidade, download e formulário de anexação conforme o acesso. |
| Linha do tempo | [Captura](linha-tempo-normal-390.webp) | [Captura](linha-tempo-normal-1440.webp) | Data em destaque, fonte, evento, audiência, filtros e paginação disponível na origem. |
| Cadastro | [Captura](cadastro-normal-390.webp) | [Captura](cadastro-normal-1440.webp) | Situação, responsável, dados e contatos com suas ações de edição autorizadas. |

## Roteiro do build

`scripts/prova-celular/estados-restantes.mjs <saída> visao,saude,rede,contexto,pendencias,documentos,linha-tempo,cadastro normal 320,390,1440 web/dist`, após `pnpm run build:web`, sob a guarda e a trava locais. A Visão usa um profissional vinculado fictício. As demais capturas usam um administrador fictício. Em Cadastro o roteiro usa “Conferir o que foi salvo” e aguarda a situação, o responsável e a lista de contatos antes da captura. O Chromium intercepta as respostas HTTP e bloqueia origens externas.

A prova passou nas três larguras, sem rolagem horizontal de página ou violações de CSP. Conferiu Cormorant Garamond e DM Sans carregadas e o WebP decodificado. O índice recolhido deixa o conteúdo direto à vista. A Visão consulta a prévia e mantém zero leituras do Diário até a primeira ação explícita. O roteiro entra em um Diário vazio, volta à Visão e abre o relato recém-disponível no Diário, com foco no registro. O cabeçalho faz uma leitura de retrato durante essa navegação. As outras seções não leem a prévia.

O original usa um cenário de acompanhamento diferente da fixture. A implementação usa nomes, estados, prazos, relatos e papéis de suas fontes. A carência de foto e especialidade dos integrantes continua registrada no OpenSpec.
