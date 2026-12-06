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

- **Decisão da coordenação de 06/12/2026, dentro do aprovado pelo dono: ninguém perde o que digitou.** Implementada em `web/api.ts` e `web/renovacao-sessao.ts`, e em `buscarProtegido` para os serviços HTTP fora do `ClienteFFCM` (`servico-*-http.ts` e agenda):
  - escrita com o token a menos de 180 s do `exp` (60 s além da margem de 120 s do servidor) renova antes de sair;
  - 401 numa escrita: renova; com `x-chave-idempotencia`, repete uma vez com a mesma chave;
  - sem chave, não repete e lança `sessao_renovada` (428), com a mensagem "Sua sessão foi renovada, envie de novo." Não pede nova entrada nem é resultado incerto, então o formulário fica preenchido (as telas só limpam no sucesso; conferido por varredura de `reset()` perto de `catch`);
  - renovação recusada segue o 401 e o login.
  - Testes: cliente 15, `buscarProtegido` 5. Vitest relacionado aos 35 arquivos web tocados: 994 testes, todos passando.
- **1.9, prova conectada** (`scripts/e2e-conectado/revogar-conta.*`, com `FFCM_PILHA_ES256=1 FFCM_PILHA_JWT_EXPIRY=175 FFCM_TOKEN_LOCAL=true FFCM_PILHA_SUPAVISOR=1 pnpm run pilha rodar plano -- scripts/e2e-conectado/revogar-conta.sh`), `ORCA27_REVOGACAO_E2E_OK`:
  - a conta interna real (GoTrue) entra;
  - `/api/auth/renovar` na Edge `auth` real gira o refresh (200, cookie HttpOnly, evento `consultar_sessao_pedido` permitido da rota), e a sessão segue (200);
  - `x-sessao` alheia dá 401 e origem alheia dá 422, sem girar;
  - a Administradora (sessão fictícia assinada ES256 com a chave da pilha) revoga pela rota real (`revogar_conta_gerenciada`, #252): sessão 401 na hora, e a renovação dá 401 e apaga o cookie;
  - a reativação funciona.
  - O mesmo e2e sem o interruptor, em HS256, também passou. A primeira tentativa caiu por porta ocupada no slot compartilhado; passou na repetição.
- **Harness:** `jwtDaPessoa` assina ES256 com a chave da pilha quando `FFCM_PROVA_CHAVE_ES256` existe (`pilha-edge-local.sh ambiente`); `FFCM_PILHA_JWT_EXPIRY` encurta o token da pilha.

- **Reconferência 3** (`reconferencia-3.md`): os seis achados foram corrigidos em `d834c540`, mais a prova familiar.
  - **R3-1, família dedicada:**
    - a aba permite `renovarAcesso` no modo familiar;
    - a RPC da renovação usa `p_aceitar_familiar`;
    - testes de reabertura, leitura e saída; a mutação faz 3 testes falharem;
    - prova conectada `scripts/e2e-conectado/renovacao-familiar.*`, com Edge `auth` real e TTL de 175 s e de 600 s, `RENOVACAO_FAMILIAR_E2E_OK`: entrada, renovação 200, outra sessão sai e a renovação dela dá 401, vínculo revogado dá 401 com cookie apagado.
  - **R3-2, revogação com folga:** a renovação com folga também admite no banco. `revogar-conta` com TTL de 600 s: `ORCA27_REVOGACAO_E2E_OK`, ramo com folga dando 401 com cookie apagado. Com TTL de 175 s também passou.
  - **R3-3, registro de turno:** usa `verificarTokenAcesso` com o interruptor ligado. Teste `registro-turno-edge.test.ts`, 5/5: ES256 passa sem Auth; HS256, sessão alheia e `kid` desconhecido dão 401 sem RPC; desligado segue no `getClaims`.
  - **R3-4, Agenda:** mantém o formulário aberto e preenchido no `sessao_renovada`. Teste de tela; a mutação o faz falhar.
  - **R3-5:** a espera depois de uma falha vale também para a renovação sob demanda (teste).
  - **R3-6:** cabeçalho de chave vazio não repete (teste).
  - **Verificações:** 249 testes afetados passando; `typecheck` e `deno check` verdes.

- **Reconferência 4:** aprovou as seis correções. A lacuna registrada (pré-escrita na espera depois de uma falha) foi coberta em `9483ab10`; a mutação faz o teste falhar.
- **Ativação no HEAD `9483ab10`:**
  - `verificar:pr`: selo gravado; Playwright 275 passaram (14 pulados); typecheck do Deno ok; nenhuma suíte de banco afetada (sem migration).
  - `verificar:ativacao`: rc 0. Contratos 215; cadastro 137 (+9 pulados); funções 423 (+6); proxy/web 992 (+16); web 1.363; prova de celular 275 (14 pulados).
  - Roteiro "Como testar" do PR: os três roteiros conectados rodaram nesta sessão (`PROVA_TOKEN_LOCAL_OK`, `ORCA27_REVOGACAO_E2E_OK` com 175 e 600 s e no modo antigo, `RENOVACAO_FAMILIAR_E2E_OK` com 175 e 600 s), mais os Vitest do passo 4.
  - PR #281 fora de draft por `scripts/pr-pronto.sh`.

## Próximo passo

- 1.9 e 1.11. Revisão do diff da integração.

- **Reconferência 2** (commit de integração), sem bloqueante. Aplicados em `92d494e9`:
  - interruptor ligado com contexto incompleto falha fechado;
  - a saída para o agendamento antes de renovar.
  Pendentes menores, registrados no README: teste negativo da saída (renovação recusada, sem segunda saída); teste de N2 simultâneo; paridade com JWKS nunca carregado e fora do ar; cenário de token a menos de 120 s; apagar o cookie na recusa da saída no servidor.

## Bloqueadores

- Saída com token vencido no modo local: o servidor responde 401 sem encerrar, e a aba renova uma vez e repete. Se a renovação também falhar (Auth fora), a sessão fica viva até o refresh expirar, e a tela mostra a falha da saída, como hoje em falha de rede.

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
