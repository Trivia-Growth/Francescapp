# Estado — jornada-familia-convite

**Atualizado em:** 13/12/2026. **Item:** LittleDev #59, primeira fatia. **Base:** `5311347d9ef51fa2e9e3f728a0a60b0df00893bf`. **Branch:** `codex/jornada-familia-convite-59`, worktree exclusiva `/home/lucas/worktrees/jornada-familia-convite-59` no host `lucas-trivia-dev`.

## Checkpoint e evidência

1.1. As duas provas existentes passaram sob `ffcm-banco`, com imagem PostgreSQL de produção sem rede e clusters descartáveis. `scripts/testar-convite-familiar-local.sh` cobre pré-autorização, ativação sem provisionamento, reenvio e recusa. `scripts/testar-jornada-familiar-local.sh` cobre admissão, vínculo, carteira, caso alheio, sessão inválida, revogação e grants. O log local está em `test-results/item-59/recorte-reaproveitavel-sql.log`. Auth, Vault e atestado usam fixtures nessas provas. A saída zero ainda não demonstra conexão HTTP, caixa local ou recebimento externo.

A rodada curta foi devolvida ao #57 e #48, recibos `msg_906ff17335e7` e `msg_fe4f5b6022a3`. A proposta e as evidências foram comunicadas à coordenação antes de implementar.

## Próximo passo

Preparar as dependências restritas à bancada, sem retirar os gates publicados. O link precisa unir o token Auth ao convite e à tentativa vigente. Conta ativa Família não recebe redefinição de senha. A próxima rodada de banco, pilha e Chromium será combinada em série com #48. O desenvolvimento posterior de etapas da família, equipe e primeiro plano fica fora desta mudança.

1.2. O Vitest focal do adapter de caixa passou 9/9. Cobre recusa antes da rede fora do loopback/porta de prova, flag isolada, destinatário externo, link de outra origem, mensagem neutra, recibo obrigatório e resultado de transporte incerto sem repetição automática. O HTTP da caixa ainda usa dublê nessa prova. A guarda corrigida usa só a configuração já catalogada, exige loopback e porta 55421 do Auth e entrega somente a endereços fictícios `.test`. O primeiro push foi recusado por dois nomes não catalogados, removidos antes do novo ensaio do adapter. A abertura do draft #348 foi confirmada. O commit com a integração ainda depende da validação conectada.
