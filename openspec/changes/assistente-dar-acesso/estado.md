# Estado — assistente-dar-acesso

**Atualizado em:** 07/12/2026 · **Branch:** `claude/assistente-dar-acesso` · **PR:** #302 · **Por:** Claude (worker Orca, item 34)

## Onde está

Assistente da Administradora (4 passos) e do CM responsável (3 passos, em "Meus casos") prontos e provados de ponta a ponta na pilha local. Revisão independente feita e achados corrigidos. Ativação executada (abaixo).

## Última tarefa concluída

- `tasks.md` 4 — prova conectada por perfil e capturas; 5 parcial (revisão).
- Evidência:
  - `FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- scripts/e2e-conectado/dar-acesso.sh` → `DAR_ACESSO_E2E_OK` (07/12/2026, GoTrue/PostgREST/Vault/Deno locais, commit `cbf90b74` + ajuste de texto do log). A: Profissional novo por e-mail e senha com a Marina (conta + vínculo com motivo cifrado; Gabriel não; sem nenhuma pergunta de conferência). B: Família nova → casos adiados; após o código, reconhecida pelo e-mail e ligada à Marina (`/api/familiar/pacientes`). C: Google → `aguardando_google`; mesmo e-mail explica que falta a 1ª entrada. D: Financeiro interno no banco, zero vínculos. E: CM liga Ana (equipe) e Helena (família) ao Gabriel pela tela; Marina não é oferecida; endereço administrativo não monta a tela. F: 403 exato (com controles positivos 200) para profissional comum, Financeiro e Família no catálogo, acesso da família, lista e criação de Acessos e vínculo de equipe; CM no caso alheio 403; contagens de `acesso_paciente`, `acesso_gerenciado` e `concessao_equipe` inalteradas.
  - `scripts/local/com-vez-js.sh pnpm exec vitest run web/dar-acesso-execucao.test.ts` → 15/15. `pnpm run verificar:rapido` verde.
  - Capturas 390/1440 em `docs/auditoria-visual-2026-12/evidencias-dar-acesso/`.
  - Revisão independente (subagente, só diff e escopo): nenhum afrouxamento de autorização; corrigidos: diálogo do CM fecha ao sair/trocar de sessão e não fecha durante envio; senha fora do resultado guardado; cadastro recusado não prende o e-mail; reconhecimento automático confere ação e caso; guarda da conta com os 3 códigos da tela Acessos; prova com 403 exato, escritas negadas e SQL do Financeiro.

## Ativação (07/12/2026, HEAD `f73a1aa0`, main com o #303 integrada)

- `pnpm run verificar:ativacao` (com `~/.deno/bin` no PATH) → saída 0: lint, typecheck, typecheck Deno, Vitest (contratos 215, cadastro 137 + 9 pulados preexistentes, funções 423 + 6, proxy 992 + 16, web 1401), build, PWA, migrations, ambiente, celular (Playwright 280 passados, 14 pulados preexistentes).
- `pnpm run verificar:banco --todos` → 179/180 ok + 1 falha esperada (dívida da cadeia por ordem de nome); `base-producao` ok. PULADAS por exigirem pilha Supabase/Deno, não relacionadas a esta fatia: `testar-conexao-supavisor-local.sh`, `testar-conexao-supavisor-pooler-local.sh`, `testar-regras-atendimento-supabase-local.sh`.
- Roteiro "Como testar": prova conectada `scripts/e2e-conectado/dar-acesso.sh` → `DAR_ACESSO_E2E_OK` no HEAD `f73a1aa0` (A–F como na seção anterior).

## Próximo passo

- Merge e release com autorização do solicitante.

## Bloqueadores

- Nenhum para a ativação. Merge, release e qualquer operação remota dependem de autorização.

## Limites conhecidos (não bloqueiam a ativação)

- Pelas regras atuais (mantidas), quem entra pelo **Google** só pode ser ligado a casos depois da primeira entrada, e a **Família** nova só depois de confirmar o código. O assistente cria a conta, diz o próximo passo e reconhece o e-mail quando a Administradora volta.
- Convite de equipe (caminho do Financeiro por Google) responde 503 na pilha local por falta de idempotência no Vault: esse caminho está provado só por teste com dublê e pelas provas próprias da rota; não foi exercitado conectado.
- A semente `plano` tem contas e concessões com cifra fictícia que derrubam as listas de Acessos e Equipe (503); a prova recifra essas linhas. Fragilidade real das rotas (uma linha que não decifra derruba a lista inteira), fora do escopo desta fatia.

## Decisões vigentes nesta mudança

- 06/12/2026 — Orquestrar as rotas existentes, sem afrouxar regra; nenhuma migration (design.md, decisão 1).
- 06/12/2026 — Google e Família nova: casos depois da primeira entrada/código; o assistente reconhece a conta pelo e-mail (decisões 2 e 3).
- 06/12/2026 — CM: só contas existentes, equipe e família dos casos que gere (decisão 4, D3).
- 07/12/2026 — Versão G: reserva já confirmada/cancelada é encerrada sem pergunta; só reserva aberta ou resultado alheio perguntam (decisão 5).
- 06/12/2026 — Princípio do dono: um passo de cada vez, indicador, voltar sem perder o preenchido, exemplos esmaecidos.

## Pendente de confirmação do solicitante

- Nenhuma de regra. A oferta de Família só por e-mail e senha é restrição de tela (design.md, decisão 2).
