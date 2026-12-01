import { configurarDependenciasNativas } from '../../../netlify/functions/_shared/configurar-dependencias-nativas.ts';
import { criarEntradaPlanoNativa } from '../../../netlify/functions/_shared/entrada-plano-nativa.ts';
import { decidirServicoAtivo } from '../_shared/edge/ambiente-isolate.ts';
import { respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';

/** Edge Function de domínio (D7). Composição importada, não copiada (D3). Ordem dos gates
 * literal em relação a `netlify/functions/plano.ts`. */

export const nome = 'plano';
export const caminhos = [
  '/api/pacientes/:paciente_id/plano',
  '/api/pacientes/:paciente_id/plano/:objetivo_id',
  '/api/pacientes/:paciente_id/plano/:objetivo_id/historico',
  '/api/plano/reserva/consultar',
  '/api/plano/reserva',
  '/api/plano/reserva/encerrar',
  '/api/plano/reserva/reconhecer',
] as const;

let entrada: ReturnType<typeof criarEntradaPlanoNativa> | undefined;
let dependencias: ReturnType<typeof configurarDependenciasNativas> | undefined;

export const atender = criarFuncaoEdge({
  nome,
  caminhos,
  async atender(request, { fonte }) {
    // Autorização real fica no banco (sessão, concessão e atestado).
    try {
      dependencias ??= configurarDependenciasNativas(fonte);
      entrada ??= criarEntradaPlanoNativa(dependencias);
    } catch {
      return respostaDeErroEdge('configuracao_indisponivel');
    }
    // Interruptor administrado pela tela (`ffcm.plano.ativo`), com a variável de ambiente como padrão quando
    // o banco não responde ou não tem a chave. Não é autorização.
    if (
      !(await decidirServicoAtivo(
        dependencias.pool,
        'ffcm.plano.ativo',
        fonte,
        'FFCM_PLANO_ATIVADO',
      ))
    )
      return respostaDeErroEdge('servico_indisponivel');
    return entrada.atender(request);
  },
});

Deno.serve(atender);
