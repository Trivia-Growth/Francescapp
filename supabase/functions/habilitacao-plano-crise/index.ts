import { configurarDependenciasNativas } from '../../../netlify/functions/_shared/configurar-dependencias-nativas.ts';
import { criarEntradaHabilitacaoCriseNativa } from '../../../netlify/functions/_shared/entrada-habilitacao-crise-nativa.ts';
import { decidirServicoAtivo } from '../_shared/edge/ambiente-isolate.ts';
import { respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';

/** Edge Function de domínio (D7). Composição importada, não copiada (D3). Ordem dos gates
 * literal em relação a `netlify/functions/habilitacao-plano-crise.ts`. */

export const nome = 'habilitacao-plano-crise';
export const caminhos = ['/api/admin/habilitacao-plano-crise'] as const;

let entrada: ReturnType<typeof criarEntradaHabilitacaoCriseNativa> | undefined;
let dependencias: ReturnType<typeof configurarDependenciasNativas> | undefined;

export const atender = criarFuncaoEdge({
  nome,
  caminhos,
  async atender(request, { fonte }) {
    // Administrador-only; autorização real fica no banco. Desativado por padrão.
    try {
      dependencias ??= configurarDependenciasNativas(fonte);
      entrada ??= criarEntradaHabilitacaoCriseNativa(dependencias);
    } catch {
      return respostaDeErroEdge('configuracao_indisponivel');
    }
    // Interruptor administrado pela tela (`ffcm.plano_crise.ativo`), com a variável de ambiente como padrão quando
    // o banco não responde ou não tem a chave. Não é autorização.
    if (
      !(await decidirServicoAtivo(
        dependencias.pool,
        'ffcm.plano_crise.ativo',
        fonte,
        'FFCM_PLANO_CRISE_ATIVO',
      ))
    )
      return respostaDeErroEdge('servico_indisponivel');
    return entrada.atender(request);
  },
});

Deno.serve(atender);
