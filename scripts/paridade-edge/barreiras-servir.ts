// Carrega os entrypoints reais e limita o bind do ensaio ao loopback.
const [funcao, porta] = Deno.args;
if (!funcao || !/^barreira-(acesso|contato|equipe|tarefa)$/.test(funcao))
  throw new Error('Informe uma das quatro funções de barreira.');
// Faixa Edge de cada slot da pilha local (55426-55439, +20 por slot; docs/processo/pilhas-locais.md).
if (!porta || !/^554(?:[2468][6-9]|[3579][0-9])$/.test(porta))
  throw new Error(
    'Escolha uma porta Edge de um slot da pilha local (5542[6-9]/5543x, +20 por slot).',
  );

const servir = Deno.serve;
Deno.serve = ((atender: Deno.ServeHandler) =>
  servir({ hostname: '127.0.0.1', port: Number(porta) }, atender)) as typeof Deno.serve;
// Com FFCM_PROVA_EDGE_FUNCAO=api, serve a agregadora no lugar da função de domínio (design E11).
await import(
  `../../supabase/functions/${Deno.env.get('FFCM_PROVA_EDGE_FUNCAO') === 'api' ? 'api' : funcao}/index.ts`
);
