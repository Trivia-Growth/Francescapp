# Estado da importação da Agenda pessoal

## Retomada pelo item 62

O PR [#335](https://github.com/Trivia-Growth/Francescapp/pull/335) permanece ativo no HEAD público `879be244`, com selo, ativação, banco amplo, provas Edge e Qualidade 49190236965 sobre `10cc7147`. Os pareceres prévios e a Qualidade do candidato `be126c4a` mantêm sua atribuição. A prova do espelho em `879be244` confirmou a consulta com o interruptor desligado e a falha fechada sem a concessão SET-only do D8 na pilha fictícia.

O candidato local incorpora `8511a4c2` (Anamnese #347) por merge sem conflitos. A Home reservou `20261219205000` para a Agenda após a máxima aplicada `20261219200000` e antes dos lotes Fotos, Convite, Plano e Aviso de vínculo. A migration renomeada conserva os bytes de `20261219300000`, e o seletor de banco aponta para o novo nome.

Na próxima janela da Home, renovar o selo, provar a nova ordem e a autorização no banco, atualizar as provas afetadas e conferir a Qualidade do merge ref renovado. A publicação e a homologação fictícia autorizadas no item #62 ainda dependem da janela e dos insumos operacionais. A proteção de disponibilidade, os acessos D8 e a configuração de um alvo isolado continuam em planejamento.

## Evidências registradas durante o desenvolvimento do #335

Base `fface68b7017`, worktree exclusiva `/home/lucas/worktrees/importacao-agenda-pessoal` na VM e PR [#335](https://github.com/Trivia-Growth/Francescapp/pull/335) em draft. Item 42 e1737/e1798/e1806 fecha titular exclusivo, calendário pessoal primário e ausência de caso. Escopo OAuth de leitura dos eventos de calendários próprios, com consulta fixa ao primário e cadastro futuro de cliente OAuth próprio.

- 1.1 concluída. OpenSpec estrito passou e o desenho inicial está publicado.
- 1.2 e 1.3 concluídas no candidato corrigido. Compromisso privado com título cifrado, prévia de cinco minutos e seleção explícita, revalidação da revisão e da geração, cancelamento e remoção local confirmados. A remoção limpa título e horários e conserva a referência técnica mínima para deduplicação. Leitura e OAuth simulados passaram 6/6. UI de seleção/desconexão e regressões do OAuth existente passaram 21/21 em três arquivos.
- Na VM, `pnpm run verificar:banco` passou no SHA `38b8c3be`, com 1/1 suíte afetada e 115 arquivos no ensaio sobre o esquema restaurado. Marcadores `AGENDA_IMPORTACAO_TITULAR_ESTADO_REVOGACAO_OK` e `AGENDA_IMPORTACAO_CONCORRENCIA_OK`. A migration aplicou refs e grants pelos respectivos papéis donos.
- A repetição Edge–Auth–Vault–Google simulado de `f07ec7f6` passou no slot 3, com 401 depois de revogar a sessão e zero mutações de calendário. Slot liberado. Essa evidência antecede as correções dos pareceres e serve como referência.
- Os dois pareceres sobre `f07ec7f6` pediram validação da sessão Auth no aceite, descarte de dados privados e saída padrão da Agenda ao perder sessão, e retorno OAuth normalizado para cancelamento e reautorização. Correções da rodada implementadas. Dois arquivos de testes focais passaram 14/14 e os ensaios revisados exercitam expiração/ausência de sessão no banco, recusa de Administradora e expiração, desconexão e revogação durante consulta do aceite na Edge.
- Banco corrigido em `4ccd498f`: `pnpm run verificar:banco` passou 1/1 e o ensaio de 115 arquivos do esquema restaurado terminou com código zero. Marcas `AGENDA_IMPORTACAO_AUTH_NO_ACEITE_OK`, `AGENDA_IMPORTACAO_TITULAR_ESTADO_REVOGACAO_OK` e `AGENDA_IMPORTACAO_CONCORRENCIA_OK`.
- Edge em `0d120846`: `FFCM_PILHA_SLOT=3 FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- scripts/paridade-edge/agenda-importacao-integrada.sh` passou com as marcas de recusa da Administradora, sessão Auth expirada durante aceite, desconexão e revogação durante aceite e Google simulado sem mutação. Comprovou 401 na expiração e revogação após a consulta pendente e preservou o que já era do titular. Slot liberado e contêineres próprios removidos. Pico do host 9,95 GiB, com mínimo disponível de 7,65 GiB. A diferença para o SHA do banco é somente a oferta de reautorização na UI e seu teste focal, que passou 3/3.
- 1.4 aguarda a reverificação independente dos dois eixos sobre o candidato publicado. O PR segue draft. A autorização atual cobre provas locais, push e atualização do draft. A homologação externa continua pendente de autorização.
