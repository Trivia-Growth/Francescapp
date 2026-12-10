# Estado — Anamnese por faixa etária

- Base `6d8f1856` da main, checkout exclusivo. Planejamento inicial do item 37.
- Próximo passo: implementar a seleção no fluxo autenticado e provar de forma focal.
- Pilha integrada e gates pesados aguardam janela da coordenação após #335.

- PR draft #337 aberto com a proposta e o roteiro de aceite. Implementação preparada no checkout exclusivo com seção privada e guia. A seleção conserva o roteiro comum e as respostas gravadas e usa as listas etárias configuradas ou as perguntas padrão.
- Verificação rápida passou em lint, typecheck, ambiente e ordem de migrations. Node 24.22.3 nesta rodada, fora da faixa Node 22 do projeto. Os dois arquivos focais passaram com 28 testes, cobrindo virada civil dos 12 e 18, fallback, guia e resposta preexistente. Validação estrita do OpenSpec passou na abertura.
- A verificação rápida e os testes focais antecederam os últimos ajustes pontuais no fallback de cifra e no roteiro conectado. O Biome focado e `git diff --check` passaram após o ajuste.
- Pendente de janela: ensaio da migration sobre a referência local, prova conectada do guia para adulto, D5 e revogação, matriz SQL de acesso e prova do histórico real. Não enviar migration antes de `verificar:banco` e ensaio da referência. Revisões independentes seguem pendentes.
