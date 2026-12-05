# Estado — acesso-familia-conta

**Atualizado em:** 05/12/2026 · **Branch:** `claude/acesso-familia-conta` · **Por:** Claude (worker Orca 27)

## Onde está

Tarefas 1 a 6 concluídas e revisão independente de segurança aprovada (5 rodadas; HEAD aprovado `905b5b42`). Falta a ativação: `verificar:ativacao`, `pr-pronto` e CI verde.

## Última tarefa concluída

- `tasks.md` 6 — prova conectada.
- Evidência: `FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- scripts/e2e-conectado/acesso-familia-conta.sh` → `ORCA27_E2E_OK` (05/12/2026, GoTrue real da pilha): conta Família interna criada pela rota; senha antes do código 401; JWT GoTrue pré-código sem admissão; código confirmado e a mesma senha entra; sessão anterior ao código encerrada; contraprova (conta criada sem confirmação perde a senha ao usar o código, 400); Administradora vincula pelo e-mail (auditado); negativos (família 403, CM em outro caso 403, sem sessão 401, origem alheia 403, e-mail sem conta 404); CM responsável encerra e a família deixa de ver o caso; capturas 390/1440 em `docs/auditoria-visual-2026-12/evidencias-acesso-familia/`.
- `scripts/local/verificar-banco.sh` → 3/3 (vínculo família, barreira concorrente com contraprova, financeiro interno da main) e provas `*_producao` sobre o esquema de produção.
- A prova conectada achou e motivou a correção: coluna nova em `acesso_gerenciado` quebrava a resposta estrita da administração de acessos (instante da ativação foi para tabela própria).

## Próximo passo

- Tarefa 7: `pnpm run verificar:ativacao`, `scripts/pr-pronto.sh`, CI verde.

## Bloqueadores

- Publicação (fora desta fatia, exige autorização): migrations remotas `20261213600000` e `20261213600100`, publicação da agregadora `api` e as variáveis `NETLIFY_ASSINATURA_ROTA_B283FEA1EDAA30690D6DE4E3` (`/api/vinculo-familia/revogacao`) e `NETLIFY_ASSINATURA_ROTA_6064A00724D3C9301A79665C` (`/api/vinculo-familia`) no contexto production da Netlify.
- Contas internas já criadas em produção sem senha não são reparadas por esta fatia.
- Fora desta fatia (pedido da coordenação em 05/12/2026): revogar e reativar conta interna em Configuração › Acessos, com auditoria e queda da sessão ativa. Não há RPC nem estado para isso hoje (`identidade.acesso_gerenciado` não tem estado revogado); precisa de fatia própria.

## Decisões vigentes nesta mudança

- 05/12/2026 — Conta interna criada com `email_confirm: true`; o código continua obrigatório antes da senha (design.md).
- 05/12/2026 — Conta Família encontrada pelo HMAC do e-mail; só conta ativa; Administradora e CM responsável (`cadastro.gere_caso`) (design.md).
- Recusas no envelope público existente, sem código de erro novo (design.md).

## Pendente de confirmação do solicitante

- Nenhuma.
