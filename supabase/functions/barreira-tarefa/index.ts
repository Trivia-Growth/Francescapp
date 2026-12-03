import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';
import { atender as atenderDominio } from './rota.ts';

export const nome = 'barreira-tarefa';
export const caminhos = [
  '/api/tarefas/barreira',
  '/api/tarefas/barreira/reservar',
  '/api/tarefas/barreira/encerrar',
  '/api/tarefas/barreira/reconhecer',
] as const;

export const atender = criarFuncaoEdge({ nome, caminhos, atender: atenderDominio });

Deno.serve(atender);
