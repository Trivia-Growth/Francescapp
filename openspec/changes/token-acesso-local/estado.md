# Estado — token-acesso-local

**Atualizado em:** 06/12/2026 · **Branch:** `claude/token-local` · **Por:** Claude (worker Orca, item 32, parte 2)

## Onde está

O código local está pronto e atrás de interruptores desligados. Falta encaixar no ponto único, que ainda não foi publicado pela frente `ctx_f1028cb55d8f`. Nada em produção.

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

## Próximo passo

- 1.8: quando o ponto único publicar o SHA, rebasear e trocar o corpo de `verificarTokenAcesso`. Contrato combinado: `ResultadoToken` com `sessionId: string | null`; `cookiesAlterados` dentro dele; código do 401 inalterado.

## Bloqueadores

- 1.8 depende do módulo `autenticacao-pedido.ts` (frente `ctx_f1028cb55d8f`).
- Saída com token já vencido no modo local responde 401 (o SDK não vê a sessão): tratar na integração do ponto único.
- 1.9: o harness `prova-paridade-edge-local.ts` forja tokens HS256. Com a pilha em ES256, ele precisa assinar com a chave da pilha. **Sem essa prova, a rota de renovação só tem testes com transporte fictício.**

## Decisões vigentes nesta mudança

- Dono, 06/12/2026: token de 15 min com renovação em segundo plano; revogação até 15 min; cookie HttpOnly; BFF pela Edge `api`.
- Coordenação: uma admissão de sessão no banco, dentro da transação do dado.
- Implementação:
  - o verificador só aceita algoritmo assimétrico;
  - escrita não é repetida automaticamente depois de renovar;
  - o par novo é gravado mesmo com o banco fora do ar depois do giro.

## Pendente de confirmação do solicitante

- Que a revogação de dado clínico continue imediata (banco) e os 15 min valham só para a assinatura (README, seção 5, hipótese 1).
- Ordem e autorização de P1 a P4 (README, seção 7).
