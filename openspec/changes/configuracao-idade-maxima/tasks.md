## 1. Idade máxima da configuração

- [x] 1.1 `configuracao-servidor.ts`: idade máxima de 60 s, leitura confirmada vs. não confirmada, `servicoAtivo` com falha fechada, demais valores no padrão de código
- [x] 1.2 Testes em `configuracao-servidor-falha.test.ts` (fronteira de 60 s com releitura falhando, frio com banco fora e ambiente ligado → desligado, número volta ao padrão de código) e ajuste dos testes de roteamento que dependiam do fallback de ambiente
- [ ] 1.3 Revisão independente e CI verde
