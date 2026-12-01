import {
  documentoContextoCuidadoSchema,
  salvarContextoCuidadoSchema,
} from '../../../packages/contracts/src/contexto-cuidado.ts';
import { DOCUMENTO_CONTEXTO_CUIDADO } from '../../../netlify/functions/_shared/compor-documento-paciente-nativo.ts';
import { configurarDependenciasNativas } from '../../../netlify/functions/_shared/configurar-dependencias-nativas.ts';
import { criarEntradaDocumentoPacienteNativa } from '../../../netlify/functions/_shared/entrada-documento-paciente-nativa.ts';
import { decidirServicoAtivo } from '../_shared/edge/ambiente-isolate.ts';
import { respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';

/** Edge Function de domínio (D7). Composição importada, não copiada (D3); a ordem dos gates é
 * literal em relação a `netlify/functions/contexto-cuidado.ts`. */

export const nome = 'contexto-cuidado';
export const caminhos = ['/api/pacientes/:paciente_id/contexto-cuidado'] as const;

const corpoSchema = salvarContextoCuidadoSchema.transform((valor) => ({
  versao_esperada: valor.versao_esperada,
  conteudo: valor.elementos,
}));

let entrada: ReturnType<typeof criarEntradaDocumentoPacienteNativa> | undefined;
let dependencias: ReturnType<typeof configurarDependenciasNativas> | undefined;

export const atender = criarFuncaoEdge({
  nome,
  caminhos,
  async atender(request, { fonte }) {
    try {
      dependencias ??= configurarDependenciasNativas(fonte);
      entrada ??= criarEntradaDocumentoPacienteNativa(
        DOCUMENTO_CONTEXTO_CUIDADO,
        'contexto-cuidado',
        corpoSchema,
        documentoContextoCuidadoSchema,
        dependencias,
      );
    } catch {
      return respostaDeErroEdge('configuracao_indisponivel');
    }
    // Interruptor da tela (`ffcm.contexto_cuidado.ativo`), com o ambiente como padrão. Não é autorização.
    if (
      !(await decidirServicoAtivo(
        dependencias.pool,
        'ffcm.contexto_cuidado.ativo',
        fonte,
        'FFCM_CONTEXTO_CUIDADO_ATIVADO',
      ))
    )
      return respostaDeErroEdge('servico_indisponivel');
    return entrada.atender(request);
  },
});

Deno.serve(atender);
