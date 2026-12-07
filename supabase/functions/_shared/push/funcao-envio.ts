import type { FonteDeConfiguracao } from '../configuracao.ts';
import { type FilaAvisos, despacharAvisos } from './despacho.ts';
import { importarChaveVapid } from './web-push.ts';

const cabecalhos = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

async function igualEmTempoConstante(a: string, b: string): Promise<boolean> {
  const codificador = new TextEncoder();
  const [x, y] = await Promise.all([
    crypto.subtle.digest('SHA-256', codificador.encode(a)),
    crypto.subtle.digest('SHA-256', codificador.encode(b)),
  ]);
  const ha = new Uint8Array(x);
  const hb = new Uint8Array(y);
  let diferenca = 0;
  for (let i = 0; i < ha.length; i++) diferenca |= (ha[i] ?? 0) ^ (hb[i] ?? 0);
  return diferenca === 0;
}

/** Função de envio dos avisos no aparelho (item 36). Não é rota de `/api`: quem chama é o
 * pg_net, disparado pelo pg_cron quando há fila, com a chave `FFCM_PUSH_DESPACHO_CHAVE` no
 * cabeçalho. A chamada só esvazia a fila já decidida no banco; não recebe destinatário,
 * conteúdo nem endereço. Sem as chaves VAPID, não envia nada. */
export function criarFuncaoEnvio(
  fonte: FonteDeConfiguracao,
  criarFila: () => FilaAvisos,
  buscar: typeof fetch = fetch,
): (request: Request) => Promise<Response> {
  const despacho = fonte.FFCM_PUSH_DESPACHO_CHAVE ?? '';
  const contato = fonte.FFCM_PUSH_VAPID_CONTATO || fonte.FFCM_APP_ORIGIN || '';
  let chave: ReturnType<typeof importarChaveVapid> | undefined;
  let fila: FilaAvisos | undefined;
  return async (request) => {
    const recusa = () => new Response(null, { status: 404, headers: cabecalhos });
    if (request.method !== 'POST' || despacho.length < 32) return recusa();
    if (!(await igualEmTempoConstante(request.headers.get('x-ffcm-despacho') ?? '', despacho)))
      return recusa();
    if (!/^(mailto:|https:\/\/)/.test(contato))
      return new Response(null, { status: 503, headers: cabecalhos });
    try {
      chave ??= importarChaveVapid(
        fonte.FFCM_PUSH_VAPID_PUBLICA ?? '',
        fonte.FFCM_PUSH_VAPID_PRIVADA ?? '',
      );
      fila ??= criarFila();
      const resumo = await despacharAvisos(fila, { chave: await chave, contato }, buscar);
      // Só contagens: nenhum endpoint, tipo ou pessoa entra no log nem na resposta.
      return Response.json(resumo, { headers: cabecalhos });
    } catch {
      chave = undefined;
      return new Response(null, { status: 503, headers: cabecalhos });
    }
  };
}
