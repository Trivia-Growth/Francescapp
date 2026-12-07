import { expect, it, vi } from 'vitest';
import { limiteDataAcontecimentoDiario } from '../../../packages/contracts/src/diario.ts';
import { operarDiarioNativo } from './diario-nativo.ts';

/** Item 35, defeito A1: o servidor gravava evolução e relato com data futura. A recusa vem
 * antes da autorização, como as demais validações de entrada. Dados fictícios. */
const id = '11111111-1111-4111-8111-111111111111';
const pedido = () =>
  new Request('https://example.test', {
    method: 'POST',
    headers: { 'x-sessao': id, 'x-chave-idempotencia': 'chave-ficticia-123456789' },
  });
const portas = () => {
  const autorizar = vi.fn(async () => ({ estado: 'sem_permissao' as const }));
  return {
    autorizar,
    portas: { autorizar, revalidar: autorizar } as unknown as Parameters<
      typeof operarDiarioNativo
    >[2],
  };
};
const deslocar = (dias: number) => {
  const [a, m, d] = limiteDataAcontecimentoDiario().split('-').map(Number);
  return new Date(Date.UTC(a as number, (m as number) - 1, (d as number) + dias))
    .toISOString()
    .slice(0, 10);
};
const evolucao = (data: string) => ({
  operacao: 'gravar' as const,
  paciente_id: id,
  versao_esperada: 0,
  tipo: 'evolucao_profissional',
  estado: 'publicado',
  audiencia: 'equipe',
  atencao: false,
  retorno_solicitado: false,
  origem_conteudo: 'texto',
  conteudo: { data, area: 'Psicologia', atividade: 'Sessão fictícia.' },
});
const relato = (dataAcontecimento: string) => ({
  operacao: 'gravar' as const,
  paciente_id: id,
  versao_esperada: 0,
  tipo: 'relato_familiar',
  estado: 'publicado',
  audiencia: 'equipe',
  atencao: false,
  retorno_solicitado: true,
  origem_conteudo: 'texto',
  conteudo: { dataAcontecimento, descricao: 'Relato fictício.' },
});

it.each([
  ['evolução', evolucao],
  ['relato da família', relato],
])('%s com data futura é recusado antes da autorização', async (_nome, montar) => {
  const { autorizar, portas: p } = portas();
  const resultado = await operarDiarioNativo(pedido(), montar(deslocar(1)), p);
  expect(resultado).toMatchObject({ ok: false, erro: { codigo: 'entrada_invalida' } });
  expect(autorizar).not.toHaveBeenCalled();
});

it.each([
  ['evolução', evolucao],
  ['relato da família', relato],
])('%s com a data limite segue para a autorização', async (_nome, montar) => {
  const { autorizar, portas: p } = portas();
  const resultado = await operarDiarioNativo(pedido(), montar(deslocar(0)), p);
  expect(resultado).toMatchObject({ ok: false, erro: { codigo: 'sem_permissao' } });
  expect(autorizar).toHaveBeenCalledTimes(1);
});

it('o limite é hoje em São Paulo com 3 h de tolerância', () => {
  // 07/12 22:00 em São Paulo (08/12 01:00 UTC): 08/12 ainda tolera; 09/12 não.
  expect(limiteDataAcontecimentoDiario(new Date('2026-12-08T01:00:00Z'))).toBe('2026-12-08');
  // 07/12 20:59 em São Paulo: amanhã ainda é futuro.
  expect(limiteDataAcontecimentoDiario(new Date('2026-12-07T23:59:00Z'))).toBe('2026-12-07');
});
