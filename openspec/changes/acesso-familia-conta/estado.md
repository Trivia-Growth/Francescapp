# Estado — acesso-familia-conta

**Atualizado em:** 05/12/2026 · **Branch:** `claude/acesso-familia-conta` · **Por:** Claude (worker Orca 27)

## Onde está

Tarefas 1 a 7 concluídas. PR #251 fora de draft (por instrução da coordenação), CI verde em `35ff5256` (`verificar-ativacao` e `verificar-banco`), revisão independente de segurança aprovada. Migrations `20261213900000` e `20261213900100`. Aguarda merge e release autorizados.

## Última tarefa concluída

- `tasks.md` 6 — prova conectada.
- Evidência: `FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- scripts/e2e-conectado/acesso-familia-conta.sh` → `ORCA27_E2E_OK` (05/12/2026, GoTrue real da pilha): conta Família interna criada pela rota; senha antes do código 401; JWT GoTrue pré-código sem admissão; código confirmado e a mesma senha entra; sessão anterior ao código encerrada; contraprova (conta criada sem confirmação perde a senha ao usar o código, 400); Administradora vincula pelo e-mail (auditado); negativos (família 403, CM em outro caso 403, sem sessão 401, origem alheia 403, e-mail sem conta 404); CM responsável encerra e a família deixa de ver o caso; capturas 390/1440 em `docs/auditoria-visual-2026-12/evidencias-acesso-familia/`.
- `scripts/local/verificar-banco.sh` → 3/3 (vínculo família, barreira concorrente com contraprova, financeiro interno da main) e provas `*_producao` sobre o esquema de produção.
- A prova conectada achou e motivou a correção: coluna nova em `acesso_gerenciado` quebrava a resposta estrita da administração de acessos (instante da ativação foi para tabela própria).

## Próximo passo

- Merge e release autorizados (migrations remotas, agregadora `api`, variáveis `NETLIFY_ASSINATURA_ROTA_*`).
- Gate local: `verificar:ativacao` passou por todas as etapas até as provas de celular; ali falharam a prova antiga de Acesso da família (corrigida, 5/5) e um timeout de 30 s em `ficha-casca.pw.ts` sob carga da VM (verde na CI). Selo local de `verificar:pr` não gravado: o PR saiu de draft por instrução explícita da coordenação.

## Bloqueadores

- Publicação (fora desta fatia, exige autorização): migrations remotas `20261213900000` e `20261213900100`, publicação da agregadora `api` e as variáveis `NETLIFY_ASSINATURA_ROTA_B283FEA1EDAA30690D6DE4E3` (`/api/vinculo-familia/revogacao`) e `NETLIFY_ASSINATURA_ROTA_6064A00724D3C9301A79665C` (`/api/vinculo-familia`) no contexto production da Netlify.
- Contas internas já criadas em produção sem senha não são reparadas por esta fatia.
- Fora desta fatia (pedido da coordenação em 05/12/2026): revogar e reativar conta interna em Configuração › Acessos, com auditoria e queda da sessão ativa. Não há RPC nem estado para isso hoje (`identidade.acesso_gerenciado` não tem estado revogado); precisa de fatia própria.

## Decisões vigentes nesta mudança

- 05/12/2026 — Conta interna criada com `email_confirm: true`; o código continua obrigatório antes da senha (design.md).
- 05/12/2026 — Conta Família encontrada pelo HMAC do e-mail; só conta ativa; Administradora e CM responsável (`cadastro.gere_caso`) (design.md).
- Recusas no envelope público existente, sem código de erro novo (design.md).

## Pendente de confirmação do solicitante

- Nenhuma.
