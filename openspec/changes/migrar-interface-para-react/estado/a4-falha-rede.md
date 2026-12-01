# A4 — `servico_indisponivel` com dois sentidos

- **Antes:** `web/servico-preautorizacoes-http.ts` convertia qualquer falha local (rede, tempo
  esgotado, resposta fora do envelope) em `FalhaApi('servico_indisponivel')`, o mesmo código
  da recusa do servidor quando o convite familiar está desligado por produto. A tela Acesso
  da família dizia "O acesso da família ainda não foi liberado" a quem só perdeu a conexão.
- **Agora:** a falha local vira `falha_conexao`, com a mensagem "Não foi possível falar com o
  servidor. Confira a conexão e tente de novo." (na carga e no encerramento).
  `servico_indisponivel` fica só para a recusa do servidor (503), que mantém o aviso de "não
  liberado". Nada de autorização muda.
- **Prova:** `servico-preautorizacoes-http.test.ts` (novo) cobre a rede que falha
  (`falha_conexao`, status 0) e o 503 do servidor (`servico_indisponivel`). Em
  `preautorizacoes-familiares.test.ts`, a falha de conexão mostra a mensagem própria e nunca
  "ainda não foi liberado", e o caso de produto continua com o aviso antigo.
- **Contraprova:** com o código antigo no serviço, o teste novo falhou recebendo
  `servico_indisponivel`. Revertido, passou.
- Ativação local (01/12): lint, typecheck, contratos, cadastro, funções, proxy, web (1.002),
  build, CSP de produção, configuração e `verificar:celular` (160) passaram. RLS local saiu 0.
  `typecheck:deno` não rodou (deno ausente).
