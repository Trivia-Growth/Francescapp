import { lerAmbienteDoIsolate } from '../_shared/edge/ambiente-isolate.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { criarFilaPostgres } from '../_shared/push/despacho.ts';
import { criarFuncaoEnvio } from '../_shared/push/funcao-envio.ts';

const fonte = lerAmbienteDoIsolate();

export const atender = criarFuncaoEnvio(fonte, () =>
  criarFilaPostgres(configurarDependenciasEdge(fonte).pool),
);

const portaLocal = Deno.args[0] === '--porta-local' ? Deno.args[1] : undefined;
if (portaLocal === undefined) Deno.serve(atender);
else Deno.serve({ hostname: '127.0.0.1', port: Number(portaLocal) }, atender);
