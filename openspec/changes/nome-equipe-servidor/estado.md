# Estado — nome-equipe-servidor

**Atualizado em:** 13/12/2026 · **Branch:** `claude/nome-servidor` (empilhada no #351, `codex/61-identificacao-equipe`) · **Por:** Claude (worker Orca)

## Onde está

Parte 1 implementada (tarefas 1.1, 1.2, 1.4, 1.5). Prova SQL (1.3) escrita e na fila da trava `ffcm-banco`. Parte 2 espera o #349 (decisão da coordenação de 13/12/2026: não editar `web/concessao-equipe.tsx` nem `entrada-concessoes-equipe-nativa.ts` antes).

## Evidência

- Vitest focal: `cifra-autenticada.test.ts` (20, inclui vetor gerado pelo código anterior), contratos e convite (50), `financeiro-concessao-nativa.test.ts` (9), `habilitacao-crise-nome.test.ts` + `habilitacao-plano-crise.test.ts` (8), `financeiro-concessao-administracao.test.ts` (13 com a anterior).
- `pnpm run verificar:rapido`: typecheck ok; lint ok após `biome --write`. `typecheck:deno` rc=0 (com `~/.deno/bin` no PATH).

## Decisões vigentes

- Opt-in `com_nome` no banco e na Edge (design D3); ordem de publicação migration → Edge → site; reversão na ordem inversa.
- Arquivos compartilhados com #335/#348/#349/#353 (`rpc.ts`, `cifra-autenticada.ts`, `identidade.ts`) recebem só acréscimos; rebasear quando eles entrarem. Migration acima de 20261219100000 (#349); renumerar no merge se preciso.

## Bloqueadores e pendências

- Prova SQL: aguardando vaga na trava de banco (rodada `--todos` de outra frente à frente).
- Capturas e revisão independente: pendentes.
- Parte 2: depende do merge do #349.
