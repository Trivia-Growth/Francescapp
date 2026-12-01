import {
  documentoRedeCuidadoSchema,
  salvarRedeCuidadoSchema,
} from '../../../packages/contracts/src/rede-cuidado.ts';
import { DOCUMENTO_REDE_CUIDADO } from '../../../netlify/functions/_shared/compor-documento-paciente-nativo.ts';
import { configurarDependenciasNativas } from '../../../netlify/functions/_shared/configurar-dependencias-nativas.ts';
import { criarEntradaDocumentoPacienteNativa } from '../../../netlify/functions/_shared/entrada-documento-paciente-nativa.ts';
import { decidirServicoAtivo } from '../_shared/edge/ambiente-isolate.ts';
import { respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';

/** Edge Function de domínio (D7). Composição importada, não copiada (D3); a ordem dos gates é
 * literal em relação a `netlify/functions/rede-cuidado.ts`. */

export const nome = 'rede-cuidado';
export const caminhos = ['/api/pacientes/:paciente_id/rede-cuidado'] as const;

const corpoSchema = salvarRedeCuidadoSchema.transform((valor) => ({
  versao_esperada: valor.versao_esperada,
  conteudo: valor.pessoas,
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
        DOCUMENTO_REDE_CUIDADO,
        'rede-cuidado',
        corpoSchema,
        documentoRedeCuidadoSchema,
        dependencias,
      );
    } catch {
      return respostaDeErroEdge('configuracao_indisponivel');
    }
    // Interruptor da tela (`ffcm.rede_cuidado.ativa`), com o ambiente como padrão. Não é autorização.
    if (
      !(await decidirServicoAtivo(
        dependencias.pool,
        'ffcm.rede_cuidado.ativa',
        fonte,
        'FFCM_REDE_CUIDADO_ATIVADA',
      ))
    )
      return respostaDeErroEdge('servico_indisponivel');
    return entrada.atender(request);
  },
});

Deno.serve(atender);
