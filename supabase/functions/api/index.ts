import { tabelaEncaminhamentoApi } from '../../../netlify/functions/_shared/encaminhamento-api.ts';
import { criarAgregadora } from '../_shared/edge/agregadora.ts';
import { lerAmbienteDoIsolate } from '../_shared/edge/ambiente-isolate.ts';
import { dominiosDaApi } from './dominios.ts';

/** Edge Function agregadora (design E11). Os padrões e o domínio de cada um vêm da tabela de
 * encaminhamento, a mesma que gera as regras da Netlify e que o teste mantém igual aos
 * `caminhos` de cada função de domínio. As funções de domínio continuam publicadas para
 * reversão por linha de tabela (E4). */

export const nome = 'api';

export const { caminhos, atender } = criarAgregadora({
  nome,
  tabela: tabelaEncaminhamentoApi,
  dominios: dominiosDaApi,
  fonte: lerAmbienteDoIsolate(),
});

// A pilha de paridade pode usar uma porta própria no loopback.
const portaLocal = Deno.args[0] === '--porta-local' ? Deno.args[1] : undefined;
if (portaLocal === undefined) Deno.serve(atender);
else Deno.serve({ hostname: '127.0.0.1', port: Number(portaLocal) }, atender);
