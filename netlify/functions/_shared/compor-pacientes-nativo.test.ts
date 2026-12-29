import type { Pool } from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { criarEntradaPacientesNativa } from './entrada-pacientes-nativa.ts';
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
      if (caminho === '/rest/v1/rpc/consultar_sessao_pedido_nativa')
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
      if (caminho === '/rest/v1/rpc/consultar_sessao_pedido_nativa')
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

describe('transporte do portal da família', () => {
  const usuario = { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated' };
  const sid = '33333333-3333-4333-8333-333333333333';
  const caso = '44444444-4444-4444-8444-444444444444';
  const url = `${fonte.FFCM_APP_ORIGIN}/api/familiar/pacientes/${caso}/portal`;
  const corte = '2026-12-02T16:21:50.123456+00:00';
  const cursor = {
    corte,
    instante: '2026-12-01T15:00:00+00:00',
    tipo: 'diario',
    id: '55555555-5555-4555-8555-555555555555',
    mac: 'a'.repeat(64),
  };

  function pedido(metodo: 'GET' | 'POST', query = '', origem = fonte.FFCM_APP_ORIGIN) {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const token = `${Buffer.from('{"alg":"HS256"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: usuario.id, exp })).toString('base64url')}.ZmFrZQ`;
    const sessao = {
      access_token: token,
      refresh_token: 'ficticio',
      expires_at: exp,
      user: usuario,
    };
    const cookie = `sb-projeto-ficticio-auth-token=base64-${Buffer.from(JSON.stringify(sessao)).toString('base64url')}`;
    return new Request(`${url}${query}`, {
      method: metodo,
      headers: { cookie, 'x-sessao': sid, origin: origem },
    });
  }

  it('só anuncia pedidos com canal e chaves vigentes, sem derrubar o feed ao desligar', async () => {
    const feed = { paciente_id: caso, corte, proximo_cursor: null, itens: [], equipe: [] };
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      const caminho = new URL(String(input)).pathname;
      if (caminho === '/auth/v1/user') return Response.json(usuario);
      expect(caminho).toBe('/rest/v1/rpc/portal_familia');
      return Response.json(feed);
    });
    const chave = (valor: boolean) => ({ tipo: 'booleano', valor, versao: 1 });
    const configuracao = {
      'ffcm.pedido_familiar.ativo': chave(false),
      'ffcm.convite_familiar.link_ativo': chave(true),
    };
    const connect = vi.fn(async () => ({
      query: async (sql: string) => ({
        rows: sql.includes('ler_configuracao_sistema_publica') ? [{ configuracao }] : [],
      }),
      release() {},
    }));
    // No runtime, a fonte reduzida do pool não leva os interruptores do convite.
    const entrada = (link: boolean) =>
      criarEntradaPacientesNativa(
        {
          ...fonte,
          FFCM_CONVITE_FAMILIAR_ATIVO: 'true',
          FFCM_CONVITE_FAMILIAR_LINK_ATIVO: String(link),
        },
        () => ({ ...dependencias, pool: { connect } as unknown as Pool }),
      );
    const ativa = entrada(true);
    const ler = async (rota = ativa) => {
      const resposta = await rota.atender(pedido('GET'));
      expect(resposta.status).toBe(200);
      return (await resposta.json()).dados;
    };
    expect(await ler()).toEqual(feed);
    configuracao['ffcm.pedido_familiar.ativo'] = chave(true);
    expect(await ler()).toEqual({ ...feed, pedidos_acesso_disponiveis: true });
    expect(await ler(entrada(false))).toEqual(feed);
    configuracao['ffcm.convite_familiar.link_ativo'] = chave(false);
    expect(await ler()).toEqual(feed);
    connect.mockRejectedValueOnce(new Error('configuração indisponível'));
    expect(await ler()).toEqual(feed);
  });

  it('conserva a precisão do corte e do cursor, com uma RPC por página ou gesto', async () => {
    const chamadas: Record<string, unknown>[] = [];
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const caminho = new URL(String(input)).pathname;
      if (caminho === '/auth/v1/user') return Response.json(usuario);
      expect(caminho).toBe('/rest/v1/rpc/portal_familia');
      const entrada = JSON.parse(String(init?.body));
      chamadas.push(entrada);
      return Response.json(
        entrada.p_marcar
          ? { paciente_id: caso, visto_ate: corte }
          : { paciente_id: caso, corte, proximo_cursor: cursor, itens: [], equipe: [] },
      );
    });
    const primeira = await comporPacientesNativo(pedido('GET'), 'portal-familia', dependencias);
    expect(primeira.status).toBe(200);
    expect(primeira.headers.get('cache-control')).toBe('private, no-store');
    const { dados } = await primeira.json();
    const pagina = `?cursor=${encodeURIComponent(dados.proximo_cursor)}`;
    const seguinte = await comporPacientesNativo(
      pedido('GET', pagina),
      'portal-familia',
      dependencias,
    );
    expect(seguinte.status).toBe(200);
    const confirmar = `?corte=${encodeURIComponent(dados.corte)}`;
    const marca = await comporPacientesNativo(
      pedido('POST', confirmar),
      'portal-familia',
      dependencias,
    );

    expect(await marca.json()).toMatchObject({ dados: { paciente_id: caso, visto_ate: corte } });
    const tentativa = await comporPacientesNativo(
      pedido('POST', confirmar, 'https://externo.example.test'),
      'portal-familia',
      dependencias,
    );
    expect(tentativa.status).toBe(422);
    expect(chamadas).toEqual([
      expect.objectContaining({
        p_paciente_id: caso,
        p_sessao_id: sid,
        p_corte: null,
        p_marcar: false,
      }),
      expect.objectContaining({
        p_corte: corte,
        p_marcar: false,
        p_cursor_instante: cursor.instante,
        p_cursor_id: cursor.id,
        p_cursor_mac: cursor.mac,
      }),
      expect.objectContaining({ p_corte: corte, p_marcar: true, p_cursor_instante: null }),
    ]);
  });

  it('recusa x-sessao ausente antes de consultar Auth ou RPC', async () => {
    const rede = vi.fn();
    vi.stubGlobal('fetch', rede);
    const semSid = pedido('GET');
    semSid.headers.delete('x-sessao');
    const resposta = await comporPacientesNativo(semSid, 'portal-familia', dependencias);
    expect(resposta.status).toBe(422);
    expect(rede).not.toHaveBeenCalled();
  });

  it('preserva a recusa da RPC quando x-sessao diverge da sessão da credencial', async () => {
    const divergente = '66666666-6666-4666-8666-666666666666';
    const req = pedido('GET');
    req.headers.set('x-sessao', divergente);
    const rede = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const caminho = new URL(String(input)).pathname;
      if (caminho === '/auth/v1/user') return Response.json(usuario);
      expect(caminho).toBe('/rest/v1/rpc/portal_familia');
      expect(JSON.parse(String(init?.body))).toMatchObject({ p_sessao_id: divergente });
      return Response.json({ erro: { codigo: 'nao_autenticado' } });
    });
    vi.stubGlobal('fetch', rede);
    const resposta = await comporPacientesNativo(req, 'portal-familia', dependencias);
    expect(resposta.status).toBe(401);
    expect(await resposta.json()).toMatchObject({ erro: { codigo: 'nao_autenticado' } });
    expect(rede).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['nao_encontrado', 404],
    ['nao_autenticado', 401],
    ['sem_permissao', 403],
  ])('traduz %s da RPC sem incluir o caso na falha', async (codigo, status) => {
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) =>
      new URL(String(input)).pathname === '/auth/v1/user'
        ? Response.json(usuario)
        : Response.json({ erro: { codigo } }),
    );
    const resposta = await comporPacientesNativo(pedido('GET'), 'portal-familia', dependencias);
    expect(resposta.status).toBe(status);
    expect(resposta.headers.get('cache-control')).toBe('private, no-store');
    expect(await resposta.json()).toEqual({
      erro: expect.objectContaining({ codigo }),
      request_id: expect.any(String),
    });
  });
});

