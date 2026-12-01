import { configurarDependenciasNativas } from '../../../netlify/functions/_shared/configurar-dependencias-nativas.ts';
import { criarEntradaCampoExtraPlanoNativa } from '../../../netlify/functions/_shared/entrada-campo-extra-plano-nativa.ts';
import { decidirServicoAtivo } from '../_shared/edge/ambiente-isolate.ts';
import { respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';

/** Edge Function de domínio (D7). Composição importada, não copiada (D3). Ordem dos gates
 * literal em relação a `netlify/functions/campo-extra-plano.ts`. */

export const nome = 'campo-extra-plano';
export const caminhos = ['/api/admin/campo-extra-plano'] as const;

let entrada: ReturnType<typeof criarEntradaCampoExtraPlanoNativa> | undefined;
let dependencias: ReturnType<typeof configurarDependenciasNativas> | undefined;

export const atender = criarFuncaoEdge({
  nome,
  caminhos,
  async atender(request, { fonte }) {
    // Administrador-only; autorização real fica no banco.
    try {
      dependencias ??= configurarDependenciasNativas(fonte);
      entrada ??= criarEntradaCampoExtraPlanoNativa(dependencias);
    } catch {
      return respostaDeErroEdge('configuracao_indisponivel');
    }
    // Interruptor administrado pela tela (`ffcm.campo_extra_plano.ativo`), com a variável de ambiente como padrão quando
    // o banco não responde ou não tem a chave. Não é autorização.
    if (
      !(await decidirServicoAtivo(
        dependencias.pool,
        'ffcm.campo_extra_plano.ativo',
        fonte,
        'FFCM_CAMPO_EXTRA_PLANO_ATIVO',
      ))
    )
      return respostaDeErroEdge('servico_indisponivel');
    return entrada.atender(request);
  },
});

Deno.serve(atender);
