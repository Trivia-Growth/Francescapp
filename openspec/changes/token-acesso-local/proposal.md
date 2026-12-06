## Por que

Item 32, parte 2, do plano de arquitetura de 06/12/2026. Hoje todo pedido autenticado chama `auth.getUser()`: uma ida HTTP ao GoTrue, com 5 SQL e mais um pool de conexões, só para conferir a assinatura do token. O banco já confere a sessão, com mais rigor, na transação do dado.

Decisões do dono (06/12/2026):
- token de 15 min, renovado em segundo plano;
- revogação pode levar até 15 min para o que depende só do token;
- cookie HttpOnly;
- BFF pela Edge `api`.

Levantamento em produção (só leitura, 06/12/2026): o Auth **já assina com ES256** desde 01/12/2026 (chave `in_use`; HS256 `previously_used`), com `jwt_exp` de 3600 s e rotação de refresh ligada (reuso de 10 s). Detalhes em `/home/lucas/.orca/bots/devinho/reports/francescapp-token-local/README.md`, que é o plano completo, o modelo de ameaças e o roteiro de produção.

## O que muda

- **Verificador local** (`supabase/functions/_shared/sessao/verificador-token-acesso.ts`):
  - ES256 contra o JWKS público do projeto, em memória por isolate (10 min; espera de 30 s para `kid` novo);
  - confere `iss`, `aud`, `role`, `sub`, `session_id`, `exp`/`iat` e teto de vida;
  - recusa `none`, `HS*` e chave embutida sem ir à rede;
  - JWKS fora do ar falha fechada (503).
- **Interruptor `FFCM_TOKEN_LOCAL`** (só `'true'` liga):
  - troca o corpo de `verificarTokenAcesso` do ponto único (`autenticacao-pedido.ts`, outra frente) pela verificação local;
  - liga `POST /api/auth/renovar`.
- **Renovação** `POST /api/auth/renovar` (Edge `auth`):
  - gira o refresh guardado só no cookie HttpOnly;
  - CSRF por `Origin`, JSON `{}` e `x-sessao`;
  - admite a sessão no banco depois do giro;
  - apaga o cookie quando a sessão acabou;
  - nunca devolve token.
- **Aba** (`web/renovacao-sessao.ts`, `VITE_FFCM_RENOVACAO_SESSAO`):
  - renova 2 min antes do `exp`;
  - leitura recusada renova uma vez e repete uma vez;
  - travas contra laço.
- **Pilha local** com ES256 opcional (`FFCM_PILHA_ES256=1`) e prova conectada `scripts/prova-token-local.ts`.

## Fora do escopo

- O módulo de autenticação em ponto único (frente `ctx_f1028cb55d8f`).
- Qualquer operação em produção: interruptores, `jwt_exp` e deploy. O roteiro está no README, seção 7, e cada passo exige autorização.
- Revogar a chave HS256 legada. As chaves `anon` e `service_role` legadas dependem dela.

## Segurança

- Não autoriza nada novo. A sessão (encerrada, revogada, conta inativa, concessão, perfil) continua conferida no banco, na transação do dado, por pedido. A revogação de dado clínico segue imediata.
- Os 15 min valem só para a assinatura do token. Rota com efeito externo admite a sessão no banco antes do efeito, o que é regra do ponto único.
- O refresh nunca sai do servidor. A resposta da renovação traz só `expira_em`.
