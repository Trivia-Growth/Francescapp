# Estado do espelho institucional da Agenda

A Fase 1 continua no PR draft #333, com base `16afa6a8`. Os pareceres sobre `6e3f21bd` validaram OAuth, grants, concessão interna, isolamento de payload inválido e retirada da ACL conhecida. Esta rodada corrige as pendências de recuperação e reconciliação para reverificação nos dois eixos.

O diário confirma o início do envio separadamente da preparação. Ao recuperar uma intenção ainda preparada, a fila volta a validar conta, concessão e vínculos. Uma única tentativa de provisão inicial sem dados nem compartilhamento pode ser isolada. Sua marca fica rastreável e a nova geração usa outra marca. A observação da ACL e o início de sua retirada sobrevivem à queda da transação de trabalho. A limpeza confirma 404 com `dataOwner` e acesso de proprietário e usa ETags para proteger versões restauradas. Uma retirada indeterminada de ACL continua em reconciliação, com a restauração bloqueada.

## Evidências locais

- `pnpm run verificar:banco` passou na suíte afetada, 1 de 1, e no ensaio com o esquema de produção restaurado localmente. O SQL provou os grants cruzados, o Vault local, a carga vigente e futura, o turno em andamento, a cobertura, a limpeza seletiva e o bloqueio na revogação. Produziu também `AGENDA_ESPELHO_PROVISAO_ISOLADA_OK` e `AGENDA_ESPELHO_OBSERVACAO_DURAVEL_OK`. O segundo registro usa duas conexões para confirmar os diários, derrubar a transação de trabalho e verificar que a confirmação da ACL continua bloqueada.
- O Vitest passou 17 cenários focais em dois arquivos, com Google simulado. Inclui a conclusão tardia de uma criação isolada, a perda de acesso confundida com 404, a execução condicional de uma retirada atrasada e a reconciliação de ACL mesmo depois de ausência numa nova leitura. A checagem Deno de `agenda-google/index.ts` e a validação OpenSpec estrita passaram.

- `FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- scripts/paridade-edge/agenda-espelho-integrado.sh` produziu `AGENDA_ESPELHO_CONSENTIMENTO_CRON_EDGE_OK`. Usou Auth, catálogo administrativo, Vault e Deno locais, com Google simulado, state expirado, revalidação no callback e entrega por loopback da mensagem gerada pelo pg_net.

## Próximos gates

A tarefa 1.5 aguarda a reverificação independente de padrões e aderência no SHA publicado. A migration mais alta de `origin/main` conferida foi `20261215450100`. Conferir novamente no merge. A substituição ou exclusão de agenda materializada permanece suspensa até decisão no item 43. A prova real com agenda@ usa dados fictícios e exige autorização explícita após o merge. A origem da importação da Fase 2 aguarda o item 42.
