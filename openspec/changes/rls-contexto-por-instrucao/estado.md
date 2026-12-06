# Estado — rls-contexto-por-instrucao

**Atualizado em:** 06/12/2026 · **Branch:** `claude/rls-contexto-por-instrucao` · **Por:** Claude (worker Orca)

## Onde está

A migration, a prova de paridade e a medição estão prontas. A prova e a medição rodaram sobre o esquema de produção com exit 0. A revisão independente deu PASS com ressalvas, já tratadas, e a bateria RLS inteira foi executada (ver 1.6). Falta a ativação.

## Última tarefa concluída

- `tasks.md` 1.6 e 1.7a.
- Evidência:
  - `RC_CATALOGO_OK`, `RC_PARIDADE_OK 150 comparacoes`, `RC_CHAMADAS_POR_INSTRUCAO_OK contexto_acesso_vigente=4 (2 linhas)`;
  - medição de antes e depois nas tarefas.

## Próximo passo

- 1.7b: ativação e CI.

## Bloqueadores

- Nada em produção. A aplicação depende do merge e do release autorizado.

## Decisões vigentes nesta mudança

- Coordenação, 06/12/2026:
  - A2 entra antes da tela única (B);
  - lista fechada, asserção de contagem, nenhuma chamada direta restante;
  - outras funções por linha só listadas (ver proposta).

## Pendente de confirmação do solicitante

- Nenhuma.
