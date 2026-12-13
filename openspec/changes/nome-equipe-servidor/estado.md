# Estado — nome-equipe-servidor

**Atualizado em:** 13/12/2026 · **Branch:** `claude/nome-servidor` (base `main` desde o merge do #351 em `8675660b`) · **PR:** #355 (draft) · **Por:** Claude (worker Orca)

## Onde está

Parte 1 implementada e provada localmente (tarefas 1.1 a 1.5). Faltam capturas, revisão independente e ativação (1.6, 1.7). Parte 2 espera o #349 (decisão da coordenação de 13/12/2026: não editar `web/concessao-equipe.tsx` nem `entrada-concessoes-equipe-nativa.ts` antes).

## Evidência

- `pnpm run verificar:banco scripts/testar-nome-equipe-producao-local.sh`: `1/1 ok` (53 s). O script exige as marcas `NM_ANTES_OK`, `NM_FASE_1..6_*_OK`, `NM_REVERSAO_OK` e a fase 6 duas vezes (antes e depois de reverter e reaplicar). Negativas cobertas: Profissional, Financeiro e Família não listam com nome nem corrigem (recusa auditada, nome intacto); `authenticated` sem leitura direta da coluna nem do acesso gerenciado; nenhum leitor novo da coluna além de quem já lia o e-mail cifrado, exceto o dono da correção; reversão confere corpos, ACL, SECURITY, config, donos, ACL de 8 tabelas e policies contra a fotografia de antes. O ensaio geral `base-producao` (116 arquivos) rodou junto e passou.
- Vitest focal (todos passando): cifra com vetor do código anterior (20), contratos e convite, `financeiro-concessao-nativa` (9), `habilitacao-crise-nome` (3), telas de plano de crise, financeiro e Aprovadores, `acompanhamento-caso`, `ciclo-concessao-equipe`, `concessoes-equipe-rota`, `contratos-internos`, `derivacoes-sem-refinamento`.
- `vitest related` sobre os arquivos alterados: 2698 passam; 13 falhas em `web/api.test.ts` são pré-existentes (mesmas 13 no commit anterior, sem esta mudança) e `scripts/test-persistencia-postgres-experimento.test.ts` exige PostgreSQL de fixture.
- `pnpm run verificar:rapido` (lint e typecheck) e `typecheck:deno` (com `~/.deno/bin` no PATH): ok.
- `openspec validate nome-equipe-servidor --strict`: válido.

## Decisões vigentes

- Opt-in `com_nome` no banco e na Edge (design D3); publicação migration → Edge → site; reversão na ordem inversa.
- Arquivos compartilhados com #335/#348/#349/#353 (`rpc.ts`, `cifra-autenticada.ts`, `identidade.ts`) recebem só acréscimos; rebasear quando eles entrarem. Migration acima de 20261219100000 (#349); renumerar no merge se preciso.
- Prova de reversão fora do padrão `*_producao.sql` (o ensaio geral roda todos esses depois de todas as migrations).

## Bloqueadores e pendências

- Capturas antes/depois (convite, Plano de crise, Financeiro) e revisão independente.
- Ativação (`verificar:pr`, `verificar:ativacao`, `verificar:banco --todos`) só ao tirar de draft.
- Parte 2: depende do merge do #349.
