## 1. Cronômetro por etapa

- [x] 1.1 `supabase/functions/_shared/cronometro-pedido.ts`: medidor por `AsyncLocalStorage`, etapas, `Server-Timing`, linha de registro e modo por `FFCM_SERVER_TIMING`
- [x] 1.2 Pontos de passagem: `fetch` do cliente Supabase (`auth-nativo/cliente.ts`), `carregarCofreNativo`, `configuracao-servidor`, assinatura da borda e envelope em `criarFuncaoEdge`; variável em `.env.example` e `config/ambientes.json`
- [x] 1.3 Testes (`cronometro-pedido.test.ts`): classificação pela rota; nada de RPC, caminho ou ID no cabeçalho ou no registro; desligado não muda a resposta; pedidos simultâneos não se misturam; recusa da borda medida
- [x] 1.4 `scripts/local/agregar-server-timing.mjs` e bancada `scripts/e2e-conectado/medir-telas.sh`/`.mjs`
- [x] 1.5 Medição local "antes" na pilha descartável (Central, Lista e Ficha)
- [ ] 1.6 Revisão independente e CI verde
