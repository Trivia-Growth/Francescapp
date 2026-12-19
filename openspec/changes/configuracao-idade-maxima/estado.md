# Estado — configuracao-idade-maxima

**Atualizado em:** 05/12/2026 · **Branch:** `claude/configuracao-idade-maxima` · **Por:** Claude (worker Orca)

## Onde está

Idade máxima de 60 s e falha fechada dos interruptores implementadas, com testes. Falta a revisão independente e a CI.

## Última tarefa concluída

- `tasks.md` 1.2: testes.
- Evidência:
  - `pnpm exec vitest run netlify supabase/functions web --maxWorkers=2`: 376 arquivos e 2.558 testes passaram, 22 pulados (os que exigem pilha local).
  - Os testes de roteamento `barreira-tarefa-rota`, `equipe-barreira-rota` e `concessoes-equipe-rota` passaram a simular banco confirmado sem a chave.
  - O teste `ambiente-isolate.test.ts` agora espera falha fechada.

## Próximo passo

- 1.3: abrir o PR e pedir a revisão independente.

## Bloqueadores

- Revisão independente pendente.

## Decisões vigentes nesta mudança

- Idade máxima e falha fechada para os interruptores `ffcm.*` (coordenação, 05/12/2026). Substitui a regra de 11/11/2026 de cair no padrão de ambiente quando o banco não responde.

## Pendente de confirmação do solicitante

- Nenhuma. O impacto sob swap na Nano está registrado na `proposal.md`.
