import assert from 'node:assert/strict';
import plano from '../../netlify/functions/plano.ts';
import orientacao from '../../netlify/functions/orientacao.ts';
import { paciente } from './plano-comum.ts';
import { sessao } from './tipos.ts';

/** O harness compara ambas as respostas. Aqui fixamos também a audiência esperada da lista. */
export default async function atender(request: Request): Promise<Response> {
  const caminho = new URL(request.url).pathname;
  const ehPlano = !caminho.endsWith('/orientacoes') && !caminho.startsWith('/api/orientacoes/');
  const resposta = await (ehPlano ? plano : orientacao)(request);
  const lista = ehPlano ? 'plano' : 'orientacoes';
  if (request.method !== 'GET' || caminho !== `/api/pacientes/${paciente}/${lista}` || !resposta.ok)
    return resposta;

  const corpo = await resposta.clone().json();
  const itens = ehPlano ? corpo.dados.itens : corpo.dados;
  assert.ok(Array.isArray(itens), 'O resultado precisa ser uma lista.');
  const visibilidades = itens.map((item) => item.visibilidade).sort();
  const familia = request.headers.get('x-sessao') === sessao(6);
  assert.deepEqual(visibilidades, familia ? ['publica'] : ['interna', 'publica']);
  return resposta;
}
