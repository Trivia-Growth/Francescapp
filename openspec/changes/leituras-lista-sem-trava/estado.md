# Estado — leituras-lista-sem-trava

**Atualizado em:** 06/12/2026 · **Branch:** `claude/tela-lista` · **Por:** Claude (worker Orca)

## Onde está

Fatia 1 da lista. As leituras da carteira e de Etapas passaram para a porta de sessão sem trava, com prova sobre o esquema de produção e medição local. Falta a revisão independente.

## Última tarefa concluída

- `tasks.md` 1.4: medição antes e depois na pilha local (slot 3), Administradora fictícia (conta Google), 5 rodadas da Lista:
  - `POST /api/pacientes/casos`: mediana de 292 → 213 ms (−27%);
  - soma do `rpc` por abertura: 547 → 437 ms;
  - tela: 1.161 → 1.095 ms.
- Evidência de banco: `pnpm run verificar:base-producao` deu exit 0. São todas as migrations novas mais todas as provas `*_producao`, incluindo a nova.

## Próximo passo

- 1.5: revisão independente; depois `verificar:ativacao` e CI.
- Fatia 2 (`api.tela_lista`) e a fatia sistêmica (abaixo), a combinar com a coordenação.

## Bloqueadores

- Revisão independente pendente.
- Nada em produção (pedido da coordenação, 06/12/2026).

## Decisões vigentes nesta mudança

- Só leituras saem da porta com trava. A escrita (`registrar` de Etapas) continua nela (D3 de `consulta-sessao-por-pedido`).

## Pendente de confirmação do solicitante

- **Achado sistêmico:** cerca de 25 RPCs de leitura ainda usam a porta com trava. Na própria tela da lista estão `relatorio_mensal_familia` (lembretes, pedido 2,6 vezes por abertura) e `revisao_plano`. Na Central, `operacao_atencao` e `operacao_indicadores`; na Ficha, `ficha_equipe_leitura`; além de `meus_casos` e `agenda_periodo`. Com elas, `sessao_nativa` ainda roda 5 vezes por abertura da Lista. Proposta: uma fatia que leve todas as leituras para a porta sem trava, por domínio, ou a admissão única das telas agregadas (`tela_lista`, `tela_ficha`).
