import { consultarSessaoNativa } from '../../../netlify/functions/_shared/auth-nativo/sessao.ts';
import { interruptorDeAmbiente } from '../_shared/edge/ambiente-isolate.ts';
import { respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';

/** Edge Function de identidade (D7). Decisão de 01/12/2026 (design E9): só a leitura da
 * sessão migra antes; entrada, callback Google e saídas continuam em `netlify/functions/auth.ts`
 * até o último lote (E2). Nenhum caminho que emite ou apaga cookie está declarado aqui.
 *
 * A composição é a mesma de `auth.ts` (D3): `consultarSessaoNativa`, que lê o cookie do
 * Supabase Auth, valida no Auth e confere perfil vigente no banco, e nunca publica cookie. */

export const nome = 'auth';
export const caminhos = ['/api/sessao'] as const;

export const atender = criarFuncaoEdge({
  nome,
  caminhos,
  atender(request, { fonte }) {
    // Literal em relação a `auth.ts`: o interruptor desta rota vem SÓ do ambiente, nunca do
    // banco — um valor errado no banco trancaria todo mundo para fora sem saída pela tela
    // (13/11/2026). Não migrar para `decidirServicoAtivo`.
    if (!interruptorDeAmbiente(fonte, 'FFCM_AUTH_ATIVADO'))
      return Promise.resolve(respostaDeErroEdge('servico_indisponivel'));
    return consultarSessaoNativa(request, fonte);
  },
});

// A pilha de paridade pode usar uma porta própria no loopback.
const portaLocal = Deno.args[0] === '--porta-local' ? Deno.args[1] : undefined;
if (portaLocal === undefined) Deno.serve(atender);
else Deno.serve({ hostname: '127.0.0.1', port: Number(portaLocal) }, atender);
