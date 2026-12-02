import barreira from '../../netlify/functions/barreira-tarefa.ts';
import tarefas from '../../netlify/functions/tarefas-cuidado.ts';

/** A barreira prepara a reserva. A rota de tarefas é a que tem a escrita comparada. */
export default function atender(request: Request) {
  return new URL(request.url).pathname.startsWith('/api/tarefas/barreira')
    ? barreira(request)
    : tarefas(request);
}
