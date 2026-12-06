# Estado — bff-ficha

**Atualizado em:** 06/12/2026 · **Branch:** `claude/bff-ficha-spec` · **Por:** Claude (worker Orca, item 32)

## Onde está

Só a especificação: proposta, design, specs e tarefas da tela da ficha em um pedido (BFF por tela). Nenhum código, migration ou chamada à produção.

## Última tarefa concluída

- `tasks.md` 0.1 — especificação.
- Evidência: `openspec validate bff-ficha --strict` → "Change 'bff-ficha' is valid" (06/12/2026). Inventário montado pelo código da `origin/main` `56d6b7e4` (`web/main.ts`, `web/visao-caso.tsx`, `encaminhamento-api.ts`) e pelos números de produção de 05/12; ainda não confirmado por perfil na pilha (tarefa 1.1).

## Próximo passo

- `tasks.md` 1.1 — inventário por perfil com prova na pilha local, confirmando a matriz da decisão 6 do design.

## Bloqueadores

- Respostas do dono às três pendências abaixo (bloqueiam o grupo 2, não o grupo 1).
- Dependências para o ganho completo: ponto único de autenticação, PR #258 (cofre em 60 s), regra assinada por prefixo (o `netlify.toml` já tem 200 blocos e o limite comprovado é 199). Chaves assimétricas do Auth em produção exigem autorização do dono.

## Decisões vigentes nesta mudança

- Dono, 06/12/2026: BFF = Edge `api`, uma chamada por tela; token de 15 min validado localmente com renovação; revogação pode levar até 15 min.
- Design: duas rotas (primeira dobra e blocos sob demanda); agregadora `api.tela_ficha` sobre uma função interna de regra por bloco; sessão admitida uma vez no banco, sem trava; um atestado; auditoria por paridade; Financeiro negado antes dos blocos; família na fatia 2; virada por interruptor por perfil, sem queda automática para as rotas antigas.

## Pendente de confirmação do solicitante

- Os 15 min como teto só para decisões da Edge, mantendo a checagem no banco (revogação imediata na ficha).
- Família na mesma rota (`audiencia: "familia"`) em vez de rota própria.
- Auditoria por paridade até decisão sobre reduzir eventos de leitura.
