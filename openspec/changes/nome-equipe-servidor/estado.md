# Estado — nome-equipe-servidor

**Atualizado em:** 13/12/2026 · **Branch:** `claude/nome-servidor` (base `main` desde o merge do #351 em `8675660b`) · **PR:** #355 (draft) · **Por:** Claude (worker Orca)

## Onde está

Parte 1 implementada, revisada (revisão independente de `d7242a60`: aprovada com ressalvas, `execucao/revisao-m1b-355.md`) e ajustada. Próximo: ativação (1.7). A parte 1 só vai a produção junto com a parte 2, salvo decisão da coordenação. Parte 2 espera o #349 (decisão da coordenação de 13/12/2026: não editar `web/concessao-equipe.tsx` nem `entrada-concessoes-equipe-nativa.ts` antes).

## Ajustes da revisão de `d7242a60`

1. RPC de correção, papel e policies saíram da migration (vão para a parte 2 com a rota e a tela); `nome_versao` também.
2. Reversão com `begin/commit` próprio, `create or replace` do auxiliar (reexecutável na mesma sessão), guarda `MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET` e conferência do dono em `nm_desfazer`; o ensaio roda a reversão duas vezes.
3. Locks: `lock_timeout = '2s'`; funções primeiro; um único `ALTER TABLE` em `concessao_equipe` e a policy em `acesso_gerenciado` por último.
4. Nome: caractere de controle ou de formatação (inclusive tab e quebra de linha) é recusado; só espaços (`\p{Zs}`) são normalizados. Código, spec (cenários) e teste alinhados.
5. `pedidoDeNome` único para as duas entradas; testes de consulta forjada (`?com_nome=0`, duplicada, com extra, maiúscula, POST) contra as entradas reais com dependências vazias, e recusa de quem não é Administrador (Plano de crise sem chamar o banco; Financeiro com a recusa do banco, sem nome nem e-mail).
6. Conflito textual com o #348 em `cifra-autenticada.ts`: anotado no PR; quem entrar depois junta as duas exceções mantendo cada campo restrito à sua tabela.
7. `rotulo` com `nomeDeEmail` (herdado do #351): tarefa 2.4.

## Evidência

- Após os ajustes: `pnpm run verificar:banco scripts/testar-nome-equipe-producao-local.sh` → `1/1 ok` (53 s). Marcas exigidas: `NM_ANTES_OK`, `NM_FASE_1_COMPATIVEL_OK`, `NM_FASE_2_LISTAS_COM_NOME_OK`, `NM_FASE_3_CONVITE_OK`, `NM_FASE_4_PRECEDENCIA_OK`, `NM_FASE_5_NEGATIVAS_OK`, `NM_FASE_6_ACESSO_DIRETO_OK` (duas vezes) e `NM_REVERSAO_OK`. Negativas: Profissional, Financeiro e Família pedem as três listas com nome e recebem `sem_permissao` auditado, sem nome; `authenticated` sem leitura direta da coluna nem do acesso gerenciado; nenhum leitor novo da coluna além de quem já lia o e-mail cifrado; escrita só por inserção do convite. Reversão (duas vezes) confere corpos, ACL, SECURITY, config e donos das funções, ACL de 8 tabelas e policies contra a fotografia de antes. O ensaio geral `base-producao` (116 arquivos) rodou junto e passou.
- Vitest focal (todos passando): cifra com vetor do código anterior (20), contratos e convite, `financeiro-concessao-nativa` (9), `habilitacao-crise-nome` (3), telas de plano de crise, financeiro e Aprovadores, `acompanhamento-caso`, `ciclo-concessao-equipe`, `concessoes-equipe-rota`, `contratos-internos`, `derivacoes-sem-refinamento`.
- `vitest related` sobre os arquivos alterados: 2698 passam; 13 falhas em `web/api.test.ts` são pré-existentes (mesmas 13 no commit anterior, sem esta mudança) e `scripts/test-persistencia-postgres-experimento.test.ts` exige PostgreSQL de fixture.
- `pnpm run verificar:rapido` (lint e typecheck) e `typecheck:deno` (com `~/.deno/bin` no PATH): ok.
- `openspec validate nome-equipe-servidor --strict`: válido.

## Decisões vigentes

- Opt-in `com_nome` no banco e na Edge (design D3); publicação migration → Edge → site; reversão na ordem inversa.
- Arquivos compartilhados com #335/#348/#349/#353 (`rpc.ts`, `cifra-autenticada.ts`, `identidade.ts`) recebem só acréscimos; rebasear quando eles entrarem. Migration acima de 20261219100000 (#349); renumerar no merge se preciso.
- Prova de reversão fora do padrão `*_producao.sql` (o ensaio geral roda todos esses depois de todas as migrations).

## Bloqueadores e pendências

- Ativação (`verificar:pr`, `verificar:ativacao`, `verificar:banco --todos`) só ao tirar de draft.
- Parte 2: depende do merge do #349.
