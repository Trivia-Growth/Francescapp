# Estado — aviso-vinculo-profissional

**Atualizado em:** 13/12/2026 · **Branch:** `codex/59-3a-aviso-vinculo` · **Por:** Codex

## Onde está

Fatia 3A e correções dos P2 implementadas sobre `10cc7147`. O PR draft #356 contém o planejamento original. O código permanece no checkout até a revisão e o gate de banco.

## Última tarefa concluída

- Tarefa 2.1. Os três arquivos focais `aviso-nativo.test.ts`, `avisos.test.ts` e `tela-ficha-cliente.test.ts` passaram com 31 testes. A repetição do arquivo da ficha após limitar o mapeamento do cabeçalho passou com 14 testes. `pnpm run verificar:rapido` e `pnpm exec openspec validate aviso-vinculo-profissional --strict` passaram. As âncoras e a reversão textual da RPC foram conferidas contra o dump SQL, sem executar banco.

## Próximo passo

- Tarefa 3. Após revisão do delta de `f6094836` até o HEAD, reexecutar `scripts/testar-aviso-vinculo-profissional-producao-local.sh` na base descartável com a migration do Plano local `444ffa6e` (blob `377fa31d`) após Nome e antes da 3A. Executar `FFCM_BANCO_PARALELO=1 pnpm run verificar:banco` antes do push. O ensaio corrente sem o Plano também verifica a reversão.

## Bloqueadores

- A rodada anterior aos P2 aplicou Nome → Plano → 3A → 3A, mas a fixture falhou ao tentar vincular uma conta Financeiro. A fixture passou a autenticar Financeiro sem vínculo. A rodada do reteste saiu com 75 por ocupação de Fotos. Nesta etapa o banco ficou fora da janela. A prova composta, a reversão e o roteiro conectado seguem pendentes, assim como a releitura independente do delta corrigido.

## Decisões vigentes nesta mudança

- Ordem confirmada pelo LittleDev: Plano #353 → SQL 3A `20261219400000` → API e cliente v2. O leitor pede `x-avisos-versao: 2`, a API atesta a disponibilidade efetiva de Tarefas, e o legado mantém enum e paginação anteriores. Restaurar primeiro a API legada em caso de rollback. A navegação usa somente leituras por ID já autorizadas. O aviso usa somente o canal interno.

## Pendente de confirmação do solicitante

- Nenhuma.
