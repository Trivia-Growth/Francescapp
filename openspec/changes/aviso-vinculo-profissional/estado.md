# Estado — aviso-vinculo-profissional

**Atualizado em:** 13/12/2026 · **Branch:** `codex/59-3a-aviso-vinculo` · **Por:** Codex

## Onde está

Fatia 3A e correções dos P2 implementadas sobre `10cc7147` para o PR draft #356. As releituras `ctx_d1e661b176cd` e `ctx_5d88e0ff7a4b` aprovaram o contrato v2, o rollback e o último ajuste de revogação. As provas SQL composta e sem Plano passaram.

## Última tarefa concluída

- Tarefa 2.2. `scripts/local/com-vez-js.sh pnpm exec vitest run web/tela-ficha-cliente.test.ts` passou com 23 testes, incluindo caso retido, recusa com BFF, ausência sem BFF e resposta tardia cancelada. A abertura espera a leitura por ID e usa o fluxo existente de descarte e retorno quando o caso foi revogado. A navegação de ficha já aberta segue seu fluxo anterior.
- Tarefa 3. A composta Nome → Plano local `444ffa6e` (blob `377fa31d`) → 3A → 3A → prova funcional → reversão/reaplicação → prova funcional saiu 0, com duas marcas `AVISO_VINCULO_PROFISSIONAL_OK` e uma `REVERSAO_AVISO_VINCULO_PROFISSIONAL_OK` no log `composta-73b07fb7-r3.log`. Em `c4b3b13a`, `FFCM_BANCO_PARALELO=1 pnpm run verificar:banco` saiu 0. O log `verificar-banco-c4b3b13a.log` registrou a suíte sem Plano 1/1 e o ensaio da referência restaurada com 118 arquivos e marca `AVISO_VINCULO_PROFISSIONAL_OK`.
- Tarefa 4. As duas releituras independentes e a evidência do gate sustentam o roteiro e as decisões de integração do PR draft #356.

## Próximo passo

- Tarefa 5. A fixture e o [roteiro da prova conectada](prova-conectada.md) estão preparados. O modo opt-in reaproveita a bancada descartável do cadastro guiado e cobre repasse, destinos e revogação em Carteira com item retido. Executar na janela separada da coordenação.

## Bloqueadores

- A prova conectada aguarda reserva de banco do slot, build e Chromium. Apenas Biome, sintaxe de shell/JavaScript e validação OpenSpec foram verificados nesta preparação. A ativação do PR fica com a coordenação.

## Decisões vigentes nesta mudança

- Ordem confirmada pelo LittleDev: Plano #353 → SQL 3A `20261219400000` → API e cliente v2. O leitor pede `x-avisos-versao: 2`, a API atesta a disponibilidade efetiva de Tarefas, e o legado mantém enum e paginação anteriores. Restaurar primeiro a API legada em caso de rollback. A navegação usa somente leituras por ID já autorizadas. O aviso usa somente o canal interno.

## Pendente de confirmação do solicitante

- Nenhuma.
