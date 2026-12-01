import { configurarDependenciasNativas } from '../../../netlify/functions/_shared/configurar-dependencias-nativas.ts';
import { listaConfigurada } from '../../../netlify/functions/_shared/configuracao-servidor.ts';
import { criarEntradaDiarioNativa } from '../../../netlify/functions/_shared/entrada-diario-nativa.ts';
import { decidirServicoAtivo } from '../_shared/edge/ambiente-isolate.ts';
import { cabecalhosErroEdge, respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';

/** Edge Function de domínio (D7). Composição importada, não copiada (D3); a ordem dos gates é
 * literal em relação a `netlify/functions/diario.ts`. */

export const nome = 'diario';
export const caminhos = [
  '/api/pacientes/:paciente_id/diario',
  '/api/diario/disponibilidade',
] as const;

let entrada: ReturnType<typeof criarEntradaDiarioNativa> | undefined;
let dependencias: ReturnType<typeof configurarDependenciasNativas> | undefined;

export const atender = criarFuncaoEdge({
  nome,
  caminhos,
  async atender(request, { fonte }) {
    const url = new URL(request.url);
    try {
      dependencias ??= configurarDependenciasNativas(fonte);
      entrada ??= criarEntradaDiarioNativa(dependencias);
    } catch {
      return respostaDeErroEdge('configuracao_indisponivel');
    }
    // Interruptor da tela, com o ambiente como padrão. Não é autorização.
    const disponivel = await decidirServicoAtivo(
      dependencias.pool,
      'ffcm.diario.ativo',
      fonte,
      'FFCM_DIARIO_ATIVADO',
    );
    if (url.pathname === '/api/diario/disponibilidade') {
      if (request.method !== 'GET' || url.search || url.hash)
        return respostaDeErroEdge('servico_indisponivel');
      // Áreas da síntese (FR-009): metadado organizacional, sem dado pessoal.
      const areas = disponivel
        ? await listaConfigurada(dependencias.pool, 'ffcm.diario.areas_sintese', [])
        : [];
      return Response.json(
        { dados: { disponivel, areas }, request_id: crypto.randomUUID() },
        { headers: cabecalhosErroEdge },
      );
    }
    if (!disponivel) return respostaDeErroEdge('servico_indisponivel');
    return entrada.atender(request);
  },
});

Deno.serve(atender);
