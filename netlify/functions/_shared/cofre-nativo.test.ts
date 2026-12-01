import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { carregarCofreNativo } from './cofre-nativo.ts';

const referencias = {
  keyIdAtiva: 'v1',
  referenciasCifra: { v1: 'ffcmapp.cifra.ativa' },
  referenciaHmac: 'ffcmapp.cifra.hmac',
};

type Simulacao = {
  cifra?: (referencia: string) => unknown;
  atestado?: () => unknown;
};

const chaveBase64 = (byte: number) => btoa(String.fromCharCode(...new Uint8Array(32).fill(byte)));

/** Simula o banco no protocolo simples: uma mensagem com BEGIN, papéis, as duas leituras e
 *  COMMIT, devolvendo um resultado por comando. Uma falha em qualquer leitura derruba a
 *  mensagem inteira, como no PostgreSQL. */
function criarPool() {
  let simulacao: Required<Simulacao> = {
    cifra: (referencia) => chaveBase64(referencia.endsWith('hmac') ? 2 : 1),
    atestado: () => new Uint8Array(32).fill(3),
  };
  const query = vi.fn(async (sql: string, _args?: unknown[]) => {
    const comandos = sql.split(';\n');
    return comandos.map((comando) => {
      if (comando.includes('ler_chave_cifra_vault')) {
        const referencias = [...comando.matchAll(/'([^']*)'/g)].map((m) => m[1] as string);
        return {
          rows: referencias.map((referencia) => ({
            referencia,
            chave: simulacao.cifra(referencia),
          })),
        };
      }
      if (comando.includes('ler_chave_atestado_vault'))
        return { rows: [{ chave: simulacao.atestado() }] };
      return { rows: [] };
    });
  });
  const release = vi.fn();
  const pool = {
    options: { connectionTimeoutMillis: 1000, query_timeout: 1000 },
    connect: async () => ({
      query,
      release,
      escapeLiteral: (valor: string) => `'${valor.replaceAll("'", "''")}'`,
    }),
  } as unknown as Pool;
  const simular = (nova: Simulacao) => {
    simulacao = { ...simulacao, ...nova };
  };
  return { pool, query, release, simular };
}

describe('cofre nativo', () => {
  it('compõe cifra e atestador numa ida só ao banco, sob papéis restritos', async () => {
    const { pool, query, release } = criarPool();
    const { cifra, atestador } = await carregarCofreNativo(pool, referencias, 'v1');
    expect(typeof cifra.cifrar).toBe('function');
    expect(typeof atestador.atestarEntrada).toBe('function');
    // Uma ida e volta: a mensagem única abre a transação, troca para cada papel restrito
    // antes da sua leitura e fecha com COMMIT.
    expect(query).toHaveBeenCalledTimes(1);
    const comandos = String(query.mock.calls[0]?.[0]).split(';\n');
    expect(comandos[0]).toBe('BEGIN');
    expect(comandos[2]).toBe('SET LOCAL ROLE ffcmapp_vault_executor');
    expect(comandos[3]).toContain("array['ffcmapp.cifra.ativa', 'ffcmapp.cifra.hmac']");
    expect(comandos[4]).toBe('SET LOCAL ROLE ffcmapp_atestado_vault_executor');
    expect(comandos[5]).toBe(
      "select identidade.ler_chave_atestado_vault('ffcmapp.atestado.v1'::text) as chave",
    );
    expect(comandos.at(-1)).toBe('COMMIT');
    expect(release).toHaveBeenCalledWith(false);
  });

  it('recusa referência fora da lista antes de montar o comando', async () => {
    const { pool, query } = criarPool();
    for (const referencia of [
      "ffcmapp.cifra.x'); select 1; --",
      'ffcmapp.cifra.X',
      'ffcmapp.atestado.v1',
    ]) {
      await expect(
        carregarCofreNativo(pool, { ...referencias, referenciasCifra: { v1: referencia } }, 'v1'),
      ).rejects.toThrow('Chave criptográfica indisponível.');
      await expect(
        carregarCofreNativo(pool, referencias, 'v1', undefined, { v2: referencia }),
      ).rejects.toThrow('Chave criptográfica indisponível.');
    }
    expect(query).not.toHaveBeenCalled();
  });

  it('carrega versões dedicadas e falha fechada para chave repetida ou ausente', async () => {
    const { pool, query, simular } = criarPool();
    simular({
      cifra: (referencia) =>
        chaveBase64(
          referencia.endsWith('hmac')
            ? 2
            : referencia.endsWith('idem-v1')
              ? 4
              : referencia.endsWith('idem-v2')
                ? 5
                : 1,
        ),
    });
    const versoes = { v1: 'ffcmapp.cifra.idem-v1', v2: 'ffcmapp.cifra.idem-v2' };
    const cofre = await carregarCofreNativo(pool, referencias, 'v1', undefined, versoes);
    expect(cofre.chavesIdempotencia.v1).toEqual(new Uint8Array(32).fill(4));
    expect(cofre.chavesIdempotencia.v2).toEqual(new Uint8Array(32).fill(5));
    await expect(
      carregarCofreNativo(pool, referencias, 'v1', undefined, { v1: 'ffcmapp.cifra.hmac' }),
    ).rejects.toThrow('Chave criptográfica indisponível.');
    query.mockRejectedValueOnce(new Error());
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
    const { pool, release, simular } = criarPool();
    simular({
      atestado: () => {
        throw new Error('segredo interno');
      },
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
    const { pool, simular } = criarPool();
    simular({
      cifra: (referencia) => (referencia.endsWith('hmac') ? 'inválida' : btoa('a'.repeat(32))),
    });
    await expect(carregarCofreNativo(pool, referencias, 'v1')).rejects.toThrow(
      'Chave criptográfica indisponível.',
    );
  });

  it('rejeita cursor anterior após rotação da chave HMAC do cofre', async () => {
    const { pool, simular } = criarPool();
    const identidade = {
      usuarioId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      sessaoId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    };
    const primeiro = await carregarCofreNativo(pool, referencias, 'v1');
    const token = await primeiro.cursor.emitir('cccccccc-cccc-4ccc-8ccc-cccccccccccc', identidade);
    simular({ cifra: (referencia) => chaveBase64(referencia.endsWith('hmac') ? 4 : 1) });
    const rotacionado = await carregarCofreNativo(pool, referencias, 'v1');
    await expect(rotacionado.cursor.abrir(token, identidade)).rejects.toThrow();
  });
});
