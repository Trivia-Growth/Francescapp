import { expect, it, vi } from 'vitest';
import { limiteDataAcontecimentoDiario } from '../../../packages/contracts/src/diario.ts';
import { operarDiarioNativo, prepararGravacaoDiarioNativa } from './diario-nativo.ts';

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

// Revisão: turno, conversão e contato gravam no Diário sem passar por `operarDiarioNativo`.
it('a preparação comum a todos os caminhos recusa data futura antes de cifrar', async () => {
  const cifrar = vi.fn(async () => ({
    formato: 1,
    key_id: 'teste',
    nonce: 'bm9uY2U',
    ciphertext: 'Y2lmcmE',
    tag: 'dGFn',
  }));
  const calcularDigestIdempotencia = vi.fn(async () => 'a'.repeat(43));
  const { operacao: _o, paciente_id: _p, ...salvar } = evolucao(deslocar(1));
  await expect(
    prepararGravacaoDiarioNativa(
      {
        requestId: id,
        pacienteId: id,
        diarioId: id,
        registroId: id,
        chaveIdempotencia: 'chave-ficticia-123456789',
        identidade: { usuario_id: id, session_id: id },
        salvar: salvar as never,
      },
      {
        cifra: { cifrar },
        idempotencia: { calcularDigestIdempotencia },
        atestador: { canonicalizar: JSON.stringify, atestarEntrada: vi.fn() },
        metadados: vi.fn(),
      } as never,
    ),
  ).rejects.toThrow();
  expect(calcularDigestIdempotencia).not.toHaveBeenCalled();
  expect(cifrar).not.toHaveBeenCalled();
});
