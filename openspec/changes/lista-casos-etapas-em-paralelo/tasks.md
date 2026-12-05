## 1. Etapas em paralelo na lista de casos

- [x] 1.1 `consultarListaCasos`: Etapas continua depois da projeção, em paralelo com a revalidação da sessão. Etapas indisponível vira 503, e só `nao_encontrado` degrada (`lista-casos.ts`, `compor-pacientes-nativo.ts`, `leituraEtapasDoRpc`)
- [x] 1.2 Testes em `lista-casos.test.ts`:
  - Etapas vem depois do enriquecimento e em paralelo com a revalidação;
  - desligada → 200 sem etapa;
  - indisponível, `null` ou ilegível → 503; recusa → 403 ou 401;
  - vínculo revogado → 403;
  - adaptador real;
  - revalidação recusada → 401.
- [x] 1.3a Revisão independente (05/12/2026, dois revisores) com ajustes pedidos: corrigidos em 1.1 e 1.2
- [x] 1.3b Reconferência: aprovada (05/12/2026)
- [x] 1.3c `verificar:ativacao` em `14da4ba5` (`origin/main` integrada): exit 0
- [ ] 1.3d CI verde fora de draft
- [ ] 1.4 Após merge e release autorizados: medir `POST /api/pacientes/casos` em produção, uma sessão por vez
