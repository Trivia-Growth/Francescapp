# Estado — assistente-dar-acesso

**Atualizado em:** 06/12/2026 · **Branch:** `claude/assistente-dar-acesso` · **Por:** Claude (worker Orca, item 34)

## Onde está

Spec curta (FR-125), execução do plano e tela do assistente escritas. Falta a prova conectada por perfil na pilha local, as capturas e a revisão independente.

## Última tarefa concluída

- `tasks.md` 2 — execução do plano (`web/dar-acesso-execucao.ts`).
- Evidência: `scripts/local/com-vez-js.sh pnpm exec vitest run web/dar-acesso-execucao.test.ts` → 13/13 (ordem conta → casos, reconhecimento automático só do próprio resultado, pergunta concreta para reserva aberta e resultado alheio, parada no primeiro incerto sem repetir, Google/Família adiados, Financeiro por Google pelo convite, operação de conta guardada na chave da tela Acessos, procura de conta existente). `pnpm run verificar:rapido` verde.

## Próximo passo

- `tasks.md` 3 e 4: conferir a tela na pilha local (`pnpm run pilha rodar plano`) com a prova conectada por perfil e capturas 390/1440.

## Bloqueadores

- Nenhum. Nenhuma migration nem rota nova; nada em produção.

## Decisões vigentes nesta mudança

- 06/12/2026 — Orquestrar as rotas existentes, sem afrouxar regra (design.md, decisão 1).
- 06/12/2026 — Casos de quem entra por Google e da Família nova ficam para depois da primeira entrada/código, com o assistente reconhecendo a conta pelo e-mail (decisões 2 e 3).
- 06/12/2026 — CM: só contas existentes, equipe e família dos casos que gere (decisão 4, D3).
- 06/12/2026 — Princípio do dono (mensagem da coordenação): um passo de cada vez, indicador de passo, voltar sem perder o preenchido, exemplos esmaecidos nos campos.

## Pendente de confirmação do solicitante

- Nenhuma de regra. A oferta de Família só por e-mail e senha é restrição de tela (design.md, decisão 2).
