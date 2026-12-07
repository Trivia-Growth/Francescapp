# Estado do espelho institucional da Agenda

A Fase 1 continua no PR draft #333, com base `16afa6a8`. Os dois pareceres sobre `83b5b410` confirmaram a suspensão conservadora, a recuperação da preparação, o isolamento da provisão inicial, a observação durável da ACL e as retiradas condicionais. Esta rodada corrige os dois P2 locais.

Depois do commit de início, a Edge confere de novo o prazo antes de chamar o transporte. A fila registra `prazo_antes_envio` quando a expiração comprovadamente impediu a chamada e revalida a elegibilidade na retentativa. Depois de uma chamada sem confirmação, mantém a reconciliação. Para confirmar ausência de evento ativo, o despacho valida o proprietário da agenda e lê uma coleção completa com acesso de proprietário em cada página. Perda de acesso ou paginação incompleta mantém a suspensão.

## Evidências locais

- O Vitest passou 21 cenários focais em dois arquivos, com Google simulado. Inclui expiração durante o commit de início sem chamar o transporte, expiração no transporte com resultado incerto, evento ativo em página posterior, perda de acesso durante a paginação e rejeição de coleção incompleta. Deno para `agenda-google/index.ts` e OpenSpec estrito passaram.

- `FFCM_BANCO_PARALELO=1 pnpm run verificar:banco` passou na suíte afetada, 1 de 1, e no ensaio de 104 arquivos sobre o esquema restaurado localmente. A marca `AGENDA_ESPELHO_PRAZO_SEM_ENVIO_OK` confirma que o registro de início é liberado pelo resultado comprovado e que uma concessão que deixou de ser elegível bloqueia o compartilhamento na retentativa. As marcas de autorização, fila, revogação, concorrência, ACL durável e provisão isolada continuam passando.
- O ensaio integrado de consentimento e Cron–Edge com loopback foi verificado no SHA anterior `83b5b410`.

## Próximos gates

A tarefa 1.5 aguarda a reverificação independente de padrões e aderência no SHA publicado. A migration mais alta de `origin/main` conferida foi `20261215450100`. Conferir novamente no merge. O item 43 decide a recuperação de agenda materializada com resultado indeterminado, que continua sob suspensão. A origem da importação da Fase 2 aguarda o item 42. HTTPS externo, política Workspace, convite e API Google real exigem merge e autorização explícita para prova com dados fictícios.
