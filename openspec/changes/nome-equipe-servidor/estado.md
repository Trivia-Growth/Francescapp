# Estado — nome-equipe-servidor

**Atualizado em:** 13/12/2026 · **Branch:** `claude/nome-servidor` (base `main`) · **PR:** #355 (pronto para revisão; aprovado na reconferência) · **Por:** Claude (worker Orca)

## Onde está

Parte 1 implementada, revisada (revisão independente de `d7242a60` aprovada com ressalvas; reconferência do delta até `82723316` aprovada, `execucao/revisao-m1b-355.md`), ajustada e ativada (1.7). **Decisão da coordenação de 13/12/2026: a parte 1 vai a produção sozinha**, sem esperar a parte 2: já entrega nome em Quem aprova plano de crise e Quem vê o financeiro (contas de Acessos e convites novos) e o convite passa a pedir o nome. Próximo: merge e publicação pela coordenação (roteiro abaixo); depois, parte 2 quando o #349 entrar. Parte 2 espera o #349 (decisão da coordenação de 13/12/2026: não editar `web/concessao-equipe.tsx` nem `entrada-concessoes-equipe-nativa.ts` antes).

## Ajustes da revisão de `d7242a60`

1. RPC de correção, papel e policies saíram da migration (vão para a parte 2 com a rota e a tela); `nome_versao` também.
2. Reversão com `begin/commit` próprio, `create or replace` do auxiliar (reexecutável na mesma sessão), guarda `MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET` e conferência do dono em `nm_desfazer`; o ensaio roda a reversão duas vezes.
3. Locks: `lock_timeout = '2s'`; funções primeiro; um único `ALTER TABLE` em `concessao_equipe` e a policy em `acesso_gerenciado` por último.
4. Nome: caractere de controle ou de formatação (inclusive tab e quebra de linha) é recusado; só espaços (`\p{Zs}`) são normalizados. Código, spec (cenários) e teste alinhados.
5. `pedidoDeNome` único para as duas entradas; testes de consulta forjada (`?com_nome=0`, duplicada, com extra, maiúscula, POST) contra as entradas reais com dependências vazias, e recusa de quem não é Administrador (Plano de crise sem chamar o banco; Financeiro com a recusa do banco, sem nome nem e-mail).
6. Conflito textual com o #348 em `cifra-autenticada.ts`: anotado no PR; quem entrar depois junta as duas exceções mantendo cada campo restrito à sua tabela.
7. `rotulo` com `nomeDeEmail` (herdado do #351): tarefa 2.4.

## Ativação (`82723316`)

- `pnpm run verificar:pr`: selo gravado (Vitest related 2.715 ok; Playwright 342 ok; typecheck Deno ok). Rodado com o Node 22.23.5 do toolchain `~/worktrees/edge-lote7-toolchain/bin` (o `engines` e a CI pedem 22; com o Node 24 da VM, `web/api.test.ts` falha 13 casos também na `main`). `scripts/pr-pronto.sh 355` tirou o PR de draft.
- `pnpm run verificar:ativacao`: rc=0 (contratos, cadastro, funções, proxy, web, build, PWA, 342 cenários Chromium; 14 visuais opcionais pulados).
- CI em `82723316`: `verificar-ativacao` pass, `verificar-banco` pass (`ffcmapp-old` sempre falha; ignorado).
- `pnpm run verificar:banco --todos` (uma suíte por vez, VM com swap cheio): **188/189 ok** em 1.635 s; a única falha é a esperada e registrada (`testar-cadeia-migrations-sem-superusuario-local.sh`, dívida da cadeia por ordem de nome, `docs/processo/divida-cadeia-migrations.md`). PULADAS, por exigirem pilha Supabase ou Deno: `testar-conexao-supavisor-local.sh`, `testar-conexao-supavisor-pooler-local.sh`, `testar-regras-atendimento-supabase-local.sh` (não tocam esta mudança; ficam como limitação, não aprovação).
- Roteiro "Como testar" do PR: passos 1–4 cobertos pelo Playwright do convite e pelas capturas (fixture); o passo 5 (negativo de permissão) pela prova SQL fase 5 e pelos testes de Edge (consulta forjada e não Administrador). Sem pilha Supabase conectada nesta rodada.

## Roteiro de publicação (coordenação, com autorização do dono; sem pausa entre os passos)

1. **Migration**, fora do horário de uso: `supabase db push` no projeto de produção vinculado (aplica só `supabase/migrations/20261219200000_nome_equipe.sql`; conferir antes com `supabase migration list` que é a única pendente). `lock_timeout` de 2 s: se cair por lock, reaplicar.
   - Checagem: `select count(*) from pg_attribute where attrelid='identidade.concessao_equipe'::regclass and attname='nome_cifrado'` = 1; `has_column_privilege('authenticated','identidade.concessao_equipe','nome_cifrado','select')` = false; `has_function_privilege('authenticated','identidade.nome_equipe_cifrado(uuid,jsonb)','execute')` = false; `position('com_nome' in prosrc) > 0` nas três funções de lista (`operacao.listar_concessoes_equipe_privado`, `operacao.habilitacao_plano_crise_privada`, `operacao.financeiro_concessao_privada`).
   - As telas seguem iguais neste ponto (a Edge publicada não pede `com_nome`).
2. **Edge Functions**, todas, nesta ordem: `supabase functions deploy concessoes-equipe`, `habilitacao-plano-crise`, `financeiro`, `api` (agregadora, que serve as mesmas rotas). Nenhuma pode ficar velha antes do site.
   - Checagem: como Administradora, `GET /api/admin/habilitacao-plano-crise?com_nome=1` e `GET /api/financeiro/concessoes?com_nome=1` respondem 200 com a chave `nome` (texto ou `null`); sem a consulta, a resposta é a de antes. `?com_nome=0` responde 404 (Crise) e 422 (Financeiro). Como Profissional: `sem_permissao`, sem nome.
3. **Site** (Netlify, build único: HTML, assets e worker juntos).
   - Checagem: Quem aprova plano de crise e Quem vê o financeiro mostram nome em cima e e-mail embaixo para contas de Acessos; quem não tem nome, só o e-mail. Convidar alguém mostra o campo Nome primeiro.
   - **Aviso:** a casca antiga em cache (PWA instalado) recebe `entrada_invalida` no convite até a Administradora aceitar a atualização (Atualizar). Pedir que atualize o app antes de convidar. Só o convite é afetado; listas seguem funcionando.
4. **Recorte que o dono precisa saber:** Equipe e Aprovadores seguem só com e-mail; pessoas convidadas antes, sem conta de Acessos, aparecem só pelo e-mail até a correção da parte 2.

**Reversão**, só nesta ordem: site → Edge (as quatro) → banco com `supabase/drafts/rollback_20261219200000_nome_equipe.sql` como `postgres` (`psql -v ON_ERROR_STOP=1 -f ...`; tem `begin/commit` próprio e é reexecutável). Aborta se houver nome gravado em `concessao_equipe`; descartar exige a decisão do dono (`set ffcm.reversao_nome_equipe = 'descartar_nomes';` na mesma sessão). Os nomes das contas de Acessos não são tocados.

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

- Parte 2: depende do merge do #349. Inclui também recusar `U+2028`/`U+2029` (`\p{Zl}`/`\p{Zp}`) no nome (reconferência, N1; tarefa 2.5).