describe('tela da Lista (uma admissão, só o token na Edge)', () => {
  const pedidoTela = (headers: Record<string, string>) =>
    new Request('https://app.example.test/api/telas/lista', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: '{}',
    });
  it('recusa sem x-sessao (401), de outra origem (422) e sem credencial (401), antes de cofre e RPC', async () => {
    const rede = vi.fn(async () => new Response(null, { status: 500 }));
    vi.stubGlobal('fetch', rede);
    const sessao = '20000000-0000-4000-8000-000000000001';
    const semSessao = await comporPacientesNativo(
      pedidoTela({ origin: 'https://app.example.test' }),
      'tela-lista',
      dependencias,
    );
    expect(semSessao.status).toBe(401);
    const outraOrigem = await comporPacientesNativo(
      pedidoTela({ origin: 'https://outra.example.test', 'x-sessao': sessao }),
      'tela-lista',
      dependencias,
    );
    expect(outraOrigem.status).toBe(422);
    const semCredencial = await comporPacientesNativo(
      pedidoTela({ origin: 'https://app.example.test', 'x-sessao': sessao }),
      'tela-lista',
      dependencias,
    );
    expect(semCredencial.status).toBe(401);
    expect(semCredencial.headers.getSetCookie()).toEqual([]);
    expect(rede).not.toHaveBeenCalled();
  });
});
