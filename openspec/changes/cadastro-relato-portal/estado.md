# Estado — cadastro e relato no Portal

**Base e despacho:** `8511a4c2c4a53278f1d4e9db22088ba882b95484`, `ctx_88b4276b3acc`, LittleDev #59/2A. Branch local exclusiva `codex/59-2a-cadastro-relato-portal`. Desenho e arquivos da integração comunicados ao LittleDev (`msg_4e3c7750c269`).

**Última entrega concluída — 1.2.** Componente e contrato próprios. A área fictícia reutiliza a forma da projeção do Portal, apresenta uma etapa por vez e vincula a instância à assinatura da sessão e ao caso. Usa revisão salva para repetir o envio após perda de resposta. Consulta e comandos são fornecidos pela composição. Nenhuma rota foi registrada nesta entrega.

**Evidências locais.** `scripts/local/com-vez-js.sh pnpm exec vitest run web/cadastro-relato-portal.test.tsx` passou 3/3 em jsdom. Cobertura: conferência, foco, retomada em nova sessão simulada, repetição do mesmo comando de envio após resposta perdida, descarte de resposta tardia de outra sessão, perda de acesso durante gravação simulada e contrato estrito. `pnpm exec biome check` passou nos 3 arquivos TypeScript. Typecheck focal via `scripts/local/com-vez-js.sh pnpm exec tsc --project node_modules/tsconfig-59-2a.json` saiu 0. A configuração descartável estendia `web/tsconfig.json` e incluía somente o componente e seu teste, com as dependências transitivas. `pnpm exec openspec validate cadastro-relato-portal --strict` aprovou a change. `gh pr list --state open --json number,title,isDraft,files --limit 100` consultou 16 PRs, sem interseção com os caminhos entregues.

**Próximo passo — 2.1 com LittleDev.** Aprovar a composição e alocar a migration, conectar a sessão real, provar persistência por conta/caso e transação de envio, e ligar a leitura clínica do CM junto à 3B. O plano de riscos, a lista de arquivos compartilhados e a prova esperada estão em `design.md` e `tasks.md`.

**Decisões vigentes:** família já vinculada, projeção limitada a nome e nome de preferência, rascunho por conta/caso, original mantido cifrado sob alçada do CM. Autorização expressa do CM para autodeclaração de paciente adulto segue no link existente, conforme #41.

**Pendências:** janela, persistência e prova SQL/HTTP real, inspeção visual em viewport móvel, revisão independente do diff conectado e definição da incorporação com a 3B. Os testes com fixtures exercitam o comportamento do componente. Cifra, autorização efetiva, revogação transacional e idempotência da persistência permanecem sem evidência nesta entrega. Antes de dados reais, confirmar o ciclo do rascunho e os limites de uso. O primeiro corte termina no comprovante.
