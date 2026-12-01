import { configurarDependenciasNativas } from '../../../netlify/functions/_shared/configurar-dependencias-nativas.ts';
import { criarEntradaSaudeNativa } from '../../../netlify/functions/_shared/entrada-saude-nativa.ts';
import { decidirServicoAtivo, interruptorDeAmbiente } from '../_shared/edge/ambiente-isolate.ts';
import { cabecalhosErroEdge, respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';

/** Edge Function de domínio (D7). Composição importada, não copiada (D3); a ordem dos gates é
 * literal em relação a `netlify/functions/saude.ts`. */

export const nome = 'saude';
export const caminhos = [
  '/api/pacientes/:paciente_id/saude',
  '/api/saude/disponibilidade',
] as const;

let entrada: ReturnType<typeof criarEntradaSaudeNativa> | undefined;
let dependencias: ReturnType<typeof configurarDependenciasNativas> | undefined;

export const atender = criarFuncaoEdge({
  nome,
  caminhos,
  async atender(request, { fonte }) {
    const url = new URL(request.url);
    const disponibilidade = url.pathname === '/api/saude/disponibilidade';
    if (disponibilidade && (request.method !== 'GET' || url.search || url.hash))
      return respostaDeErroEdge('servico_indisponivel');
    try {
      dependencias ??= configurarDependenciasNativas(fonte);
      entrada ??= criarEntradaSaudeNativa(dependencias);
    } catch {
      // Sem acesso ao banco, o ambiente é o padrão de última instância (como na Netlify).
      if (disponibilidade)
        return respostaDisponibilidade(interruptorDeAmbiente(fonte, 'FFCM_SAUDE_ATIVADA'));
      return respostaDeErroEdge('configuracao_indisponivel');
    }
    // Interruptor da tela, com o ambiente como padrão. Não é autorização.
    const disponivel = await decidirServicoAtivo(
      dependencias.pool,
      'ffcm.saude.ativa',
      fonte,
      'FFCM_SAUDE_ATIVADA',
    );
    if (disponibilidade) return respostaDisponibilidade(disponivel);
    if (!disponivel) return respostaDeErroEdge('servico_indisponivel');
    return entrada.atender(request);
  },
});

function respostaDisponibilidade(disponivel: boolean): Response {
  return Response.json(
    { dados: { disponivel }, request_id: crypto.randomUUID() },
    { headers: cabecalhosErroEdge },
  );
}

Deno.serve(atender);
