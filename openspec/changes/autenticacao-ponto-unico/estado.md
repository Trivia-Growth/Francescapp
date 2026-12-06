# Estado — autenticacao-ponto-unico

**Atualizado em:** 06/12/2026 · **Branch:** `claude/auth-ponto-unico` · **Por:** Claude (worker Orca)

## Onde está

Refatoração provada, revisada e com a ativação local verde. Sai de draft.

## Última tarefa concluída

- `tasks.md` 1.5a (ativação local).
- `verificar:pr` em `003a2008`: Vitest related 68 arquivos, 375 testes; sem Playwright afetado; Deno ok; sem suíte de banco afetada.
- `verificar:ativacao` (`PATH` com `~/.deno/bin`): exit 0. Contratos 137 (+9 pulados), funções 398 (+6), proxy e web 947 (+16), mais 1.330; celular: 275 cenários.
- Como testar, passos 1 e 2: paridade verde; a mutação "aceita outro usuário" faz o retrato falhar.
- Como testar, passo 3: `medir-telas` (pilha descartável, Administradora fictícia) no ramo e na `origin/main` dão as mesmas telas, com os mesmos pedidos, níveis, não-2xx e contagem de chamadas por etapa (Central 6, Lista 8, Ficha 12). Os não-2xx são iguais nos dois e anteriores a esta mudança. O negativo (outra sessão → 401) é coberto pelo cenário `outra_sessao` do retrato.
- Evidência:
  - retrato: 224 padrões, 470 pares método+padrão (com `/api/telas/ficha` do #282, regenerado sobre a base sem a refatoração), 143 chegam ao Auth em algum cenário; idêntico ao gerado sobre a `origin/main` antes da refatoração;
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

- 1.5b: CI verde fora de draft; merge pela coordenação.

## Bloqueadores

- Nenhum. Merge depende da autorização do solicitante.

## Decisões vigentes nesta mudança

- Sem mudança de comportamento: opções do módulo existem só para reproduzir variações já existentes (`proposal.md`).
- Nomes combinados com a frente do verificador local: `verificarTokenAcesso`, `autenticarSessaoPedido`, `ResultadoToken` com `sessionId: string | null`.

## Pendente de confirmação do solicitante

- Nenhuma.
