# Estado — aviso-vinculo-profissional

**Atualizado em:** 13/12/2026 · **Branch:** `codex/59-3a-aviso-vinculo` · **Por:** Codex

## Onde está

Fatia 3A e correções dos P2 implementadas sobre `10cc7147`. A releitura `ctx_5d88e0ff7a4b` aprovou estaticamente o P2 de revogação no código `73b07fb7`. A prova SQL composta com o Plano passou. O PR draft #356 contém o planejamento original e o push da implementação aguarda o gate de banco.

## Última tarefa concluída

- Tarefa 2.2. `scripts/local/com-vez-js.sh pnpm exec vitest run web/tela-ficha-cliente.test.ts` passou com 23 testes, incluindo caso retido, recusa com BFF, ausência sem BFF e resposta tardia cancelada. A abertura espera a leitura por ID e usa o fluxo existente de descarte e retorno quando o caso foi revogado. A navegação de ficha já aberta segue seu fluxo anterior.
- Evidência parcial da tarefa 3. Às 19h28 de 13/12, o script focal descartável terminou com código 0 na sequência Nome → Plano local `444ffa6e` (blob `377fa31d`) → 3A → 3A → prova funcional → reversão/reaplicação → prova funcional. O log `composta-73b07fb7-r3.log` registrou dois `AVISO_VINCULO_PROFISSIONAL_OK` e um `REVERSAO_AVISO_VINCULO_PROFISSIONAL_OK`. O ensaio anterior encontrou a ausência da configuração explícita do Plano na fixture e um erro de sintaxe no teste de reversão. As correções ficaram nos arquivos de prova.

## Próximo passo

- Tarefa 3. Executar `FFCM_BANCO_PARALELO=1 pnpm run verificar:banco` na próxima janela do LittleDev, incluindo o ensaio e a reversão sem o Plano. Só depois do gate enviar a implementação ao PR draft.

## Bloqueadores

- Janela devolvida depois da prova composta. Restava cerca de 1m30, abaixo do tempo observado em duas restaurações de referência, que o gate requer. `verificar:banco`, a prova sem Plano e o push aguardam novo repasse. A prova conectada de revogação está no roteiro da tarefa 5 e exige janela separada.

## Decisões vigentes nesta mudança

- Ordem confirmada pelo LittleDev: Plano #353 → SQL 3A `20261219400000` → API e cliente v2. O leitor pede `x-avisos-versao: 2`, a API atesta a disponibilidade efetiva de Tarefas, e o legado mantém enum e paginação anteriores. Restaurar primeiro a API legada em caso de rollback. A navegação usa somente leituras por ID já autorizadas. O aviso usa somente o canal interno.

## Pendente de confirmação do solicitante

- Nenhuma.
