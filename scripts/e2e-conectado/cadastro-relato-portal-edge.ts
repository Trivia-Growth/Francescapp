// [TESTE] Os dois entrypoints reais compartilham a porta Edge deste slot de Chromium.
const slot = Number(Deno.env.get('FFCM_PILHA_SLOT'));
const porta = Number(Deno.env.get('FFCM_EDGE_PORTA'));
if (![2, 3, 4].includes(slot) || porta !== 55426 + 20 * (slot - 1)) {
  throw new Error('Informe o slot descartável da prova 2A.');
}

const servir = Deno.serve;
// Como em paridade-edge/plano-servir.ts, só trocamos o bind dos entrypoints.
Deno.serve = (() => undefined) as unknown as typeof Deno.serve;
const api = await import('../../supabase/functions/api/index.ts');
const auth = await import('../../supabase/functions/auth/index.ts');
Deno.serve = servir;
servir({ hostname: '127.0.0.1', port: porta }, (pedido) => {
  const caminho = new URL(pedido.url).pathname;
  return (caminho.startsWith('/auth/') ? auth.atender : api.atender)(pedido);
});
