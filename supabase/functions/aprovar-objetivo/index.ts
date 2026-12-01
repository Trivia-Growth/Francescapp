import { configurarDependenciasNativas } from '../../../netlify/functions/_shared/configurar-dependencias-nativas.ts';
import { criarEntradaAprovarObjetivoPlanoNativa } from '../../../netlify/functions/_shared/entrada-aprovar-objetivo-plano-nativa.ts';
import { decidirServicoAtivo } from '../_shared/edge/ambiente-isolate.ts';
import { respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';

/** Edge Function de domínio (D7). Composição importada, não copiada (D3). Ordem dos gates
 * literal em relação a `netlify/functions/aprovar-objetivo.ts`. */

export const nome = 'aprovar-objetivo';
export const caminhos = ['/api/plano/aprovar-objetivo'] as const;

let entrada: ReturnType<typeof criarEntradaAprovarObjetivoPlanoNativa> | undefined;
let dependencias: ReturnType<typeof configurarDependenciasNativas> | undefined;

export const atender = criarFuncaoEdge({
  nome,
  caminhos,
  async atender(request, { fonte }) {
    // Administrador sempre, ou colaborador ativo na lista de aprovadores — checagem real no banco.
    try {
      dependencias ??= configurarDependenciasNativas(fonte);
      entrada ??= criarEntradaAprovarObjetivoPlanoNativa(dependencias);
    } catch {
      return respostaDeErroEdge('configuracao_indisponivel');
    }
    // Interruptor administrado pela tela (`ffcm.plano.aprovacao_objetivo_ativa`), com a variável de ambiente como padrão quando
    // o banco não responde ou não tem a chave. Não é autorização.
    if (
      !(await decidirServicoAtivo(
        dependencias.pool,
        'ffcm.plano.aprovacao_objetivo_ativa',
        fonte,
        'FFCM_APROVAR_OBJETIVO_PLANO_ATIVO',
      ))
    )
      return respostaDeErroEdge('servico_indisponivel');
    return entrada.atender(request);
  },
});

Deno.serve(atender);
