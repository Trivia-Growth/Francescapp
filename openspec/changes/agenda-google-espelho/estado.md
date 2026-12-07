# Estado do espelho institucional da Agenda

A Fase 1 do item 38 está em desenvolvimento no PR draft #333, com base `16afa6a8`. O último parecer independente avaliou `22727be6` e pediu ajustes antes da ativação. A Fase 2 aguarda a origem no item 42.

Os ajustes registram a intenção das escritas no Google antes do envio e impedem reabertura da leitura enquanto o resultado estiver incerto. A limpeza tenta retirar todas as ACLs revogáveis preservando o proprietário. O OAuth lê o interruptor administrativo no banco, na transação de autorização. A configuração exibe a pendência mais antiga e o resultado sanitizado do despacho. A concessão interna usada para compartilhar precisa corresponder ao usuário, à função e à concessão vigentes. Payload inválido entra em retentativa sem parar o despacho.

A revisão das provas afetadas confirmou:

- `pnpm run verificar:banco` passou na suíte afetada e no ensaio sobre o esquema de produção restaurado localmente. As marcas de autorização, fila, revogação e concorrência foram produzidas. Inclui Vault real local, grants cruzados, turno em andamento, cobertura, suspensão até a limpeza e sobrevivência da intenção à queda da transação de trabalho.
- Os testes focais usaram Google simulado para conclusão tardia de ACL e evento, tratamento de ACL divergente e continuidade com payload inválido. A verificação Deno de `agenda-google/index.ts` e do simulador passou.
- `FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- scripts/paridade-edge/agenda-espelho-integrado.sh` produziu `AGENDA_ESPELHO_CONSENTIMENTO_CRON_EDGE_OK`. O consentimento percorreu Edge, Auth, catálogo administrativo e Vault locais, com state expirado e revalidação no callback. A prova Cron–Edge entregou por loopback a mensagem gerada pelo pg_net e observou as falhas sanitizadas. O PostgreSQL descartável desfez a requisição antes da entrega de rede pelo pg_net.

A tarefa 1.5 aguarda reverificação independente do novo SHA. As migrations continuam acima da maior da main conferida, `20261215450100`. Conferir novamente no merge. A prova real com agenda@ e dados fictícios exige merge e autorização explícita. A Fase 2 aguarda o item 42. Nenhum acesso ao Google real nem a produção.
