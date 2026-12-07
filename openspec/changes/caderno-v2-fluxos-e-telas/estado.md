# Estado — caderno-v2-fluxos-e-telas

**Atualizado em:** 07/12/2026 · **Por:** Claude (worker Orca, item 35) · Relatório de origem: execução 1 do caderno v2 (automação, 07/12/2026).

## Onde está

PRs pequenos, um por defeito, a partir de `origin/main`. Tarefas 1 e 2 implementadas; 3 a 6 em seguida.

## Última tarefa concluída

- 2 — Tarefas sem "Conferir e liberar" a cada salvamento (branch `claude/caderno-v2-tarefas-trava`).
  - `conferirBarreiraTarefas` (`web/ciclo-tarefa-cuidado.ts`) roda o protocolo existente sem clique: consulta, reconhece os resultados já definidos (salvo/não salvo), encerra no máximo uma vez a reserva aberta e libera. Se outra reserva aparecer depois do encerramento (outro envio em curso, talvez noutra aba), não insiste e a tela oferece "Conferir de novo".
  - Tarefas: a conferência roda ao abrir e depois de cada gravação; a tela diz o que foi reconhecido ("Tarefa salva.", "A alteração enviada antes foi salva e já aparece na lista.", ou que algo não foi salvo). Contato de coordenação com tarefa: confere ali mesmo; com outro envio em curso, avisa e o rascunho fica na tela.
  - Revisão independente (07/12): reserva ABERTA (envio em curso, talvez noutra aba) não é mais encerrada sozinha; só "Conferir de novo" em Tarefas ou um segundo "Registrar contato" encerram, como o clique antigo. Resultado "não salvo" reconhecido no contato aparece também quando o contato não segue.
  - Mudança de comportamento consciente: antes, um resultado pendente exigia "Entendi, liberar as tarefas"; agora é reconhecido sozinho e informado na tela. Os resultados reconhecidos são definitivos (o servidor já decidiu salvo/não salvo); nada é regravado nem repetido.
  - Evidência: `scripts/local/com-vez-js.sh pnpm exec vitest run web/tarefas-responsavel.test.tsx web/tarefas-cuidado.test.ts web/contato-coordenacao.test.tsx` → 17/17; os 7 testes novos falham com o código anterior. Capturas antes/depois 390/1440 em `docs/auditoria-visual-2026-12/evidencias-caderno-v2/cm05-*` (bancada local com serviço dublê).

## Próximo passo

Tarefa 3 (Equipe com acesso).

## Bloqueadores e pendências

- Prova conectada (pilha local) das tarefas 1 e 2 ainda não executada; revisão independente pendente.
- Fora desta frente, para o dono: B1 (Adm sem vínculo escreve no Diário).

## Decisões vigentes

- Reaproveitar rotas e protocolos existentes; nada de migration ou permissão nova sem decisão.
