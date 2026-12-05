// Usa o entrypoint real do piloto e troca apenas a porta de escuta no ensaio local.
const porta = Number(Deno.args[0]);
if (!Number.isInteger(porta) || porta < 55426 || porta > 55439)
  throw new Error('Escolha uma porta local do Francescapp entre 55426 e 55439.');

const servir = Deno.serve;
Deno.serve = ((atender: Deno.ServeHandler) =>
  servir({ hostname: '127.0.0.1', port: porta }, atender)) as typeof Deno.serve;
// Com FFCM_PROVA_EDGE_FUNCAO=api, serve a agregadora no lugar da função de domínio (design E11).
if (Deno.env.get('FFCM_PROVA_EDGE_FUNCAO') === 'api')
  await import('../../supabase/functions/api/index.ts');
else await import('../../supabase/functions/regras-atendimento/index.ts');
