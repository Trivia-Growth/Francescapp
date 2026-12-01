import { servicoAtivo } from '../../../netlify/functions/_shared/configuracao-servidor.ts';
import { configurarDependenciasNativas } from '../../../netlify/functions/_shared/configurar-dependencias-nativas.ts';
import { criarEntradaTarefaCuidadoNativa } from '../../../netlify/functions/_shared/entrada-tarefa-cuidado-nativa.ts';
import { consultarDisponibilidadeTarefaCuidado } from '../../../netlify/functions/_shared/tarefa-cuidado-disponibilidade.ts';
import { decidirServicoAtivo } from '../_shared/edge/ambiente-isolate.ts';
import { respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';

/** Edge Function de domínio (D7). Composição importada, não copiada (D3). Ordem dos gates
 * literal em relação a `netlify/functions/tarefas-cuidado.ts`. */

export const nome = 'tarefas-cuidado';
export const caminhos = [
  '/api/pacientes/:paciente_id/tarefas',
  '/api/pacientes/:paciente_id/tarefas/disponibilidade',
] as const;

let entrada: ReturnType<typeof criarEntradaTarefaCuidadoNativa> | undefined;
let dependencias: ReturnType<typeof configurarDependenciasNativas> | undefined;

export const atender = criarFuncaoEdge({
  nome,
  caminhos,
  async atender(request, { fonte }) {
    try {
      dependencias ??= configurarDependenciasNativas(fonte);
      entrada ??= criarEntradaTarefaCuidadoNativa(dependencias);
    } catch {
      return respostaDeErroEdge('configuracao_indisponivel');
    }
    const configuradas = dependencias;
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
  },
});

Deno.serve(atender);
