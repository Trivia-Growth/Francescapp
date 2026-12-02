import { contratosBarreiraEquipeHttp } from '../../../packages/contracts/src/barreira-equipe-servidor.ts';
import { comporBarreiraEquipeNativa } from '../../../netlify/functions/_shared/compor-equipe-barreira-nativa.ts';
import { decidirServicoAtivo } from '../_shared/edge/ambiente-isolate.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';

export const nome = 'barreira-equipe';
export const caminhos = [
  '/api/equipe/barreira',
  '/api/equipe/barreira/reservar',
  '/api/equipe/barreira/encerrar',
  '/api/equipe/barreira/reconhecer',
] as const;

let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;

export const atender = criarFuncaoEdge({
  nome,
  caminhos,
  async atender(request, { caminho, fonte }) {
    const rota = Object.entries(contratosBarreiraEquipeHttp).find(
      ([, contrato]) => contrato.metodo === request.method && contrato.caminho === caminho,
    )?.[0] as keyof typeof contratosBarreiraEquipeHttp | undefined;
    if (!rota) return respostaDeErroEdge('nao_encontrado');
    try {
      dependencias ??= configurarDependenciasEdge(fonte);
    } catch {
      return respostaDeErroEdge('configuracao_indisponivel');
    }
    // Interruptor administrado pela tela (`ffcm.equipe.barreira_ativa`), com a variável de
    // ambiente como padrão quando o banco não responde. Não é autorização.
    if (
      !(await decidirServicoAtivo(
        dependencias.pool,
        'ffcm.equipe.barreira_ativa',
        fonte,
        'FFCM_BARREIRA_EQUIPE_ATIVADA',
      ))
    )
      return respostaDeErroEdge('servico_indisponivel');
    return comporBarreiraEquipeNativa(request, rota, dependencias);
  },
});

// A pilha de paridade pode usar uma porta própria no loopback.
const portaLocal = Deno.args[0] === '--porta-local' ? Deno.args[1] : undefined;
if (portaLocal === undefined) Deno.serve(atender);
else Deno.serve({ hostname: '127.0.0.1', port: Number(portaLocal) }, atender);
