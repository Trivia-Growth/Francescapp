# Estado — leituras-sem-trava-agenda

**Atualizado em:** 06/12/2026 · **Branch:** `claude/leituras-sem-trava-agenda` · **Por:** Claude (worker Orca)

## Onde está

Agenda e as leituras de compromissos (caso e família) passaram para a porta de sessão sem trava, com as provas sobre o esquema de produção. A revisão independente deu PASS com ressalvas, e as ressalvas foram tratadas. Falta a ativação.

## Última tarefa concluída

- `tasks.md` 1.4a.
- Evidência: `pnpm run verificar:base-producao` deu exit 0 depois das correções da revisão, com todas as migrations novas e todas as provas `*_producao`. As correções foram: escritas medidas com um ator ainda sem trava, exigindo o evento da porta antiga; `pedir` com vínculo familiar vigente; e conteúdo de audiência e fila com dados fictícios.
- Primeira `verificar:ativacao` (HEAD anterior): exit 1 por `web/relatorio-mensal.test.tsx`, que não é tocado por esta mudança. O arquivo isolado passou duas vezes; é uma falha intermitente de tempo sob carga. A ativação vai ser repetida no HEAD novo.

## Próximo passo

- 1.4b/c: `verificar:ativacao` no HEAD novo, `verificar:pr`, `pr-pronto` e CI. Próximo domínio da fatia: a definir pela coordenação (avisos/rede da família, busca global, modelos de plano, progresso, catálogo da equipe, vínculos).

## Bloqueadores

- Nada em produção.

## Decisões vigentes nesta mudança

- Agenda é só leitura: troca integral da porta.
- Compromissos: lista fechada de leituras pela `acao` atestada; todo o resto mantém a porta com trava (D3).

## Pendente de confirmação do solicitante

- Nenhuma.
