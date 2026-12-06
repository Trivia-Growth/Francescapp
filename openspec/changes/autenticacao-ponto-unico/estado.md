# Estado — autenticacao-ponto-unico

**Atualizado em:** 06/12/2026 · **Branch:** `claude/auth-ponto-unico` · **Por:** Claude (worker Orca)

## Onde está

Refatoração feita e provada contra o retrato da `main`. PR em draft, aguardando a revisão independente.

## Última tarefa concluída

- `tasks.md` 1.3.
- Evidência:
  - retrato: 222 padrões, 468 pares método+padrão, 141 deles chegam ao Auth em algum cenário; idêntico ao gerado sobre a `origin/main` antes da refatoração;
  - o retrato pega mutações: trocar o resultado do cookie renovado ou ignorar o usuário da sessão fazem o teste falhar (conferido à mão, revertido);
  - 3 gerações seguidas do retrato idênticas (determinístico);
  - `vitest related` dos arquivos alterados: 67 arquivos, 371 testes, verdes;
  - `typecheck:todos` verde.
- **Limitação:** escritas com corpo `{}` param na validação de entrada antes do Auth em várias rotas (422). Nelas o retrato prova só a borda; o caminho de autenticação dessas rotas é o mesmo bloco da leitura, coberto pelos cenários GET e pelo teste do módulo.

## Próximo passo

- 1.4: revisão independente do diff.

## Bloqueadores

- Nenhum. Merge depende da autorização do solicitante.

## Decisões vigentes nesta mudança

- Sem mudança de comportamento: opções do módulo existem só para reproduzir variações já existentes (`proposal.md`).
- Nomes combinados com a frente do verificador local: `verificarTokenAcesso`, `autenticarSessaoPedido`, `ResultadoToken` com `sessionId: string | null`.

## Pendente de confirmação do solicitante

- Nenhuma.
