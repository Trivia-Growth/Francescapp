/** Função Edge mínima para medir a **partida a frio do Edge Runtime do Supabase** (tarefa 1.4).
 *
 * Não vive em `supabase/functions/`: é instrumento de medição, não rota de domínio. O
 * roteiro `scripts/medir-partida-frio-edge.sh` a copia para o projeto local antes de medir.
 *
 * `inicioDoModulo` é avaliado quando o isolate carrega o módulo — isto é, na partida a frio.
 * A resposta devolve quanto tempo passou entre esse instante e o atendimento da requisição,
 * e quantas requisições este isolate já atendeu. Um isolate novo responde `atendidas: 1`. */

const inicioDoModulo = performance.now();
const nascido = new Date().toISOString();
const isolate = crypto.randomUUID();
let atendidas = 0;
let emVoo = 0;

/** `?espera_ms=N` (até 2 s) segura a resposta como uma ida ao banco seguraria: com pedidos
 * paralelos, `isolate` e `em_voo` dizem se o mesmo isolate atendeu mais de um ao mesmo tempo
 * (design E11, pergunta da concorrência). */
Deno.serve(async (requisicao: Request) => {
  atendidas += 1;
  const ordem = atendidas;
  emVoo += 1;
  const emVooNaChegada = emVoo;
  const espera = Math.min(Number(new URL(requisicao.url).searchParams.get('espera_ms')) || 0, 2000);
  if (espera > 0) await new Promise((resolver) => setTimeout(resolver, espera));
  emVoo -= 1;
  return new Response(
    JSON.stringify({
      atendidas: ordem,
      isolate,
      em_voo_na_chegada: emVooNaChegada,
      isolate_nascido_em: nascido,
      ms_desde_o_carregamento_do_modulo: Number((performance.now() - inicioDoModulo).toFixed(1)),
    }),
    { headers: { 'content-type': 'application/json' } },
  );
});
