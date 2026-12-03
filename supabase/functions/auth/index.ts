import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';
import { atender as atenderDominio } from './rota.ts';

/** Edge Function de identidade (D7). Decisão de 01/12/2026 (design E9): só a leitura da
 * sessão migra antes; entrada, callback Google e saídas continuam em `netlify/functions/auth.ts`
 * até o último lote (E2). Nenhum caminho que emite ou apaga cookie está declarado aqui.
 *
 * A composição é a mesma de `auth.ts` (D3): `consultarSessaoNativa`, que lê o cookie do
 * Supabase Auth, valida no Auth e confere perfil vigente no banco, e nunca publica cookie. */

export const nome = 'auth';
export const caminhos = ['/api/sessao'] as const;

export const atender = criarFuncaoEdge({ nome, caminhos, atender: atenderDominio });

// A pilha de paridade pode usar uma porta própria no loopback.
const portaLocal = Deno.args[0] === '--porta-local' ? Deno.args[1] : undefined;
if (portaLocal === undefined) Deno.serve(atender);
else Deno.serve({ hostname: '127.0.0.1', port: Number(portaLocal) }, atender);
