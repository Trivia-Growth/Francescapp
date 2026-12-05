# Design — revogar-conta-gerenciada

## Camadas de corte (todas na mesma transação)

| Camada | O que faz | Por quê |
|---|---|---|
| `acesso_gerenciado.estado = 'revogado'` | `contexto_acesso_vigente` e a confirmação por código exigem `ativo`/`aguardando_*` | Bloqueia o caminho gerenciado sem redefinir funções que outras frentes alteram |
| `public.usuario.ativo = false` (+`versao`) | Todos os caminhos de autorização conferem `u.ativo`, inclusive a admissão Google legada (`identidade.sessao_nativa`) | Impede que uma concessão Google vinculada readmita a conta por fora do caminho gerenciado |
| `identidade.sessao.encerrada_em` | Encerra todas as sessões da aplicação da conta | Derruba na hora a sessão que já estava aberta |
| `auth.sessions`/`auth.refresh_tokens` apagados, `auth.users.banned_until` | Pela ponte `auth_privado.aplicar_estado_conta_gerenciada`, que só aplica o estado já gravado | O GoTrue não renova a sessão nem emite uma nova (recurso nativo do Supabase) |

## Decisões

- **Sem redefinir `api.acesso_gerenciado_privado` nem `contexto_acesso_vigente`:** o PR #248 os altera por troca de trecho. Por isso existe uma RPC nova e uma tabela de histórico separada. A forma da lista não muda, e o código antigo segue lendo a lista entre a migration e o deploy, até a primeira revogação.
- **Privilégios do owner amarrados ao estado:** `update(ativo)` só quando o valor acompanha o estado da conta gerenciada, `update(encerrada_em)` só para a sessão de conta revogada e inserção no histórico só pelo próprio ator, coerente com o estado gravado.
- **Última Administradora:** conta outras Administradoras com usuário ativo, concessão vinculada (Google ou interna), fora da exceção técnica e, se gerenciadas, com acesso `ativo`. A decisão é tomada sob `pg_advisory_xact_lock`, depois de nova autorização do ator. Uma Administradora revogada enquanto esperava a trava não age.
- **Erros públicos:** `ultima_administradora` e `conta_protegida` saem como `conflito` (409), sem detalhe. A tela explica as causas possíveis.
- **Repetição:** revogar uma conta já revogada, ou reativar uma já ativa, devolve `repeticao: true` sem novo histórico. O cliente não repete o pedido sozinho. Um resultado incerto manda conferir a linha.

## Limites

- Em produção, a ponte depende de `postgres` ter DML em `auth.users`, `auth.sessions` e `auth.refresh_tokens`, como no Supabase local (provado pela pilha). O ensaio sobre o esquema de produção usa stand-ins dessas colunas.
- Recusa de autorização auditada como `negado`, sem o motivo estruturado da recusa (mesmo padrão de `acesso_gerenciado_privado`).
