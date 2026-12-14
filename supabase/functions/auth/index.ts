import { criarRotaAuth } from '../../../netlify/functions/_shared/rota-auth.ts';
import { lerAmbienteDoIsolate } from '../_shared/edge/ambiente-isolate.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';

export const nome = 'auth';
export const caminhos = [
  '/api/sessao',
  '/api/auth/google',
  '/api/auth/tecnica',
  '/api/auth/interno',
  '/api/auth/interno/confirmacao/solicitar',
  '/api/auth/interno/confirmacao/verificar',
  '/api/auth/familiar',
  '/api/auth/familiar/ativar',
  '/api/auth/familiar/convite-link',
  '/api/auth/callback',
  '/api/auth/renovar',
  '/api/sessao/sair',
  '/api/familiar/sessao',
  '/api/familiar/sessao/sair',
] as const;

const fonte = lerAmbienteDoIsolate();
const rota = criarRotaAuth(fonte, configurarDependenciasEdge);

export const atender = criarFuncaoEdge({ nome, caminhos, atender: rota }, fonte);

// A pilha de paridade pode usar uma porta própria no loopback.
const portaLocal = Deno.args[0] === '--porta-local' ? Deno.args[1] : undefined;
if (portaLocal === undefined) Deno.serve(atender);
else Deno.serve({ hostname: '127.0.0.1', port: Number(portaLocal) }, atender);
