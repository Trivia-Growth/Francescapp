import {
  caminhoAnotacoes,
  novaAnotacaoSchema,
  paginaAnotacoesSchema,
  reciboAnotacaoSchema,
  type NovaAnotacao,
} from '../packages/contracts/src/anotacoes-ajustes.js';
import { sucessoRespostaSchema, uuidSchema } from '../packages/contracts/src/comum.js';
import { buscarProtegido } from './api.js';

async function solicitar(sessao: string, sinal: AbortSignal, nota?: NovaAnotacao, antes?: number) {
  const modo = sessionStorage.getItem('modo-acesso');
  const chave =
    modo === 'interno'
      ? 'fluxo-interno'
      : modo === 'tecnica'
        ? 'fluxo-tecnico'
        : modo === 'familiar'
          ? 'fluxo-familiar'
          : modo === 'google'
            ? 'fluxo-google'
            : null;
  const fluxo = chave && sessionStorage.getItem(chave);
  if (!fluxo || !/^[A-Za-z0-9_-]{22}$/.test(fluxo)) throw new Error('Sessão indisponível.');
  const headers = new Headers({
    Accept: 'application/json',
    'x-sessao': uuidSchema.parse(sessao),
    'x-fluxo': fluxo,
  });
  if (nota) {
    headers.set('Content-Type', 'application/json');
    headers.set('x-chave-idempotencia', nota.id);
  }
  const resposta = await buscarProtegido(caminhoAnotacoes + (antes ? `?antes=${antes}` : ''), {
    method: nota ? 'POST' : 'GET',
    headers,
    ...(nota ? { body: JSON.stringify(novaAnotacaoSchema.parse(nota)) } : {}),
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.any([sinal, AbortSignal.timeout(20_000)]),
  });
  if (
    resposta.status !== 200 ||
    !resposta.headers.get('content-type')?.includes('application/json')
  )
    throw new Error('Operação não confirmada.');
  const resultado: unknown = await resposta.json();
  sinal.throwIfAborted();
  return resultado;
}

export async function enviarAnotacao(sessao: string, sinal: AbortSignal, nota: NovaAnotacao) {
  const resposta = await solicitar(sessao, sinal, nota);
  const { dados } = sucessoRespostaSchema(reciboAnotacaoSchema).parse(resposta);
  if (dados.id !== nota.id) throw new Error('Operação não confirmada.');
}

export async function listarAnotacoes(sessao: string, sinal: AbortSignal, antes?: number) {
  const resposta = await solicitar(sessao, sinal, undefined, antes);
  return sucessoRespostaSchema(paginaAnotacoesSchema).parse(resposta).dados;
}
