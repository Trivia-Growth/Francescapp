import { configurarDependenciasNativas } from '../../../netlify/functions/_shared/configurar-dependencias-nativas.ts';
import { criarEntradaPlanoCriseNativa } from '../../../netlify/functions/_shared/entrada-plano-crise-nativa.ts';
import { decidirServicoAtivo, interruptorDeAmbiente } from '../_shared/edge/ambiente-isolate.ts';
import { cabecalhosErroEdge, respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';

/** Edge Function de domínio (D7). Composição importada, não copiada (D3). Ordem dos gates
 * literal em relação a `netlify/functions/plano-crise.ts`, inclusive a disponibilidade pública. */

export const nome = 'plano-crise';
export const caminhos = [
  '/api/pacientes/:paciente_id/plano-crise',
  '/api/pacientes/:paciente_id/plano-crise/aprovacao',
  '/api/plano-crise/disponibilidade',
] as const;

let entrada: ReturnType<typeof criarEntradaPlanoCriseNativa> | undefined;
let dependencias: ReturnType<typeof configurarDependenciasNativas> | undefined;

export const atender = criarFuncaoEdge({
  nome,
  caminhos,
  async atender(request, { fonte }) {
    const url = new URL(request.url);
    const disponibilidade = url.pathname === '/api/plano-crise/disponibilidade';
    if (disponibilidade && (request.method !== 'GET' || url.search || url.hash))
      return respostaDeErroEdge('servico_indisponivel');
    try {
      dependencias ??= configurarDependenciasNativas(fonte);
      entrada ??= criarEntradaPlanoCriseNativa(dependencias);
    } catch {
      // Sem acesso ao banco não há configuração a ler: o ambiente é o padrão de última instância.
      if (disponibilidade)
        return respostaDisponibilidade(interruptorDeAmbiente(fonte, 'FFCM_PLANO_CRISE_ATIVO'));
      return respostaDeErroEdge('configuracao_indisponivel');
    }
    // Interruptor administrado pela tela (`ffcm.plano_crise.ativo`), com a variável de ambiente como padrão. Não é
    // autorização: a rota segue validando sessão, concessão e atestado no banco.
    const disponivel = await decidirServicoAtivo(
      dependencias.pool,
      'ffcm.plano_crise.ativo',
      fonte,
      'FFCM_PLANO_CRISE_ATIVO',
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
