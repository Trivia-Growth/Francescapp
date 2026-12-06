import type { Pool } from 'pg';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { carregarCofreNativo, entradasCofreNativo, esquecerCofreNativo } from './cofre-nativo.ts';

const referencias = {
  keyIdAtiva: 'v1',
  referenciasCifra: { v1: 'ffcmapp.cifra.ativa' },
  referenciaHmac: 'ffcmapp.cifra.hmac',
};

function criarPool() {
  const query = vi.fn(async (sql: string, args?: string[]) => {
    if (sql.includes('ler_chave_cifra_vault'))
      return {
        rows: [
          {
            chave: btoa(
              String.fromCharCode(...new Uint8Array(32).fill(args?.[0]?.endsWith('hmac') ? 2 : 1)),
            ),
          },
        ],
      };
    if (sql.includes('ler_chave_atestado_vault'))
      return { rows: [{ chave: new Uint8Array(32).fill(3) }] };
    return { rows: [] };
  });
  const release = vi.fn();
  const pool = Object.freeze({
    options: { connectionTimeoutMillis: 1000, query_timeout: 1000 },
    connect: async () => Object.freeze({ query, release }),
  }) as unknown as Pool;
  return { pool, query, release };
}

describe('cofre nativo', () => {
  beforeEach(() => esquecerCofreNativo());
  afterEach(() => vi.useRealTimers());

  it('compõe cifra e atestador com consultas parametrizadas e papéis restritos', async () => {
    const { pool, query, release } = criarPool();
    const { cifra, atestador } = await carregarCofreNativo(pool, referencias, 'v1');
    expect(typeof cifra.cifrar).toBe('function');
    expect(typeof atestador.atestarEntrada).toBe('function');
    expect(query).toHaveBeenCalledWith('SET LOCAL ROLE ffcmapp_atestado_vault_executor');
    expect(query).toHaveBeenCalledWith(
      'select identidade.ler_chave_atestado_vault($1::text) as chave',
      ['ffcmapp.atestado.v1'],
    );
    expect(release).toHaveBeenCalledWith(false);
  });

  it('carrega versões dedicadas e falha fechada para chave repetida ou ausente', async () => {
    const { pool, query } = criarPool();
    query.mockImplementation(async (sql, args) => {
      if (sql.includes('ler_chave_cifra_vault')) {
        const byte = args?.[0]?.endsWith('hmac')
          ? 2
          : args?.[0]?.endsWith('idem-v1')
            ? 4
            : args?.[0]?.endsWith('idem-v2')
              ? 5
              : 1;
        return { rows: [{ chave: btoa(String.fromCharCode(...new Uint8Array(32).fill(byte))) }] };
      }
      if (sql.includes('ler_chave_atestado_vault'))
        return { rows: [{ chave: new Uint8Array(32).fill(3) }] };
      return { rows: [] };
    });
    const versoes = { v1: 'ffcmapp.cifra.idem-v1', v2: 'ffcmapp.cifra.idem-v2' };
    const cofre = await carregarCofreNativo(pool, referencias, 'v1', undefined, versoes);
    expect(cofre.chavesIdempotencia.v1).toEqual(new Uint8Array(32).fill(4));
    expect(cofre.chavesIdempotencia.v2).toEqual(new Uint8Array(32).fill(5));
    await expect(
      carregarCofreNativo(pool, referencias, 'v1', undefined, { v1: 'ffcmapp.cifra.hmac' }),
    ).rejects.toThrow('Chave criptográfica indisponível.');
    esquecerCofreNativo(); // isolate novo: a janela não esconde o cofre fora do ar
    query.mockImplementation(async (sql) => {
      if (sql.includes('ler_chave_cifra_vault')) throw new Error();
      return { rows: [] };
    });
    await expect(carregarCofreNativo(pool, referencias, 'v1', undefined, versoes)).rejects.toThrow(
      'Chave criptográfica indisponível.',
    );
  });

  it('recusa configuração ausente ou identificador inválido antes de consultar', async () => {
    const { pool, query } = criarPool();
    await expect(carregarCofreNativo(pool, referencias, '../v1')).rejects.toThrow(
      'Chave criptográfica indisponível.',
    );
    await expect(
      carregarCofreNativo(undefined as unknown as Pool, referencias, 'v1'),
    ).rejects.toThrow('Chave criptográfica indisponível.');
    expect(query).not.toHaveBeenCalled();
  });

  it('descarta conexão e oculta falha ao obter chave de atestado', async () => {
    const { pool, query, release } = criarPool();
    query.mockImplementation(async (sql) => {
      if (sql.includes('ler_chave_atestado_vault')) throw new Error('segredo interno');
      if (sql.includes('ler_chave_cifra_vault'))
        return { rows: [{ chave: btoa(String.fromCharCode(...new Uint8Array(32).fill(1))) }] };
      return { rows: [] };
    });
    await expect(carregarCofreNativo(pool, referencias, 'v1')).rejects.toThrow(
      'Chave criptográfica indisponível.',
    );
    expect(release).toHaveBeenLastCalledWith(true);
  });

  it('protege cursor para usuário e sessão e preserva chave entre cargas', async () => {
    const { pool } = criarPool();
    const identidade = {
      usuarioId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      sessaoId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    };
    const valor = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const primeiro = await carregarCofreNativo(pool, referencias, 'v1');
    const segundo = await carregarCofreNativo(pool, referencias, 'v1');
    const token = await primeiro.cursor.emitir(valor, identidade);
    expect(token).not.toContain(valor);
    await expect(segundo.cursor.abrir(token, identidade)).resolves.toBe(valor);
    await expect(
      segundo.cursor.abrir(token, { ...identidade, usuarioId: valor }),
    ).rejects.toThrow();
    await expect(segundo.cursor.abrir(token, { ...identidade, sessaoId: valor })).rejects.toThrow();
  });

  it('recusa material HMAC inválido sem expor detalhes', async () => {
    const { pool, query } = criarPool();
    query.mockImplementation(async (sql, args) => {
      if (sql.includes('ler_chave_cifra_vault'))
        return {
          rows: [{ chave: args?.[0]?.endsWith('hmac') ? 'inválida' : btoa('a'.repeat(32)) }],
        };
      return { rows: [] };
    });
    await expect(carregarCofreNativo(pool, referencias, 'v1')).rejects.toThrow(
      'Chave criptográfica indisponível.',
    );
  });

  it('rejeita cursor anterior após rotação da chave HMAC do cofre', async () => {
    const { pool, query } = criarPool();
    const identidade = {
      usuarioId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      sessaoId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    };
    vi.useFakeTimers({ toFake: ['Date', 'performance'] });
    const primeiro = await carregarCofreNativo(pool, referencias, 'v1');
    const token = await primeiro.cursor.emitir('cccccccc-cccc-4ccc-8ccc-cccccccccccc', identidade);
    query.mockImplementation(async (sql, args) => {
      if (sql.includes('ler_chave_cifra_vault'))
        return {
          rows: [
            {
              chave: btoa(
                String.fromCharCode(
                  ...new Uint8Array(32).fill(args?.[0]?.endsWith('hmac') ? 4 : 1),
                ),
              ),
            },
          ],
        };
      if (sql.includes('ler_chave_atestado_vault'))
        return { rows: [{ chave: new Uint8Array(32).fill(3) }] };
      return { rows: [] };
    });
    // A troca no lugar vale quando a janela de 60 s do isolate vence.
    vi.advanceTimersByTime(60_001);
    const rotacionado = await carregarCofreNativo(pool, referencias, 'v1');
    await expect(rotacionado.cursor.abrir(token, identidade)).rejects.toThrow();
  });

  it('lê as chaves em 6 idas e voltas, numa transação, sem referência no texto do SQL', async () => {
    // Diagnóstico de 01/12/2026: eram 15 idas e voltas por request (3 transações × 5 comandos).
    const { pool, query, release } = criarPool();
    await carregarCofreNativo(pool, referencias, 'v1');
    const chamadas = query.mock.calls.map(([sql, args]) => ({ sql, args }));
    expect(chamadas).toEqual([
      {
        sql: "BEGIN; SET LOCAL statement_timeout = '10s'; SET LOCAL ROLE ffcmapp_vault_executor",
        args: undefined,
      },
      {
        sql: 'select identidade.ler_chave_cifra_vault($1::text) as chave',
        args: ['ffcmapp.cifra.ativa'],
      },
      {
        sql: 'select identidade.ler_chave_cifra_vault($1::text) as chave',
        args: ['ffcmapp.cifra.hmac'],
      },
      { sql: 'SET LOCAL ROLE ffcmapp_atestado_vault_executor', args: undefined },
      {
        sql: 'select identidade.ler_chave_atestado_vault($1::text) as chave',
        args: ['ffcmapp.atestado.v1'],
      },
      { sql: 'COMMIT', args: undefined },
    ]);
    expect(release).toHaveBeenCalledWith(false);
  });

  it('recusa referência fora da lista antes de conectar', async () => {
    const { pool, query } = criarPool();
    for (const referencia of ["ffcmapp.cifra.x'); select 1; --", 'ffcmapp.cifra.X']) {
      await expect(
        carregarCofreNativo(pool, { ...referencias, referenciasCifra: { v1: referencia } }, 'v1'),
      ).rejects.toThrow('Chave criptográfica indisponível.');
      await expect(
        carregarCofreNativo(pool, referencias, 'v1', undefined, { v2: referencia }),
      ).rejects.toThrow('Chave criptográfica indisponível.');
    }
    expect(query).not.toHaveBeenCalled();
  });

  it.each([undefined, 0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    'recusa pool sem prazo de conexão ou de consulta válido antes de conectar: %s',
    async (prazo) => {
      for (const options of [
        { connectionTimeoutMillis: prazo, query_timeout: 1000 },
        { connectionTimeoutMillis: 1000, query_timeout: prazo },
      ]) {
        const connect = vi.fn();
        await expect(
          carregarCofreNativo({ options, connect } as unknown as Pool, referencias, 'v1'),
        ).rejects.toThrow('Chave criptográfica indisponível.');
        expect(connect).not.toHaveBeenCalled();
      }
    },
  );

  describe('janela de 60 s por isolate (diagnóstico de 05/12/2026)', () => {
    // Versão simples (coordenação, 06/12/2026): fresco usa, vencido relê, erro nunca grava.
    const transacoes = (query: ReturnType<typeof criarPool>['query']) =>
      query.mock.calls.filter(([sql]) => sql.startsWith('BEGIN'));
    const identidade = {
      usuarioId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      sessaoId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    };
    const aad = {
      tabela: 'cadastro.portal_familia_publicacao',
      registro_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      campo: 'conteudo',
      formato: 1,
    } as const;

    it('fresco usa a entrada; vencido (60 s desde o início da leitura) relê', async () => {
      const { pool, query } = criarPool();
      vi.useFakeTimers({ toFake: ['Date', 'performance'] });
      await carregarCofreNativo(pool, referencias, 'v1');
      vi.advanceTimersByTime(59_999);
      await carregarCofreNativo(pool, referencias, 'v1');
      expect(transacoes(query)).toHaveLength(1);
      vi.advanceTimersByTime(2);
      await carregarCofreNativo(pool, referencias, 'v1');
      expect(transacoes(query)).toHaveLength(2);
    });

    it('erro de leitura não grava nem serve a entrada vencida: a seguinte tenta o Vault de novo', async () => {
      const { pool, query } = criarPool();
      const normal = query.getMockImplementation();
      vi.useFakeTimers({ toFake: ['Date', 'performance'] });
      await carregarCofreNativo(pool, referencias, 'v1');
      vi.advanceTimersByTime(60_001);
      query.mockImplementation(async () => {
        throw new Error('fora do ar');
      });
      await expect(carregarCofreNativo(pool, referencias, 'v1')).rejects.toThrow(
        'Chave criptográfica indisponível.',
      );
      expect(entradasCofreNativo()).toBe(0);
      query.mockImplementation(normal as never);
      await expect(carregarCofreNativo(pool, referencias, 'v1')).resolves.toBeDefined();
      expect(transacoes(query)).toHaveLength(3);
    });

    it('carga cujo material chega vencido falha fechada e não fica guardada', async () => {
      const { pool, query } = criarPool();
      const normal = query.getMockImplementation();
      vi.useFakeTimers({ toFake: ['Date', 'performance'] });
      let leituras = 0;
      query.mockImplementation(async (sql, args) => {
        if (sql.includes('ler_chave_cifra_vault') && ++leituras === 2)
          vi.advanceTimersByTime(60_001);
        return normal?.(sql, args) as never;
      });
      await expect(carregarCofreNativo(pool, referencias, 'v1')).rejects.toThrow(
        'Chave criptográfica indisponível.',
      );
      expect(entradasCofreNativo()).toBe(0);
    });

    it('relógio civil voltando não faz a entrada vencida parecer recente', async () => {
      const { pool, query } = criarPool();
      vi.useFakeTimers({ toFake: ['Date', 'performance'] });
      await carregarCofreNativo(pool, referencias, 'v1');
      vi.advanceTimersByTime(60_001);
      vi.setSystemTime(Date.now() - 120_000);
      await carregarCofreNativo(pool, referencias, 'v1');
      expect(transacoes(query)).toHaveLength(2);
    });

    it('o pedido termina com o material que recebeu; o próximo relê', async () => {
      const { pool, query } = criarPool();
      vi.useFakeTimers({ toFake: ['Date', 'performance'] });
      const doPedido = await carregarCofreNativo(pool, referencias, 'v1');
      vi.advanceTimersByTime(60_001);
      await expect(doPedido.cifra.calcularHmac('comando')).resolves.toBeTypeOf('string');
      expect(transacoes(query)).toHaveLength(1);
      await carregarCofreNativo(pool, referencias, 'v1');
      expect(transacoes(query)).toHaveLength(2);
    });

    it('falha ao decifrar ou abrir cursor descarta a entrada', async () => {
      const { pool, query } = criarPool();
      const cofre = await carregarCofreNativo(pool, referencias, 'v1');
      const campo = await cofre.cifra.cifrar('conteúdo fictício', aad);
      await expect(cofre.cifra.decifrar(campo, aad)).resolves.toBe('conteúdo fictício');
      expect(entradasCofreNativo()).toBe(1);
      await expect(
        cofre.cifra.decifrar(campo, {
          ...aad,
          registro_id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        }),
      ).rejects.toThrow();
      expect(entradasCofreNativo()).toBe(0);
      const outro = await carregarCofreNativo(pool, referencias, 'v1');
      await expect(outro.cursor.abrir('adulterado', identidade)).rejects.toThrow();
      expect(entradasCofreNativo()).toBe(0);
      expect(transacoes(query)).toHaveLength(2);
    });

    it('destinos diferentes com as mesmas referências nunca compartilham; o teto é 8', async () => {
      const a = criarPool();
      const b = criarPool();
      const destino = (host: string, query: typeof a.query) =>
        ({
          options: {
            connectionTimeoutMillis: 1000,
            query_timeout: 1000,
            host,
            port: 6543,
            database: 'postgres',
            user: 'cofre',
          },
          connect: async () => Object.freeze({ query, release: vi.fn() }),
        }) as unknown as Pool;
      await carregarCofreNativo(destino('a.example', a.query), referencias, 'v1');
      await carregarCofreNativo(destino('b.example', b.query), referencias, 'v1');
      await carregarCofreNativo(destino('a.example', a.query), referencias, 'v1');
      expect(transacoes(a.query)).toHaveLength(1);
      expect(transacoes(b.query)).toHaveLength(1);
      for (let i = 0; i < 10; i += 1) await carregarCofreNativo(a.pool, referencias, `v${i}`);
      expect(entradasCofreNativo()).toBe(8);
    });

    it('entrega cópias das chaves de idempotência: zerar uma não corrompe a próxima carga', async () => {
      const { pool, query } = criarPool();
      const normal = query.getMockImplementation();
      query.mockImplementation(async (sql, args) =>
        sql.includes('ler_chave_cifra_vault') && args?.[0]?.endsWith('idem-v1')
          ? { rows: [{ chave: btoa(String.fromCharCode(...new Uint8Array(32).fill(4))) }] }
          : (normal?.(sql, args) as never),
      );
      const versoes = { v1: 'ffcmapp.cifra.idem-v1' };
      const primeiro = await carregarCofreNativo(pool, referencias, 'v1', undefined, versoes);
      primeiro.chavesIdempotencia.v1?.fill(0);
      const segundo = await carregarCofreNativo(pool, referencias, 'v1', undefined, versoes);
      expect(segundo.chavesIdempotencia.v1).toEqual(new Uint8Array(32).fill(4));
      expect(transacoes(query)).toHaveLength(1);
    });
  });
});
