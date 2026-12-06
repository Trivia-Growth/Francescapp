# Estado — autenticacao-ponto-unico

**Atualizado em:** 06/12/2026 · **Branch:** `claude/auth-ponto-unico` · **Por:** Claude (worker Orca)

## Onde está

Refatoração feita, provada contra o retrato da `main` e aprovada na revisão independente. PR #283 em draft.

## Última tarefa concluída

- `tasks.md` 1.4 (e 1.3).
- Evidência:
  - retrato: 222 padrões, 468 pares método+padrão, 141 deles chegam ao Auth em algum cenário; idêntico ao gerado sobre a `origin/main` antes da refatoração;
  - o retrato pega mutações: trocar o resultado do cookie renovado ou ignorar o usuário da sessão fazem o teste falhar (conferido à mão, revertido);
  - 3 gerações seguidas do retrato idênticas (determinístico);
  - `vitest related` dos arquivos alterados: 67 arquivos, 371 testes, verdes;
  - `typecheck:todos` verde.
- Revisão independente (06/12/2026): aprovar com ajustes, sem bloqueante. Nenhuma mudança observável nem relaxamento. Ajustes aplicados: `registro-turno-edge.ts` (já com `getClaims`) citado nas exceções; limitações da prova registradas abaixo.
- **Limitações da prova (conferidas só por leitura na revisão):**
  - 11 arquivos alterados não chegam ao módulo no retrato, porque a entrada `{}` é recusada antes (422): `agenda-operacao`, `vinculo-familia`, `api/busca`, `api/contatos-coordenacao`, `compor-acesso-paciente`, `compor-aprovar-objetivo-plano`, `compor-contato`, `compor-consulta-vinculo-familiar`, `compor-vinculo-familiar`, `compor-preautorizacao-familiar`, `compor-realizacao-compromisso`;
  - `registrarFalhaOperacional` não entra no retrato;
  - nenhum cenário aborta o pedido;
  - a escolha da opção `cookiesAlterados` por chamador (`sessao`, `sessao-familiar`, `operacao-protegida`, `saida*`) não é provada pelo retrato, só pelo teste do módulo e pela leitura.
- Equivalências não literais e não observáveis: `leituras-carteira` e `portal-familia-handler` lançam no aborto em vez de responder 503 (a resposta já era descartada pelo `noPrazo` do chamador); `equipe-caso` confere o cookie antes do erro da consulta de sessão.

## Próximo passo

- 1.5: `verificar:pr`, ativação e CI fora de draft.

## Bloqueadores

- Nenhum. Merge depende da autorização do solicitante.

## Decisões vigentes nesta mudança

- Sem mudança de comportamento: opções do módulo existem só para reproduzir variações já existentes (`proposal.md`).
- Nomes combinados com a frente do verificador local: `verificarTokenAcesso`, `autenticarSessaoPedido`, `ResultadoToken` com `sessionId: string | null`.

## Pendente de confirmação do solicitante

- Nenhuma.
