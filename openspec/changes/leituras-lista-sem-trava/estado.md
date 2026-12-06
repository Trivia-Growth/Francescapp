# Estado — leituras-lista-sem-trava

**Atualizado em:** 06/12/2026 · **Branch:** `claude/tela-lista` · **Por:** Claude (worker Orca)

## Onde está

Fatia 1 da lista com as ressalvas da revisão independente tratadas. A migration foi renumerada para `20261214350000`, acima da maior da `main`, e a `main` está integrada. Ativação em curso.

## Última tarefa concluída

- `tasks.md` 1.5a: ressalvas da revisão.
- Evidência: `pnpm run verificar:base-producao` deu exit 0 depois de integrar a `main`, com todas as migrations novas e todas as provas `*_producao`.
  - Prova principal ampliada: sessão encerrada, vínculo revogado do Profissional e da Família dedicada, Família lendo Etapas com evento e rota.
  - Prova nova de concorrência com duas conexões reais: com a leitura em curso, outro leitor não é bloqueado e a porta antiga bloqueia. O encerramento e a revogação concorrentes **esperaram** a leitura em curso, e o pedido seguinte foi recusado.
- Medição local de 1.4 (a migration é a mesma): `POST /api/pacientes/casos` com mediana de 292 → 213 ms.

## Próximo passo

- 1.5b: `verificar:ativacao`, sair de draft e CI.

## Bloqueadores

- Nada em produção. O release do banco vai no lote da coordenação.

## Decisões vigentes nesta mudança

- Só leituras saem da porta com trava. A escrita (`registrar` de Etapas) continua nela (D3 de `consulta-sessao-por-pedido`).

## Pendente de confirmação do solicitante

- **Achado sistêmico:** cerca de 25 RPCs de leitura ainda usam a porta com trava. Na própria tela da lista estão `relatorio_mensal_familia` (lembretes, pedido 2,6 vezes por abertura) e `revisao_plano`. Na Central, `operacao_atencao` e `operacao_indicadores`; na Ficha, `ficha_equipe_leitura`; além de `meus_casos` e `agenda_periodo`. Com elas, `sessao_nativa` ainda roda 5 vezes por abertura da Lista. Proposta: uma fatia que leve todas as leituras para a porta sem trava, por domínio, ou a admissão única das telas agregadas (`tela_lista`, `tela_ficha`).
