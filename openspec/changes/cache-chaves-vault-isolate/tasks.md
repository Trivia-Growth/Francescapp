## 1. Janela das chaves do cofre

- [x] 1.1 (superada pela versão simples de 06/12/2026; ver 1.3f e `design.md`) `carregarCofreNativo`: cache de 60 s por referências, carga única simultânea, aborto só quando todos cancelam, falha não guardada, descarte ao falhar decifrar/abrir cursor, cópias das chaves de idempotência (`netlify/functions/_shared/cofre-nativo.ts`)
- [x] 1.2 (superada pela versão simples de 06/12/2026) Testes de comportamento em `cofre-nativo.test.ts` (rajada → 1 transação, janela e `key_id` nova, falha não guardada, descarte por verificação, cancelamento parcial, cópia das chaves) e suíte `netlify` + `supabase/functions` afetada
- [x] 1.3a Revisão independente (Codex, 05/12/2026): 1 bloqueante, 3 importantes e 2 menores. Corrigidos 1, 2, 3, 5 e 6; o 4 é preexistente e foi encaminhado à parte
- [x] 1.3b Reconferência (05/12/2026): o bloqueante continuava parcialmente aberto (janela contada do fim da carga, idempotência sem guarda) e havia dois importantes (expulsão de cargas em voo, sinal ignorado na releitura). Corrigidos com testes de fronteira
- [x] 1.3c Retomada em 06/12/2026 (plano de arquitetura, etapa a), sobre o PR do cronômetro: janela limitando a aquisição (revogação em até 15 min) e envoltórios por uso removidos
- [x] 1.3d Medição local antes e depois (`scripts/e2e-conectado/medir-telas.sh`, pilha descartável). Leituras de chave do Vault pela Edge por abertura: Central 13,3 → 0, Lista 10,0 → 0,7, Ficha 15,3 → 1,3. Tempo de `cofre` por abertura: 110–190 ms → ~0
- [x] 1.3e Revisão independente de 06/12/2026, sem bloqueante. Corrigidos: relógio monotônico, cancelamento sem leitura dupla, teto sem releitura sob rajada, proposta alinhada ao escopo e procedimento de rotação
- [x] 1.3f Reconferência de 06/12/2026: reprovada de novo pela fronteira de cancelamento. A coordenação mandou simplificar: sem carga compartilhada, coalescência ou lógica de cancelamento
- [x] 1.3g Reconferência final da versão simples (06/12/2026): aprovada
- [x] 1.3h `verificar:ativacao` em `09246f3e` (`main` com o #275): exit 0
- [ ] 1.3i CI verde fora de draft
- [ ] 1.4 Após merge e release autorizados: medir em produção, com uma sessão por vez, as leituras de `ler_chave_cifra_vault` por abertura de ficha (esperado: ≤ 1 transação por isolate a cada 60 s)
