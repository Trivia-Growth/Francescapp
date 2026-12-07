import { servicoAtivo } from '../../../netlify/functions/_shared/configuracao-servidor.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { criarEntradaTarefaCuidadoNativa } from '../../../netlify/functions/_shared/entrada-tarefa-cuidado-nativa.ts';
import { consultarDisponibilidadeTarefaCuidado } from '../../../netlify/functions/_shared/tarefa-cuidado-disponibilidade.ts';
import { decidirServicoAtivo } from '../_shared/edge/ambiente-isolate.ts';
import { respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import type { ContextoDeAtendimentoEdge } from '../_shared/edge/funcao-edge.ts';
import { criarRotaTarefaAtribuicao, ehRotaTarefaAtribuicao } from '../api/tarefa-atribuicao.ts';

/** Atendimento de `tarefas-cuidado` sem a borda e sem `Deno.serve`, para que a função de domínio e a
 * agregadora `api` (design E11) usem o mesmo código. */

let entrada: ReturnType<typeof criarEntradaTarefaCuidadoNativa> | undefined;
let atribuicao: ((request: Request) => Promise<Response>) | undefined;
let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;

export async function atender(
  request: Request,
  { fonte }: ContextoDeAtendimentoEdge,
): Promise<Response> {
  try {
    dependencias ??= configurarDependenciasEdge(fonte);
    entrada ??= criarEntradaTarefaCuidadoNativa(dependencias);
  } catch {
    return respostaDeErroEdge('configuracao_indisponivel');
  }
  const configuradas = dependencias;
  // Tarefas por conta (06/12/2026): as atribuições do caso, com RPC e interruptor próprios.
  if (ehRotaTarefaAtribuicao(request.url)) {
    atribuicao ??= criarRotaTarefaAtribuicao(fonte);
    return atribuicao(request);
  }
  if (new URL(request.url).pathname.endsWith('/tarefas/disponibilidade'))
    // Disponibilidade só pelo banco, padrão desligado: idêntico à rota Netlify.
    return consultarDisponibilidadeTarefaCuidado(request, configuradas, async () => {
      const flags = await Promise.all([
        servicoAtivo(configuradas.pool, 'ffcm.tarefas.ativas', false),
        servicoAtivo(configuradas.pool, 'ffcm.tarefas.escrita_ativa', false),
        servicoAtivo(configuradas.pool, 'ffcm.tarefas.barreira_ativa', false),
      ]);
      return flags.every((ativa) => ativa);
    });
  // Três interruptores, cada um com a variável de ambiente como padrão. Nenhum é autorização.
  if (
    !(await decidirServicoAtivo(
      dependencias.pool,
      'ffcm.tarefas.ativas',
      fonte,
      'FFCM_TAREFAS_ATIVADAS',
    ))
  )
    return respostaDeErroEdge('servico_indisponivel');
  if (request.method === 'POST') {
    const [escrita, barreira] = await Promise.all([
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
    if (!escrita || !barreira) return respostaDeErroEdge('servico_indisponivel');
  }
  return request.method === 'POST' ? entrada.atenderCriacao(request) : entrada.atender(request);
}
