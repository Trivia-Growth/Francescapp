import { configurarDependenciasNativas } from '../../../netlify/functions/_shared/configurar-dependencias-nativas.ts';
import { criarEntradaAprovadorPlanoNativa } from '../../../netlify/functions/_shared/entrada-aprovador-plano-nativa.ts';
import { decidirServicoAtivo } from '../_shared/edge/ambiente-isolate.ts';
import { respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';

/** Edge Function de domínio (D7). Composição importada, não copiada (D3). Ordem dos gates
 * literal em relação a `netlify/functions/aprovador-plano.ts`. */

export const nome = 'aprovador-plano';
export const caminhos = ['/api/admin/aprovador-plano'] as const;

let entrada: ReturnType<typeof criarEntradaAprovadorPlanoNativa> | undefined;
let dependencias: ReturnType<typeof configurarDependenciasNativas> | undefined;

export const atender = criarFuncaoEdge({
  nome,
  caminhos,
  async atender(request, { fonte }) {
    // Administrador-only; autorização real fica no banco. Desativado por padrão.
    try {
      dependencias ??= configurarDependenciasNativas(fonte);
      entrada ??= criarEntradaAprovadorPlanoNativa(dependencias);
    } catch {
      return respostaDeErroEdge('configuracao_indisponivel');
    }
    // Interruptor administrado pela tela (`ffcm.plano.aprovador_ativo`), com a variável de ambiente como padrão quando
    // o banco não responde ou não tem a chave. Não é autorização.
    if (
      !(await decidirServicoAtivo(
        dependencias.pool,
        'ffcm.plano.aprovador_ativo',
        fonte,
        'FFCM_APROVADOR_PLANO_ATIVO',
      ))
    )
      return respostaDeErroEdge('servico_indisponivel');
    return entrada.atender(request);
  },
});

Deno.serve(atender);
