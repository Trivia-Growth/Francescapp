// Carrega o entrypoint real em Deno. Apenas o bind muda no ensaio local.
const [funcao, porta] = Deno.args;
if (!funcao || !/^[a-z-]+$/.test(funcao) || !porta || !/^[1-9][0-9]{3,4}$/.test(porta))
  throw new Error('Informe a função e a porta local.');

const servir = Deno.serve;
Deno.serve = ((atender: Deno.ServeHandler) =>
  servir({ hostname: '127.0.0.1', port: Number(porta) }, atender)) as typeof Deno.serve;
// Com FFCM_PROVA_EDGE_FUNCAO=api, serve a agregadora no lugar da função de domínio (design E11).
await import(
  `../../supabase/functions/${Deno.env.get('FFCM_PROVA_EDGE_FUNCAO') === 'api' ? 'api' : funcao}/index.ts`
);
