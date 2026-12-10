# Estado da importação da Agenda pessoal

Base `fface68b7017`, worktree exclusiva `/home/lucas/worktrees/importacao-agenda-pessoal` na VM e PR [#335](https://github.com/Trivia-Growth/Francescapp/pull/335) em draft. Item 42 e1737/e1798/e1806 fecha titular exclusivo, calendário pessoal primário e ausência de caso. Escopo OAuth de leitura dos eventos de calendários próprios, com consulta fixa ao primário e cadastro futuro de cliente OAuth próprio.

- 1.1 concluída. OpenSpec estrito passou e o desenho inicial está publicado.
- 1.2 e 1.3 em implementação local. Compromisso privado com título cifrado, seleção unitária explícita em prévia de cinco minutos, revalidação da revisão e da geração, cancelamento e remoção local confirmados. Há testes novos de OAuth e do adapter Google com seis casos no total, todos passados. Os dados de título e horários são limpos na retirada/cancelamento e a referência técnica mínima é preservada para deduplicação.
- Há roteiro integrado Edge–Auth–Vault–Google simulado e prova SQL sobre o esquema restaurado. O resultado dessas provas e a verificação final do diff ainda estão pendentes. Aguardar a janela combinada com a coordenação antes de stack isolada ou gate pesado e antes do push com migration conforme o fluxo do repositório.
- Restam revisar os dois eixos, publicar o candidato validado no draft e observar checks. O preview legado `ffcmapp-old` falhou no commit inicial do draft, e os checks de ativação/banco ficaram pulados por ser draft. Operações externas de homologação permanecem fora da autorização atual.
