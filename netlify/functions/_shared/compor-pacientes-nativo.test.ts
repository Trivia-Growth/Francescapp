import type { Pool } from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { comporPacientesNativo, metadadosAtestadoNativo } from './compor-pacientes-nativo.ts';

const fonte = {
  FFCM_SUPABASE_URL: 'https://projeto-ficticio.supabase.co',
  FFCM_SUPABASE_ANON_KEY: 'chave-publica',
  FFCM_APP_ORIGIN: 'https://app.example.test',
};
const dependencias = {
  fonte,
  pool: undefined as unknown as Pool,
  referencias: {
    keyIdAtiva: 'v1',
    referenciasCifra: { v1: 'ffcmapp.cifra.ativa' },
    referenciaHmac: 'ffcmapp.cifra.hmac',
  },
  keyIdAtestado: 'v1',
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('composição nativa de pacientes', () => {
  it('nega acesso sem sessão antes de consultar cofre e sem publicar cookies', async () => {
    const resposta = await comporPacientesNativo(
      new Request('https://app.example.test/api/pacientes', { headers: { 'x-sessao': 'x' } }),
      'carteira',
      {
        fonte: {
          FFCM_SUPABASE_URL: 'https://projeto-ficticio.supabase.co',
          FFCM_SUPABASE_ANON_KEY: 'chave-publica',
          FFCM_APP_ORIGIN: 'https://app.example.test',
        },
        pool: undefined as unknown as Pool,
        referencias: {
          keyIdAtiva: 'v1',
          referenciasCifra: { v1: 'cifra' },
          referenciaHmac: 'hmac',
        },
        keyIdAtestado: 'v1',
      },
    );
    expect(resposta.status).toBe(401);
    expect(resposta.headers.getSetCookie()).toEqual([]);
    expect(await resposta.text()).not.toContain('Chave criptográfica');
  });

  it('limita validade do atestado a 30 segundos, conforme verificador SQL', () => {
    const dados = metadadosAtestadoNativo('v1', 'request', Date.UTC(2026, 0, 1));
    expect(Date.parse(dados.expira_em) - Date.parse(dados.emitido_em)).toBeLessThanOrEqual(30_000);
    expect(Date.parse(dados.expira_em)).toBeGreaterThan(Date.parse(dados.emitido_em));
  });

  it('encerra preparação quando Auth trava e não inicia operação protegida', async () => {
    vi.useFakeTimers();
    const usuario = { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated' };
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const token = `${Buffer.from('{"alg":"HS256"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: usuario.id, exp })).toString('base64url')}.ZmFrZQ`;
    const sessao = {
      access_token: token,
      refresh_token: 'ficticio',
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: exp,
      user: usuario,
    };
    const cookie = `sb-projeto-ficticio-auth-token=base64-${Buffer.from(JSON.stringify(sessao)).toString('base64url')}`;
    const rede = vi.fn((_input: RequestInfo | URL) => new Promise<Response>(() => {}));
    vi.stubGlobal('fetch', rede);
    const resposta = comporPacientesNativo(
      new Request(`${fonte.FFCM_APP_ORIGIN}/api/pacientes`, {
        headers: { cookie, 'x-sessao': '33333333-3333-4333-8333-333333333333' },
      }),
      'carteira',
      dependencias,
    );
    await vi.advanceTimersByTimeAsync(15_000);
    expect((await resposta).status).toBe(503);
    expect(rede).toHaveBeenCalledTimes(1);
    expect(String(rede.mock.calls[0]?.[0])).toContain('/auth/v1/user');
  });

  it('recusa pedido já cancelado antes de Auth e cofre', async () => {
    const rede = vi.fn();
    vi.stubGlobal('fetch', rede);
    const controle = new AbortController();
    controle.abort();
    const resposta = await comporPacientesNativo(
      new Request(`${fonte.FFCM_APP_ORIGIN}/api/pacientes`, { signal: controle.signal }),
      'carteira',
      dependencias,
    );
    expect(resposta.status).toBe(503);
    expect(rede).not.toHaveBeenCalled();
  });

  it('encerra preparação quando pool do cofre trava, sem iniciar operação protegida', async () => {
    vi.useFakeTimers();
    const usuario = { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated' };
    const sessionId = '33333333-3333-4333-8333-333333333333';
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const token = `${Buffer.from('{"alg":"HS256"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: usuario.id, exp })).toString('base64url')}.ZmFrZQ`;
    const sessao = {
      access_token: token,
      refresh_token: 'ficticio',
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: exp,
      user: usuario,
    };
    const cookie = `sb-projeto-ficticio-auth-token=base64-${Buffer.from(JSON.stringify(sessao)).toString('base64url')}`;
    const rede = vi.fn(async (input: RequestInfo | URL) => {
      const caminho = new URL(String(input)).pathname;
      if (caminho === '/auth/v1/user') return Response.json(usuario);
      if (caminho === '/rest/v1/rpc/consultar_sessao_nativa')
        return Response.json({
          session_id: sessionId,
          usuario: { id: usuario.id, perfil: 'profissional', ativo: true, versao: 1 },
          capacidades: ['consultar_pacientes_vinculados'],
        });
      throw new Error('Operação protegida inesperada.');
    });
    vi.stubGlobal('fetch', rede);
    let liberarConexao!: (cliente: unknown) => void;
    const conectar = vi.fn(
      () =>
        new Promise((resolver) => {
          liberarConexao = resolver;
        }),
    );
    const pool = {
      options: { connectionTimeoutMillis: 1000, query_timeout: 1000 },
      connect: conectar,
    } as unknown as Pool;
    const resposta = comporPacientesNativo(
      new Request(`${fonte.FFCM_APP_ORIGIN}/api/pacientes`, {
        headers: { cookie, 'x-sessao': sessionId },
      }),
      'carteira',
      { ...dependencias, pool },
    );
    await vi.advanceTimersByTimeAsync(15_000);
    expect((await resposta).status).toBe(503);
    expect(conectar).toHaveBeenCalledTimes(1);
    expect(rede).toHaveBeenCalledTimes(2);
    const query = vi.fn();
    const release = vi.fn();
    liberarConexao({ query, release });
    await vi.advanceTimersByTimeAsync(0);
    expect(query).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledWith(true);
  });

  it('retorna pendência quando prazo termina após início de RPC de mutação', async () => {
    vi.useFakeTimers();
    const usuario = { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated' };
    const sessionId = '33333333-3333-4333-8333-333333333333';
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const token = `${Buffer.from('{"alg":"HS256"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: usuario.id, exp })).toString('base64url')}.ZmFrZQ`;
    const sessao = {
      access_token: token,
      refresh_token: 'ficticio',
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: exp,
      user: usuario,
    };
    const cookie = `sb-projeto-ficticio-auth-token=base64-${Buffer.from(JSON.stringify(sessao)).toString('base64url')}`;
    let sinalizarInicio!: () => void;
    const iniciada = new Promise<void>((resolver) => {
      sinalizarInicio = resolver;
    });
    const rede = vi.fn(async (input: RequestInfo | URL) => {
      const caminho = new URL(String(input)).pathname;
      if (caminho === '/auth/v1/user') return Response.json(usuario);
      if (caminho === '/rest/v1/rpc/consultar_sessao_nativa')
        return Response.json({
          session_id: sessionId,
          usuario: { id: usuario.id, perfil: 'profissional', ativo: true, versao: 1 },
          capacidades: ['consultar_pacientes_vinculados'],
        });
      if (caminho === '/rest/v1/rpc/cadastro_composicao') {
        sinalizarInicio();
        return new Promise<Response>(() => {});
      }
      throw new Error('Rota inesperada.');
    });
    vi.stubGlobal('fetch', rede);
    const query = async (sql: string, args?: string[]) => {
      if (sql.includes('ler_chave_cifra_vault'))
        return {
          rows: [
            {
              chave: btoa(
                String.fromCharCode(
                  ...new Uint8Array(32).fill(args?.[0]?.endsWith('hmac') ? 2 : 1),
                ),
              ),
            },
          ],
        };
      if (sql.includes('ler_chave_atestado_vault'))
        return { rows: [{ chave: new Uint8Array(32).fill(3) }] };
      return { rows: [] };
    };
    const pool = {
      options: { connectionTimeoutMillis: 1000, query_timeout: 1000 },
      connect: async () => ({ query, release: () => {} }),
    } as unknown as Pool;
    const request = new Request(`${fonte.FFCM_APP_ORIGIN}/api/cadastro/barreira/reservar`, {
      method: 'POST',
      headers: {
        cookie,
        'x-sessao': sessionId,
        origin: fonte.FFCM_APP_ORIGIN,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ epoca: 1, reserva_id: '44444444-4444-4444-8444-444444444444' }),
    });
    const resposta = comporPacientesNativo(request, 'reservar', { ...dependencias, pool });
    await iniciada;
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await (await resposta).json()).toMatchObject({ erro: { codigo: 'pendencia_externa' } });
    expect(
      rede.mock.calls.filter(([input]) => String(input).includes('/rpc/cadastro_composicao')),
    ).toHaveLength(1);
  });
});

describe('leituras mínimas da Carteira pela composição compartilhada', () => {
  const sessao = '33333333-3333-4333-8333-333333333333';
  const pacienteId = '44444444-4444-4444-8444-444444444444';
  const usuario = { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated' };
  const caminhoResumo = '/api/pacientes/resumo';
  const caminhoVinculo = `/api/pacientes/${pacienteId}/vinculo`;
  const resumo = {
    escopo: 'carteira_autorizada',
    total_casos: 0,
    casos_com_pendencia_aberta: 0,
    cadastros_na_semana: 0,
    semana: { inicio: '2026-11-30', fim_exclusivo: '2026-12-07', fuso: 'America/Sao_Paulo' },
    casos_aguardando_retorno: 0,
    casos_ativos: null,
    distribuicao_por_situacao: null,
  };

  function pedir(caminho: string, sid: string = sessao) {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const claims = { sub: usuario.id, session_id: sessao, exp };
    const token = `${btoa('{"alg":"HS256"}')}.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.ZmFrZQ`;
    const dados = {
      access_token: token,
      refresh_token: 'ficticio',
      expires_in: 3600,
      expires_at: exp,
      user: usuario,
    };
    const cookie = `sb-projeto-ficticio-auth-token=base64-${Buffer.from(JSON.stringify(dados)).toString('base64url')}`;
    return comporPacientesNativo(
      new Request(`${fonte.FFCM_APP_ORIGIN}${caminho}`, { headers: { cookie, 'x-sessao': sid } }),
      'leituras-carteira',
      dependencias,
    );
  }

  function simularTransporte(respostaRpc: Response) {
    const rede = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      if (new URL(String(input)).pathname === '/auth/v1/user') return Response.json(usuario);
      return respostaRpc.clone();
    });
    vi.stubGlobal('fetch', rede);
    return rede;
  }

  it.each([
    [caminhoResumo, 'consultar_resumo_carteira', resumo, {}],
    [
      caminhoVinculo,
      'confirmar_vinculo_paciente',
      { paciente_id: pacienteId },
      { p_paciente_id: pacienteId },
    ],
  ])(
    'entrega %s em um RPC, com a sessão autenticada, sem ler seção ou cofre',
    async (caminho, rpc, dados, extras) => {
      const rede = simularTransporte(Response.json(dados));
      const resposta = await pedir(caminho);
      const corpo = await resposta.json();
      expect(resposta.status).toBe(200);
      expect(resposta.headers.get('cache-control')).toBe('private, no-store');
      expect(corpo.dados).toEqual(dados);
      expect(rede).toHaveBeenCalledTimes(2);
      const chamada = rede.mock.calls[1];
      expect(new URL(String(chamada?.[0])).pathname).toBe(`/rest/v1/rpc/${rpc}`);
      expect(new Headers(chamada?.[1]?.headers).get('content-profile')).toBe('api');
      expect(JSON.parse(String(chamada?.[1]?.body))).toEqual({
        p_request_id: corpo.request_id,
        p_sessao_id: sessao,
        ...extras,
      });
    },
  );

  it.each([
    [caminhoVinculo, null, 200, 403, 'sem_permissao'],
    [caminhoResumo, { erro: { codigo: 'sem_permissao' } }, 200, 403, 'sem_permissao'],
    [caminhoResumo, { erro: { codigo: 'nao_autenticado' } }, 200, 401, 'nao_autenticado'],
    [caminhoVinculo, { erro: { codigo: 'nao_autenticado' } }, 200, 401, 'nao_autenticado'],
    [caminhoVinculo, { code: 'PGRST301', message: 'JWT inválido' }, 401, 401, 'nao_autenticado'],
    [caminhoVinculo, { code: '42501', message: 'falha interna' }, 403, 503, 'servico_indisponivel'],
    [
      caminhoVinculo,
      { paciente_id: '55555555-5555-4555-8555-555555555555' },
      200,
      503,
      'servico_indisponivel',
    ],
    [caminhoResumo, { ...resumo, itens: [] }, 200, 503, 'servico_indisponivel'],
  ])(
    'traduz %s sem publicar dados indevidos',
    async (caminho, dados, statusRpc, status, codigo) => {
      simularTransporte(Response.json(dados, { status: statusRpc }));
      const resposta = await pedir(caminho);
      expect(resposta.status).toBe(status);
      const corpo = await resposta.json();
      expect(corpo.erro.codigo).toBe(codigo);
      expect(corpo).not.toHaveProperty('dados');
    },
  );

  it('responde igualmente ao pedir um caso alheio ou um caso inexistente', async () => {
    const inexistente = '55555555-5555-4555-8555-555555555555';
    const rede = simularTransporte(Response.json(null));
    const alheio = await pedir(caminhoVinculo);
    const ausente = await pedir(`/api/pacientes/${inexistente}/vinculo`);
    expect(alheio.status).toBe(403);
    expect(ausente.status).toBe(alheio.status);
    for (const header of [
      'cache-control',
      'content-type',
      'referrer-policy',
      'x-content-type-options',
    ]) {
      expect(ausente.headers.get(header)).toBe(alheio.headers.get(header));
    }
    const { request_id: idAlheio, ...corpoAlheio } = await alheio.json();
    const { request_id: idAusente, ...corpoAusente } = await ausente.json();
    expect(corpoAusente).toEqual(corpoAlheio);
    expect(idAusente).not.toBe(idAlheio);
    expect(JSON.parse(String(rede.mock.calls[1]?.[1]?.body)).p_paciente_id).toBe(pacienteId);
    expect(JSON.parse(String(rede.mock.calls[3]?.[1]?.body)).p_paciente_id).toBe(inexistente);
  });

  it('recusa seletor extra, UUID inválido e sessão ausente antes da rede', async () => {
    const rede = simularTransporte(Response.json(null));
    expect((await pedir(`${caminhoResumo}?cursor=outra-pagina`)).status).toBe(422);
    expect((await pedir('/api/pacientes/invalido/vinculo')).status).toBe(422);
    expect((await pedir(caminhoVinculo, '')).status).toBe(422);
    expect(rede).not.toHaveBeenCalled();
  });
});
