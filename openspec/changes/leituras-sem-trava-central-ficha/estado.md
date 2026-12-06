# Estado — leituras-sem-trava-central-ficha

**Atualizado em:** 06/12/2026 · **Branch:** `claude/leituras-sem-trava-central-ficha` · **Por:** Claude (worker Orca)

## Onde está

A Central e a Ficha (retrato e relatos) passaram para a porta de sessão sem trava, com as provas sobre o esquema de produção. Falta a revisão independente.

## Última tarefa concluída

- `tasks.md` 1.4a: ressalvas da revisão tratadas.
- Evidência, depois das correções: `pnpm run verificar:base-producao` deu exit 0, com todas as migrations novas e todas as provas `*_producao`, incluindo as duas novas. Na Central, o encerramento e a revogação concorrentes valeram na hora, porque a leitura não segura nada na concessão, e o pedido seguinte negou.

## Próximo passo

- 1.4b: ativação e CI, depois que o #284 entrar.
- Próximos PRs da fatia sistêmica: lembretes (relatório mensal, revisão do plano), `meus_casos`, agenda e compromissos, e o resto.

## Bloqueadores

- O #284 entra antes. Nada em produção.

## Decisões vigentes nesta mudança

- Lista fechada de leituras em `central_admitir`; qualquer outra operação fica com trava (D3).

## Pendente de confirmação do solicitante

- Nenhuma.
