## Por que

O plano de arquitetura de 06/12/2026 foi aprovado pelo dono (item 32). Este é o item 1 da etapa (a). A revisão do plano pediu um cronômetro por etapa logo no início: hoje os números por pedido saem só de contadores agregados do banco, e sem medir por etapa não dá para saber se cada fatia (cache do cofre, sem `getUser`, uma transação por pedido) entregou o que prometeu.

## O que muda

- **Medidor por pedido.** Cada pedido que passa pela borda Edge (`criarFuncaoEdge`: a agregadora `api`, a `auth` e as funções de domínio) ganha um medidor no contexto assíncrono (`AsyncLocalStorage`).
- **Etapas medidas** nos pontos únicos de passagem, sem tocar nas 120 composições:
  - `borda`: assinatura da regra da Netlify;
  - `auth`: GoTrue, `/auth/v1/*`;
  - `sessao`: RPCs de sessão `consultar_sessao(_pedido)_nativa` e `admitir_sessao*_nativa`;
  - `cofre`: `carregarCofreNativo`;
  - `config`: leitura de `configuracao-servidor`;
  - `rpc`: demais RPCs e Storage.
- **Modos.** `FFCM_SERVER_TIMING` vem desligado por padrão e aceita `cabecalho`, `registro` ou os dois:
  - `cabecalho` acrescenta `Server-Timing: <etapa>;dur=<ms somados>;desc="<chamadas>", …, total;dur=<ms>`;
  - `registro` escreve uma linha JSON por pedido com método, padrão de rota, status, total e etapas.
- **Agregação local:** `scripts/local/agregar-server-timing.mjs` agrega as linhas de registro por rota (p50/p95 do total e média de chamadas e ms por etapa).
- **Bancada local por tela:** `scripts/e2e-conectado/medir-telas.sh` mede Central, Lista e Ficha da Administradora fictícia na pilha descartável. Registra pedidos, níveis em série, status, `Server-Timing` por pedido, transações (`xact_commit`) e chamadas de função (`track_functions = pl`).

## Fora do escopo

- Proxy assinado da Netlify e front, que estão com outras frentes.
- Ligar o cronômetro em produção: é decisão de operação; nesta etapa nada vai à produção.
- Funções Netlify, que seguem como reversão e não passam por `criarFuncaoEdge`.

## Segurança

- **Sem dado sensível.** O cabeçalho e o registro levam só nomes de etapa, contagens, milissegundos e o **padrão** de rota (com `:paciente_id`, nunca o ID). Não levam nome de RPC, caminho concreto, usuário, corpo nem erro.
- **Canal de tempo.** O `Server-Timing` revela ao navegador quanto cada etapa levou. Como o status da resposta já revela o resultado, o ganho para um atacante é pequeno. Mesmo assim o cabeçalho vem desligado por padrão, e o modo `registro` permite medir sem expor nada ao cliente.
- **Nada muda no atendimento** com o cronômetro desligado. Ligado, a resposta só ganha o cabeçalho.
