import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';
import { atender as atenderDominio } from './rota.ts';

export const nome = 'barreira-contato';
export const caminhos = [
  '/api/contatos/barreira',
  '/api/contatos/barreira/reservar',
  '/api/contatos/barreira/encerrar',
  '/api/contatos/barreira/reconhecer',
] as const;

export const atender = criarFuncaoEdge({ nome, caminhos, atender: atenderDominio });

Deno.serve(atender);
