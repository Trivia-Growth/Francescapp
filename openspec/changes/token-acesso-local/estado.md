# Estado — token-acesso-local

**Atualizado em:** 06/12/2026 · **Branch:** `claude/token-local` · **Por:** Claude (worker Orca, item 32, parte 2)

## Onde está

Integrado ao ponto único (`claude/auth-ponto-unico` @ `97426f9b`, PR #283, por merge; o PR #281 fica empilhado sobre o #283). Código atrás de interruptores desligados. Nada em produção.

## Última tarefa concluída

- `tasks.md` 1.1 a 1.7, e 1.10 (revisão independente) tratada: B1, I1–I3 e M1–M4 corrigidos; M5 aceito e documentado. Detalhes no README do item 32, seção 9.
- **Produção (só leitura, 06/12/2026):**
  - assinatura ES256 `in_use` (kid `045e357d…`) desde 01/12; HS256 `previously_used`;
  - `jwt_exp` 3600;
  - rotação de refresh ligada, reuso de 10 s;
  - limite de 150 renovações a cada 5 min por IP;
  - 53 Edge com `verify_jwt=false`;
  - chaves `anon`/`service_role` legadas (HS256) ainda existem.
- **Vitest:**
  - arquivos novos: verificador 19, rota 17, cookie 3, aba 8, cliente 4;
  - todo `netlify/functions/_shared/auth-nativo/`: 173 testes, todos passando;
  - `pnpm run typecheck` rc 0;
  - `deno check` de `auth/index.ts` e do verificador: rc 0;
  - `verificar:ambiente` coerente;
  - `encaminhamento:gerar` em dia (a regra `/api/auth/*` já cobre a rota).
- **Prova conectada** (`FFCM_PILHA_ES256=1 pnpm run pilha rodar sessao -- … scripts/prova-token-local.ts`, slot 2): `PROVA_TOKEN_LOCAL_OK`.
  - O GoTrue real emite ES256, e o verificador aceita.
  - O token adulterado é recusado pela Edge e pelo PostgREST (`PGRST301`); o HS256 com o segredo legado é recusado pela Edge.
  - O refresh mantém o `session_id`.
  - O refresh é negado depois do logout e depois de apagar a conta.

- Achado da revisão, B1: o `@supabase/ssr` gira o refresh em segundo plano ao criar o cliente, quando a sessão vence em menos de 90 s. Com `FFCM_TOKEN_LOCAL` ligado, `cliente.ts` esconde do SDK a sessão vencendo (menos de 120 s), e a renovação gira num cliente sem estado.
- Depois das correções: Vitest dos arquivos afetados 180/180; `typecheck` rc 0; `deno check` de `auth`/`api` rc 0; prova conectada `PROVA_TOKEN_LOCAL_OK`.

- **1.8:** `verificarTokenAcesso` usa `verificarTokenAcessoLocal` quando `contexto.tokenLocal`. A paridade (`paridade-autenticacao.test.ts`, novo caso) roda as 473 combinações de método e padrão, em 12 cenários, nos dois modos, cada modo num grafo de módulos próprio:
  - mesmo status e mesmo código público em todos os casos;
  - nenhuma ida a `/auth/v1/*` no modo local, fora a própria renovação;
  - exceções aceitas e comentadas no teste: Auth fora (o modo local segue pelo JWKS em memória), `/api/auth/renovar` (só existe com o interruptor) e saída com token vencido (503 → 401, e a aba renova e repete a saída).
- **Achado da paridade:** `configurarDependenciasComConexao` repassava às rotas uma `fonte` recortada, sem `FFCM_TOKEN_LOCAL`. Cerca de 60 rotas teriam seguido no `getUser` com o interruptor ligado. Corrigido; a mutação (tirar a correção) faz a paridade falhar.
- **Reconferência independente:** B1, I1, I2, M1–M3 corrigidos; I3 parcial (escrita); N1 (saída com token vencido) tratado na aba, com teste; N2 (renovações de alvo simultâneas) agora compartilha a mesma renovação.
- **Depois da integração:** Vitest de `auth-nativo`, do verificador e da aba: 223 testes, todos passando; paridade 2/2; `typecheck` rc 0; `deno check` de `auth`/`api` rc 0.

## Próximo passo

- 1.9 e 1.11. Revisão do diff da integração.

- **Reconferência 2** (commit de integração), sem bloqueante. Aplicados em `92d494e9`:
  - interruptor ligado com contexto incompleto falha fechado;
  - a saída para o agendamento antes de renovar.
  Pendentes menores, registrados no README: teste negativo da saída (renovação recusada, sem segunda saída); teste de N2 simultâneo; paridade com JWKS nunca carregado e fora do ar; cenário de token a menos de 120 s; apagar o cookie na recusa da saída no servidor.

## Bloqueadores

- Merge do #281 depende do merge do #283.
- Saída com token vencido no modo local: o servidor responde 401 sem encerrar, e a aba renova uma vez e repete. Se a renovação também falhar (Auth fora), a sessão fica viva até o refresh expirar, e a tela mostra a falha da saída, como hoje em falha de rede.
- 1.9: o harness `prova-paridade-edge-local.ts` forja tokens HS256. Com a pilha em ES256, ele precisa assinar com a chave da pilha. **Sem essa prova, a rota de renovação só tem testes com transporte fictício.**

## Decisões vigentes nesta mudança

- Dono, 06/12/2026: token de 15 min com renovação em segundo plano; revogação até 15 min; cookie HttpOnly; BFF pela Edge `api`.
- Coordenação: uma admissão de sessão no banco, dentro da transação do dado.
- Implementação:
  - o verificador só aceita algoritmo assimétrico;
  - escrita não é repetida automaticamente depois de renovar;
  - o par novo é gravado mesmo com o banco fora do ar depois do giro.

## Pendente de confirmação do solicitante

- Escrita com token vencido (I3): a aba renova em segundo plano, mas a escrita volta 401 e leva ao login. O agendamento 150 s antes do `exp` evita isso com a aba aberta e acordada. Decidir antes de P4 se isso basta.

- Que a revogação de dado clínico continue imediata (banco) e os 15 min valham só para a assinatura (README, seção 5, hipótese 1).
- Ordem e autorização de P1 a P4 (README, seção 7).
