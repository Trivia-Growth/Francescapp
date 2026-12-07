# Tarefas — assistente-dar-acesso (item 34)

- [x] 1. Spec curta: proposta, design (decisões e ameaças), delta FR-125, estado.
- [x] 2. Execução do plano (`web/dar-acesso-execucao.ts`): conta, convite, vínculos, conferência automática das barreiras (versão G), parada no primeiro resultado incerto; testes Vitest com dublês (positivo, incerto, pendência alheia, sessão trocada).
- [x] 3. Tela do assistente (`web/dar-acesso.tsx`): quatro passos da Administradora, três do CM, mensagem final; área em Administração e botão em "Meus casos".
- [x] 4. Prova conectada Playwright por perfil na pilha local (Administradora cria Profissional interno com casos; Google e Família explicados; conta existente; CM liga equipe e família no caso dele; negativas de profissional comum, Financeiro, Família e CM em caso alheio pela API) e capturas 390/1440.
- [x] 5. Revisão independente (autorização) feita e achados corrigidos; `verificar:ativacao` e `verificar:banco --todos` verdes; roteiro "Como testar" (prova conectada) verde; selo `verificar:pr` e `pr-pronto` no PR #302.
