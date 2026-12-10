import { criarRotaAgendaGoogle } from '../../../netlify/functions/_shared/rota-agenda-google.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';
import { lerAmbienteDoIsolate } from '../_shared/edge/ambiente-isolate.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';

import { atenderDespachoAgenda } from '../_shared/agenda-espelho/funcao-envio.ts';

/** Edge Function de domínio (D7), lote 6. A rota é a mesma que a função Netlify monta, com a
 * fotografia do isolate no lugar de `process.env` e a conexão por operação ao Supavisor (D8) no lugar do pool: composição importada, não copiada (D3). */

export const nome = 'agenda-google';
export const caminhos = [
  '/api/agenda/google/importacao',
  '/api/agenda/google/conectar',
  '/api/agenda/google/desconectar',
  '/api/agenda/google/desconexao/recibo',
  '/api/agenda/google/desconexao/cancelar',
  '/api/agenda/google/conexao',
  '/api/agenda/google/callback',
  '/api/agenda/google/compromissos',
  '/api/agenda/google/operacoes',
  '/api/agenda/google/vinculos',
  '/api/agenda/google/vinculos/retirar',
  '/api/agenda/google/vinculos/consulta',
  '/api/agenda/google/pendencia',
  '/api/agenda/google/reconciliar',
] as const;

const fonte = lerAmbienteDoIsolate();
const rota = criarRotaAgendaGoogle(fonte, configurarDependenciasEdge);

const atenderApi = criarFuncaoEdge(
  {
    nome,
    caminhos,
    atender: (request) => rota(request),
  },
  fonte,
);

// Caminho do Cron, autenticado por sua própria chave. As rotas /api continuam assinadas
// pela Netlify e não encaminham para o despachante.
export function atender(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (
    !url.search &&
    (url.pathname === '/functions/v1/agenda-google/espelho-envio' ||
      url.pathname === '/agenda-google/espelho-envio' ||
      url.pathname === '/espelho-envio')
  )
    return atenderDespachoAgenda(request, fonte);
  return atenderApi(request);
}

// A pilha de paridade pode usar uma porta própria no loopback (`pilha-edge-local.sh servir`).
const portaLocal = Deno.args[0] === '--porta-local' ? Deno.args[1] : undefined;
if (portaLocal === undefined) Deno.serve(atender);
else Deno.serve({ hostname: '127.0.0.1', port: Number(portaLocal) }, atender);
