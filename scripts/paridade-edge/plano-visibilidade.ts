import assert from 'node:assert/strict';
import { z } from 'zod';
import plano from '../../netlify/functions/plano.ts';
import orientacao from '../../netlify/functions/orientacao.ts';
import { planoHttp } from '../../packages/contracts/src/plano-http.ts';
import { contratosRotas } from '../../packages/contracts/src/rotas.ts';
import { paciente } from './plano-comum.ts';
import { sessao } from './tipos.ts';

const respostaPlano = z.object({ dados: planoHttp.consultar.saida });
const respostaOrientacao = z.object({ dados: contratosRotas.consultarOrientacoes.saida });

/** O harness compara ambas as respostas. Aqui fixamos também a audiência esperada da lista. */
export default async function atender(request: Request): Promise<Response> {
  const caminho = new URL(request.url).pathname;
  const ehPlano = !caminho.endsWith('/orientacoes') && !caminho.startsWith('/api/orientacoes/');
  const resposta = await (ehPlano ? plano : orientacao)(request);
  const lista = ehPlano ? 'plano' : 'orientacoes';
  if (request.method !== 'GET' || caminho !== `/api/pacientes/${paciente}/${lista}` || !resposta.ok)
    return resposta;

  const corpo: unknown = await resposta.clone().json();
  const itens = ehPlano
    ? respostaPlano.parse(corpo).dados.itens
    : respostaOrientacao.parse(corpo).dados;
  const visibilidades = itens.map((item) => item.visibilidade).sort();
  const familia = [6, 8, 9].some((n) => request.headers.get('x-sessao') === sessao(n));
  assert.deepEqual(visibilidades, familia ? ['publica'] : ['interna', 'publica']);
  return resposta;
}
