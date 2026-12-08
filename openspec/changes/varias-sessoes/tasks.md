## 1. Várias sessões por conta

- [x] 1.1 Levantamento de onde a sessão única é imposta (auth Edge, `identidade.sessao_nativa`, `consultar_sessao_pedido_nativa`, `x-sessao`, token local #281, renovação, avisos no aparelho #301)
- [x] 1.2 Migration `20261216510000_varias_sessoes.sql`: teto de 5 sessões vigentes por conta, auditado
- [x] 1.3 Prova SQL sobre o esquema de produção (`scripts/testar-varias-sessoes-producao-local.sh`): duas convivem; saída de uma; teto; perfil; revogação; vínculo; acesso direto
- [x] 1.4 Navegador: `responderSessaoNova` mantém outras abas dentro do orçamento de bytes e usa a credencial de cada sessão descartada na saída. Vitest `cookie-sessao-acumulada.test.ts`
- [x] 1.5 Prova conectada com contextos de navegador separados (`scripts/e2e-conectado/varias-sessoes.sh`)
- [x] 1.6 Revisão independente de autenticação aprovada nos eixos padrões e aderência (`39e81fce`)
- [x] 1.7 Ativação local e roteiro "Como testar" aprovados em `39e81fce`. O selo de `verificar:pr` autorizou `scripts/pr-pronto.sh 329`

## 2. Produção (cada passo exige autorização do dono)

- [ ] 2.1 Conferir no painel do Auth de produção que "sessão única por usuário" está desligada
- [ ] 2.2 Migration remota e deploy
