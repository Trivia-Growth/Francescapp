# Estado da lista de Casos

Base `687fe7a`. Servidor no PR #180, com `FFCM_LISTA_CASOS_RICA=true` e migration `20261202213000`. O contrato foi entregue ao redesign. Etapa usa a RPC e a flag de catálogo do #179. A revisão independente do commit `0f57cf1` recebeu PASS e pediu os ajustes registrados na tarefa 1.5.

Última tarefa concluída 1.5. O backfill embaralhou a atribuição inicial e manteve a sequência para cadastros novos. O ensaio com `scripts/local/base-producao.sh`, em PostgreSQL 17.12 sobre cópia local do esquema de produção, rodou a migration em **507,0 ms**. A relação fictícia tinha **10.000 linhas e 14.630.912 bytes** incluindo índices. Dos 10.000 códigos únicos, 9.999 saíram da posição cronológica. A coordenação confirmou que produção tinha quatro linhas e 64 kB e aprovou o volume fictício como margem para o checkpoint.

Passaram os 11 testes de `lista-casos.test.ts` sob `com-trava testes` e `pnpm run verificar:banco scripts/testar-lista-casos-rica-local.sh`. A prova SQL confirmou responsável autorizado, recusas de alcance, administrador inativo, revogação, atestado vencido ou reutilizado, lotes inválidos e tetos de objetivos, tarefas e Agenda. Desconexão, vínculo retirado, evento de outro usuário ou turno de outro profissional não afetaram a projeção. O teto da Agenda conta só vínculos de eventos futuros recebidos na janela autorizada e publica `proxima_acao_estado: indisponivel` quando o resultado é inconclusivo.

A descrição do PR registra o selo final e a ativação, após a verificação. O consumo do estado indisponível pertence à integração das telas. A coordenação aplica a migration remota e faz merge no lote #178 e #179.
