# Estado

Trabalho iniciado na base `ea2fa244`, para priorizar a primeira leitura de Seu dia e instrumentar o retorno Google. Em verificação no servidor com dados fictícios. A comparação de cascatas usa uma revisão isolada da base. Sem operações de publicação.

O PR #207 está em draft. A revisão independente de `5dd18c54` encontrou liberação prematura na reabertura em cache e comentário desatualizado. O ajuste usa a conclusão do resumo vigente e a geração da consulta de avisos, com cobertura adicional para reabertura, troca de audiência e retorno Google divergente.

## Comparação local

`zz-cascata` passou nos 27 cenários em cada revisão, sob a trava `testes`, com Chromium, dados fictícios, três repetições e atraso fixo de 300 ms. Entre `ea2fa244` e `27b7504a`, os pedidos antes da última resposta de resumo/avisos caíram de seis para quatro depois da sessão. Os recortes que disputavam essa janela caíram de dois para zero. O resumo apareceu no DOM em mediana de 451 → 434 ms após a resposta de sessão, enquanto a última resposta dos recortes passou de 416 para 763 ms. O ganho de latência do DNS depende de prova conectada.

As provas focadas no servidor passaram para carregamento parcial, renovação semanal, reabertura com resumo guardado e troca de audiência com resposta de aviso em voo. No Chromium, Familiar abriu só a própria carteira e a volta da ficha preservou foco e rolagem. O POST Google simulado carregou o fluxo, registrou as quatro marcas em ordem e emitiu uma única dica DNS na intenção. O retorno divergente não pediu sessão, não registrou marcas e descartou a medição da tentativa. O selo e a CI do HEAD são acompanhados no PR #207.

A prova de abertura confirma que Agenda e resumo podem estar em voo juntos e que Casos reaproveita a lista iniciada após o retorno do resumo.
