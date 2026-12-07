# Estado do espelho institucional da Agenda

A Fase 1 do item 38 tem base `16afa6a8` de `origin/main` e PR draft #333. Consentimento da Administradora, fila privada, Cron, alta e baixa de eventos, retirada seletiva e restauração da ACL institucional estão no PR. O título usa o nome de preferência ou cadastrado. A descrição usa modalidade quando existe e mantém o campo livre de local no FFCMApp.

A tarefa 1.4 foi concluída. `pnpm run verificar:banco` cobre o banco restaurado localmente, com `AGENDA_ESPELHO_AUTORIZACAO_OK`, `AGENDA_ESPELHO_FILA_OK`, `AGENDA_ESPELHO_REVOGACAO_OK` e `AGENDA_ESPELHO_CONCORRENCIA_OK`. Os quatro arquivos Vitest afetados passaram com 14 testes, incluindo respostas perdidas do Google simulado, IDs estáveis, ACL individual e OAuth. O `deno check` de `agenda-google/index.ts` passou e a Edge local retornou 404 sem chave aceita nos dois caminhos prefixados do despacho.

A coordenação fará a revisão independente de padrões, spec, Google e dados de saúde. Confirmar numeração das migrations no merge. A prova real com agenda@ exige autorização explícita depois do merge, inclusive para credenciais, grants e dados fictícios. O PR segue em draft. Importação aguarda origem no item 42. Nenhum acesso ao Google real nem a produção.
