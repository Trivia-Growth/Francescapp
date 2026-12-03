import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';
import { atender as atenderDominio } from './rota.ts';

export const nome = 'barreira-acesso';
export const caminhos = [
  '/api/acessos/barreira',
  '/api/acessos/barreira/reservar',
  '/api/acessos/barreira/encerrar',
  '/api/acessos/barreira/reconhecer',
] as const;

export const atender = criarFuncaoEdge({ nome, caminhos, atender: atenderDominio });

Deno.serve(atender);
