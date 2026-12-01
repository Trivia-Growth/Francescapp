import { configurarDependenciasNativas } from '../../../netlify/functions/_shared/configurar-dependencias-nativas.ts';
import { criarEntradaLinhaTempoNativa } from '../../../netlify/functions/_shared/entrada-linha-tempo-nativa.ts';
import { decidirServicoAtivo } from '../_shared/edge/ambiente-isolate.ts';
import { respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';

/** Edge Function de domínio (D7). Composição importada, não copiada (D3); a ordem dos gates é
 * literal em relação a `netlify/functions/linha-tempo.ts`, cujo interruptor fixo está LIGADO
 * desde 13/11/2026 (FR-007): o interruptor real é `ffcm.linha_tempo.ativa`. */

export const nome = 'linha-tempo';
export const caminhos = ['/api/pacientes/:paciente_id/linha-tempo'] as const;

let entrada: ReturnType<typeof criarEntradaLinhaTempoNativa> | undefined;
let dependencias: ReturnType<typeof configurarDependenciasNativas> | undefined;

export const atender = criarFuncaoEdge({
  nome,
  caminhos,
  async atender(request, { fonte }) {
    try {
      dependencias ??= configurarDependenciasNativas(fonte);
      entrada ??= criarEntradaLinhaTempoNativa(dependencias);
    } catch {
      return respostaDeErroEdge('configuracao_indisponivel');
    }
    if (
      !(await decidirServicoAtivo(
        dependencias.pool,
        'ffcm.linha_tempo.ativa',
        fonte,
        'FFCM_LINHA_TEMPO_ATIVA',
      ))
    )
      return respostaDeErroEdge('servico_indisponivel');
    return entrada.atender(request);
  },
});

Deno.serve(atender);
