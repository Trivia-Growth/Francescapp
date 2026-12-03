import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';
import { atender as atenderDominio } from './rota.ts';

export const nome = 'barreira-equipe';
export const caminhos = [
  '/api/equipe/barreira',
  '/api/equipe/barreira/reservar',
  '/api/equipe/barreira/encerrar',
  '/api/equipe/barreira/reconhecer',
] as const;

export const atender = criarFuncaoEdge({ nome, caminhos, atender: atenderDominio });

Deno.serve(atender);
