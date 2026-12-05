## 1. Janela das chaves do cofre

- [x] 1.1 `carregarCofreNativo`: cache de 60 s por referências, carga única simultânea, aborto só quando todos cancelam, falha não guardada, descarte ao falhar decifrar/abrir cursor, cópias das chaves de idempotência (`netlify/functions/_shared/cofre-nativo.ts`)
- [x] 1.2 Testes de comportamento em `cofre-nativo.test.ts` (rajada → 1 transação, janela e `key_id` nova, falha não guardada, descarte por verificação, cancelamento parcial, cópia das chaves) e suíte `netlify` + `supabase/functions` afetada
- [ ] 1.3 Revisão independente (obrigatória) e CI verde
- [ ] 1.4 Após merge e release autorizados: medir em produção, com uma sessão por vez, as leituras de `ler_chave_cifra_vault` por abertura de ficha (esperado: ≤ 1 transação por isolate a cada 60 s)
