import { expect, it, vi } from 'vitest';
import { rotaDoPedido, umaAutenticacaoPorLeitura } from './pedido.ts';

// Escrita memorizada seria regressão de segurança: a revalidação pós-RPC das mutações some.
it.each(['POST', 'PUT', 'PATCH', 'DELETE'])(
  '%s autentica de novo a cada chamada',
  async (method) => {
    const autorizar = vi.fn(async () => ({ estado: 'autorizado' }));
    const uma = umaAutenticacaoPorLeitura(
      new Request('https://app.test/api/x', { method }),
      autorizar,
    );
    await uma();
    await uma();
    expect(autorizar).toHaveBeenCalledTimes(2);
  },
);

it.each(['GET', 'HEAD'])(
  '%s autentica uma vez e reaproveita a primeira resposta',
  async (method) => {
    let n = 0;
    const autorizar = vi.fn(async () => ({ chamada: ++n }));
    const uma = umaAutenticacaoPorLeitura(
      new Request('https://app.test/api/x', { method }),
      autorizar,
    );
    expect(await uma()).toEqual({ chamada: 1 });
    expect(await uma()).toEqual({ chamada: 1 });
    expect(autorizar).toHaveBeenCalledOnce();
  },
);

it('rota leva método e caminho, nunca a query string', () => {
  const id = '44000000-0000-4000-8000-000000000001';
  expect(rotaDoPedido(new Request(`https://app.test/api/pacientes/${id}/diario?busca=Maria`))).toBe(
    `GET /api/pacientes/${id}/diario`,
  );
  expect(rotaDoPedido(new Request('https://app.test/api/sessao', { method: 'POST' }))).toBe(
    'POST /api/sessao',
  );
});

it.each([
  'https://app.test/',
  'https://app.test/rest/v1/rpc/x',
  'https://app.test/api/a%20b',
  'https://app.test/api/x@y.z',
  'https://app.test/api//duplo',
  `https://app.test/api/${'a'.repeat(81)}`,
  `https://app.test/api${'/a'.repeat(13)}`,
])('caminho fora do padrão do banco vira /api/~: %s', (url) => {
  expect(rotaDoPedido(new Request(url))).toBe('GET /api/~');
});
