## 1. Preparação local (sem produção)

- [x] 1.1 Levantamento só leitura da produção (algoritmo, chaves, `jwt_exp`, rotação, chaves de API, `verify_jwt`) e do fluxo atual de cookie/refresh
- [x] 1.2 Plano, modelo de ameaças e roteiro de produção com risco e reversão (README do item 32)
- [x] 1.3 Verificador local com JWKS e testes: vencido, assinatura errada, `alg none`, HS256, `kid` desconhecido, rotação de chave, `iss`/`aud`/`role` errados, JWKS fora do ar
- [x] 1.4 Corpo local de `verificarTokenAcesso` atrás de `FFCM_TOKEN_LOCAL` (módulo próprio, à espera do ponto único)
- [x] 1.5 `POST /api/auth/renovar` e testes (CSRF, um giro, admissão no banco, cookie apagado na recusa, par novo gravado com o banco fora)
- [x] 1.6 Renovação na aba sem laço e repetição única da leitura, com testes
- [x] 1.7 Pilha local com ES256 opcional e prova conectada (`PROVA_TOKEN_LOCAL_OK`)
- [x] 1.8 Integrar no `verificarTokenAcesso` do ponto único (#283, `97426f9b`); paridade com o interruptor ligado e desligado
- [x] 1.9 Prova conectada da rota de renovação com a fixture de sessão e `revogar_conta_gerenciada` (#252), em pilha ES256
- [x] 1.9b Escrita não perde o que foi digitado (decisão de 06/12/2026): renova antes de enviar; 401 com chave repete uma vez; sem chave avisa sem expulsar
- [x] 1.10 Revisão independente da fatia (achados tratados; reconferência do diff corrigido)
- [ ] 1.11 Ativação: `verificar:ativacao` e roteiro "Como testar"

## 2. Produção (cada passo exige autorização do dono; README, seção 7)

- [ ] 2.1 P1: publicar com os interruptores desligados
- [ ] 2.2 P2 + P3: `FFCM_TOKEN_LOCAL=true` (Edge) e `VITE_FFCM_RENOVACAO_SESSAO=true` (site)
- [ ] 2.3 Observar 1 dia útil com `jwt_exp` em 3600
- [ ] 2.4 P4: `jwt_exp` de 3600 para 900
