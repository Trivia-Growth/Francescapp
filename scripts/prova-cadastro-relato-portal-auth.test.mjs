import { spawnSync } from 'node:child_process';
import { createServerClient } from '@supabase/ssr';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { jws } from './paridade-edge/sessao-ficticia.ts';
import { conferirAdmissaoAuth } from './prova-cadastro-relato-portal-auth.mjs';

const parametros = {
  ator: 'cm_titular',
  fase: 'ligada',
  usuarioEsperado: '00000000-0000-4000-8000-000000000053',
};
const prefixo = '[TESTE] HTTP_AUTH_FIXTURE ator=cm_titular fase=ligada';
const falha = '[TESTE] A admissão Auth da fixture falhou.';

afterEach(() => vi.restoreAllMocks());

function sdkFicticio(resposta) {
  const cookies = new Map();
  const buscar = vi.fn(async () => resposta);
  const cliente = createServerClient('https://auth.example.test', '[TESTE] chave sem uso', {
    auth: { autoRefreshToken: false, detectSessionInUrl: false },
    cookies: {
      getAll: () => [],
      setAll: (gravados) => {
        for (const { name, value } of gravados) cookies.set(name, value);
      },
    },
    global: { fetch: buscar },
  });
  const token = jws({ exp: Math.floor(Date.now() / 1_000) + 600 }, '[TESTE] chave inerte');
  return {
    cookies,
    buscar,
    admitir: () => cliente.auth.setSession({ access_token: token, refresh_token: 'x' }),
  };
}

describe('admissão Auth da fixture HTTP 2A', () => {
  it.each([
    ['identidade esperada', parametros.usuarioEsperado, true],
    ['outra identidade', '00000000-0000-4000-8000-000000000054', false],
  ])('separa %s da escrita de cookie no SDK', async (_descricao, id, confere) => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const sdk = sdkFicticio(Response.json({ id, identities: [{ provider: 'google' }] }));
    const tentativa = conferirAdmissaoAuth({ ...parametros, ...sdk });
    if (confere) await expect(tentativa).resolves.toBeUndefined();
    else await expect(tentativa).rejects.toThrow(falha);
    expect(sdk.buscar).toHaveBeenCalledOnce();
    expect(sdk.buscar.mock.calls[0][0]).toBe('https://auth.example.test/auth/v1/user');
    expect(log.mock.calls).toEqual([
      [`${prefixo} status=0 codigo=ok identidade_confere=${confere} cookie_presente=true`],
    ]);
  });

  it('mantém somente status e código permitido da recusa retornada pelo SDK', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const sdk = sdkFicticio(
      Response.json(
        { code: 'user_not_found', message: '[TESTE] detalhe bruto de recusa' },
        { status: 403, headers: { 'X-Supabase-API-Version': '2024-01-01' } },
      ),
    );
    await expect(conferirAdmissaoAuth({ ...parametros, ...sdk })).rejects.toThrow(falha);
    expect(log.mock.calls).toEqual([
      [
        `${prefixo} status=403 codigo=user_not_found identidade_confere=false cookie_presente=false`,
      ],
    ]);
  });

  it.each([
    [
      'sem gravação de cookie',
      async () => ({ data: { user: { id: parametros.usuarioEsperado } }, error: null }),
      'status=0 codigo=ok identidade_confere=true',
    ],
    [
      'com status e código fora da lista',
      async () => ({ error: { status: '401', code: '[TESTE] detalhe bruto no código' } }),
      'status=0 codigo=outro identidade_confere=false',
    ],
    [
      'com exceção do SDK',
      async () => {
        throw new Error('[TESTE] detalhe bruto na exceção');
      },
      'status=0 codigo=excecao_sdk identidade_confere=false',
    ],
  ])('recusa %s com uma linha sanitizada', async (_descricao, admitir, resumo) => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await expect(
      conferirAdmissaoAuth({ ...parametros, cookies: new Map(), admitir }),
    ).rejects.toThrow(falha);
    expect(log.mock.calls).toEqual([[`${prefixo} ${resumo} cookie_presente=false`]]);
  });

  it('preserva a linha coletável no stdout quando a asserção encerra o processo com 1', () => {
    const modulo = new URL('./prova-cadastro-relato-portal-auth.mjs', import.meta.url).href;
    const filho = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '--eval',
        `import { conferirAdmissaoAuth } from ${JSON.stringify(modulo)};
        await conferirAdmissaoAuth({
          ...${JSON.stringify(parametros)},
          cookies: new Map(),
          admitir: async () => ({ error: { status: 500, code: 'unexpected_failure', message: '[TESTE] corpo bruto' } }),
        });`,
      ],
      { encoding: 'utf8' },
    );
    expect(filho.status).toBe(1);
    expect(filho.stdout).toBe(
      `${prefixo} status=500 codigo=unexpected_failure identidade_confere=false cookie_presente=false\n`,
    );
    expect(filho.stderr).toContain(falha);
    expect(filho.stderr).not.toContain('[TESTE] corpo bruto');
    expect(filho.stderr).not.toContain(parametros.usuarioEsperado);
  });
});
