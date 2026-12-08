# Estado do espelho institucional da Agenda

A Fase 1 segue no PR #333. Os dois pareceres aprovaram o núcleo em `28a1f003`. A integração com a main `e4cae840` herda a estabilização do teste de data do Diário e renumera as três migrations da Agenda para `20261217100000`, `20261217100100` e `20261217100200`. O conteúdo SQL e a ordem espelho, OAuth e Cron são os mesmos do candidato aprovado.

Depois do commit de início, a Edge confere de novo o prazo antes de chamar o transporte. A fila registra `prazo_antes_envio` quando a expiração comprovadamente impediu a chamada e revalida a elegibilidade na retentativa. Depois de uma chamada sem confirmação, mantém a reconciliação. Para confirmar ausência de evento ativo, o despacho valida o proprietário da agenda e lê uma coleção completa com acesso de proprietário em cada página. Perda de acesso ou paginação incompleta mantém a suspensão.

## Evidências locais

- O Vitest passou 21 cenários focais em dois arquivos, com Google simulado. Inclui expiração durante o commit de início sem chamar o transporte, expiração no transporte com resultado incerto, evento ativo em página posterior, perda de acesso durante a paginação e rejeição de coleção incompleta. Deno para `agenda-google/index.ts` e OpenSpec estrito passaram.

- `FFCM_BANCO_PARALELO=1 pnpm run verificar:banco` passou na suíte afetada, 1 de 1, e no ensaio de 104 arquivos sobre o esquema restaurado localmente. A marca `AGENDA_ESPELHO_PRAZO_SEM_ENVIO_OK` confirma que o registro de início é liberado pelo resultado comprovado e que uma concessão que deixou de ser elegível bloqueia o compartilhamento na retentativa. As marcas de autorização, fila, revogação, concorrência, ACL durável e provisão isolada continuam passando.
- O ensaio integrado de consentimento e Cron–Edge com loopback foi verificado no SHA anterior `83b5b410`.

## Próximos gates

A tarefa 1.5 aguarda os gates do candidato integrado. A maior migration da main na integração era `20261216500000`. Conferir novamente no merge. Pelo item 43, agenda materializada e eventos manuais são preservados sob suspensão enquanto o resultado for indeterminado. A restauração depende de confirmar a limpeza e a alçada, com intervenção autorizada quando necessária. Pelo item 42, a importação de agenda pessoal com consentimento de leitura separado segue para worktree e PR próprios após a integração da Fase 1. Aceite do solicitante, merge autorizado e prova externa com Google real continuam pendentes.
