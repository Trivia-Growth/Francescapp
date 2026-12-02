import { contratosBarreiraTarefaHttp } from '../../../packages/contracts/src/barreira-tarefa-cuidado-servidor.ts';
import { comporBarreiraTarefaNativa } from '../../../netlify/functions/_shared/compor-barreira-tarefa-nativa.ts';
import { decidirServicoAtivo } from '../_shared/edge/ambiente-isolate.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';

export const nome = 'barreira-tarefa';
export const caminhos = [
  '/api/tarefas/barreira',
  '/api/tarefas/barreira/reservar',
  '/api/tarefas/barreira/encerrar',
  '/api/tarefas/barreira/reconhecer',
] as const;

let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;

export const atender = criarFuncaoEdge({
  nome,
  caminhos,
  async atender(request, { caminho, fonte }) {
    const rota = Object.entries(contratosBarreiraTarefaHttp).find(
      ([, contrato]) => contrato.metodo === request.method && contrato.caminho === caminho,
    )?.[0] as keyof typeof contratosBarreiraTarefaHttp | undefined;
    if (!rota) return respostaDeErroEdge('nao_encontrado');
    try {
      dependencias ??= configurarDependenciasEdge(fonte);
    } catch {
      return respostaDeErroEdge('configuracao_indisponivel');
    }
    // Três interruptores administrados pela tela, com as variáveis de ambiente como padrão quando
    // o banco não responde. Não são autorização.
    const [tarefas, escrita, barreira] = await Promise.all([
      decidirServicoAtivo(dependencias.pool, 'ffcm.tarefas.ativas', fonte, 'FFCM_TAREFAS_ATIVADAS'),
      decidirServicoAtivo(
        dependencias.pool,
        'ffcm.tarefas.escrita_ativa',
        fonte,
        'FFCM_TAREFAS_ESCRITA_ATIVADA',
      ),
      decidirServicoAtivo(
        dependencias.pool,
        'ffcm.tarefas.barreira_ativa',
        fonte,
        'FFCM_BARREIRA_TAREFA_ATIVADA',
      ),
    ]);
    if (!tarefas || !escrita || !barreira) return respostaDeErroEdge('servico_indisponivel');
    return comporBarreiraTarefaNativa(request, rota, dependencias);
  },
});

// A pilha de paridade pode usar uma porta própria no loopback.
const portaLocal = Deno.args[0] === '--porta-local' ? Deno.args[1] : undefined;
if (portaLocal === undefined) Deno.serve(atender);
else Deno.serve({ hostname: '127.0.0.1', port: Number(portaLocal) }, atender);
