# Estado — varias-sessoes

**Atualizado em:** 07/12/2026 · **Branch:** `claude/varias-sessoes` · **Por:** Claude (worker Orca)

## Onde está

Banco (teto de 5 sessões vigentes por conta, auditado) e navegador (outras abas mantidas dentro do orçamento de bytes do cookie) implementados e provados localmente. Falta a prova conectada com dois contextos de navegador, a revisão independente e a ativação.

## Última tarefa concluída

- `tasks.md` 1.1 a 1.4.
- Evidência:
  - `scripts/local/verificar-banco.sh scripts/testar-varias-sessoes-producao-local.sh`: esquema de produção restaurado + migrations novas como `postgres`; marcas `VS_FASE_1_CONVIVEM_OK` a `VS_FASE_7_ACESSO_DIRETO_OK` (duas sessões convivem; saída de uma, com negativa de uma sessão encerrar outra; teto com auditoria e outra conta intacta; troca de perfil; revogação de conta gerenciada; encerramento de vínculo; `authenticated` não encerra, não insere sessão nem evento forjado; inserção sem JWT não encerra; ACL e dono).
  - `scripts/local/com-vez-js.sh pnpm exec vitest run` em `cookie-sessao-acumulada`, `callback`, `callback-concorrente`, `interno`, `tecnica`, `sessao-cookie`: 6 arquivos, 50 testes passaram.
  - `pnpm run verificar:rapido`: migrations, ambiente, lint e typecheck passaram.

## Próximo passo

- 1.5 `scripts/e2e-conectado/varias-sessoes.sh` na pilha descartável (`FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- scripts/e2e-conectado/varias-sessoes.sh`).

## Bloqueadores

- Configuração de sessão única do Auth de produção não conferida (sem acesso remoto autorizado nesta fatia). Tarefa 2.1.

## Decisões vigentes nesta mudança

- 07/12/2026, dono: várias sessões por conta; teto de 5, a mais antiga sai; revogação, perfil e vínculo derrubam todas (proposal).
- Orçamento do navegador de 10 KiB para todas as sessões do navegador (design D1).
- Teto aplicado por gatilho em `identidade.sessao`, dono próprio sem BYPASSRLS (design D2, D3).

## Pendente de confirmação do solicitante

- Nenhuma tela de sessões ativas nesta fatia ("lista auditada" = `identidade.sessao` + trilha em `auditoria.evento`). Confirmar se basta.
