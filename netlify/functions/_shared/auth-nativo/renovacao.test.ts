import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  ResultadoVerificacaoToken,
  VerificadorTokenAcesso,
} from '../../../../supabase/functions/_shared/sessao/verificador-token-acesso.ts';
import { renovarAcessoNativo } from './renovacao.ts';

// Dados fictícios. O verificador é injetado: aqui se prova a rota, não a criptografia
// (essa está em `verificador-token-acesso.test.ts`).
const origem = 'https://app.example.test';
const fonte = {
  FFCM_SUPABASE_URL: 'https://projeto-ficticio.supabase.co',
  FFCM_SUPABASE_ANON_KEY: 'chave-publica-ficticia',
  FFCM_APP_ORIGIN: origem,
  FFCM_TOKEN_LOCAL: 'true',
};
const fluxo = 'AAAAAAAAAAAAAAAAAAAAAA';
const sessao = '33333333-3333-4333-8333-333333333333';
const usuarioId = '11111111-1111-4111-8111-111111111111';
const agora = 1_900_000_000;
const usuario = { id: usuarioId, aud: 'authenticated', app_metadata: { provider: 'google' } };

// `expires_at` no relógio real: é ele que o SDK usa para decidir renovar sozinho.
function cookieDe(
  accessToken: string,
  refreshToken: string,
  expiraEm = Math.floor(Date.now() / 1000) - 10,
) {
  const valor = Buffer.from(
    JSON.stringify({
      access_token: accessToken,
      refresh_token: refreshToken,
      token_type: 'bearer',
      expires_in: 900,
      expires_at: expiraEm,
      user: usuario,
    }),
  ).toString('base64url');
  return `ffcm-auth-${fluxo}=base64-${valor}`;
}

function pedido(
  extras: { origin?: string; alvo?: string; corpo?: string; cookie?: string } = {},
): Request {
  return new Request(`${origem}/api/auth/renovar`, {
    method: 'POST',
    headers: {
      cookie: extras.cookie ?? cookieDe('acesso-antigo', 'refresh-antigo'),
      origin: extras.origin ?? origem,
      'x-sessao': extras.alvo ?? sessao,
      'x-fluxo': fluxo,
      'content-type': 'application/json',
    },
    body: extras.corpo ?? '{}',
  });
}

function verificadorPorToken(
  mapa: Record<string, ResultadoVerificacaoToken>,
): VerificadorTokenAcesso {
  return async (token) => mapa[token] ?? { estado: 'invalido' };
}

const valido = (expiraEm: number, sessionId = sessao): ResultadoVerificacaoToken => ({
  estado: 'valido',
  usuarioId,
  sessionId,
  expiraEm,
});

function rede(opcoes: { refresh?: 'ok' | 400 | 429; rpc?: unknown | 500; bearer?: string } = {}) {
  const chamadas: string[] = [];
  const buscar = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    chamadas.push(url.pathname);
    if (url.pathname === '/auth/v1/token') {
      expect(url.searchParams.get('grant_type')).toBe('refresh_token');
      expect(JSON.parse(String(init?.body))).toEqual({ refresh_token: 'refresh-antigo' });
      // Limite de taxa do Auth. Rede e 5xx o SDK repete com espera de até ~30 s.
      if (opcoes.refresh === 429) return Response.json({ message: 'limite' }, { status: 429 });
      if (opcoes.refresh === 400)
        return Response.json(
          { code: 'refresh_token_not_found', message: 'Invalid Refresh Token' },
          { status: 400 },
        );
      return Response.json({
        access_token: 'acesso-novo',
        refresh_token: 'refresh-novo',
        token_type: 'bearer',
        expires_in: 900,
        expires_at: Math.floor(Date.now() / 1000) + 900,
        user: usuario,
      });
    }
    if (url.pathname === '/rest/v1/rpc/consultar_sessao_pedido_nativa') {
      expect(new Headers(init?.headers).get('authorization')).toBe(
        `Bearer ${opcoes.bearer ?? 'acesso-novo'}`,
      );
      expect(JSON.parse(String(init?.body))).toMatchObject({
        p_rota: 'POST /api/auth/renovar',
        p_aceitar_familiar: true,
      });
      if (opcoes.rpc === 500) return Response.json({ message: 'falha' }, { status: 500 });
      return Response.json(opcoes.rpc);
    }
    throw new Error(`Rota inesperada: ${url.pathname}`);
  });
  vi.stubGlobal('fetch', buscar);
  return chamadas;
}

const sessaoAtiva = {
  session_id: sessao,
  usuario: { id: usuarioId, perfil: 'administrador', ativo: true, versao: 1 },
  capacidades: [],
};

const opcoesVencido = {
  verificador: verificadorPorToken({
    'acesso-antigo': { estado: 'expirado', usuarioId, sessionId: sessao },
    'acesso-novo': valido(agora + 900),
  }),
  agora: () => agora,
};

function cookiesApagados(resposta: Response) {
  return resposta.headers.getSetCookie().filter((c) => /Max-Age=0/.test(c));
}

afterEach(() => vi.unstubAllGlobals());

describe('POST /api/auth/renovar', () => {
  it('fica fora do ar com o interruptor desligado, sem tocar na rede', async () => {
    const chamadas = rede();
    const resposta = await renovarAcessoNativo(pedido(), { ...fonte, FFCM_TOKEN_LOCAL: 'false' });
    expect(resposta.status).toBe(503);
    expect(chamadas).toEqual([]);
  });

  it.each([
    ['origem de outro site (CSRF)', { origin: 'https://outro.example.test' }],
    ['x-sessao ausente do formato', { alvo: 'nao-uuid' }],
    ['corpo com campos', { corpo: '{"refresh_token":"x"}' }],
    ['corpo não JSON', { corpo: 'x' }],
  ])('recusa %s com 422 e sem rede', async (_, extras) => {
    const chamadas = rede();
    const resposta = await renovarAcessoNativo(pedido(extras), fonte, opcoesVencido);
    expect(resposta.status).toBe(422);
    expect(resposta.headers.getSetCookie()).toEqual([]);
    expect(chamadas).toEqual([]);
  });

  // Com folga o par não gira, mas a sessão é conferida no banco com o token atual.
  const comFolga = () =>
    pedido({
      cookie: cookieDe('acesso-antigo', 'refresh-antigo', Math.floor(Date.now() / 1000) + 600),
    });
  const opcoesComFolga = {
    verificador: verificadorPorToken({ 'acesso-antigo': valido(agora + 600) }),
    agora: () => agora,
  };

  it('com folga e sessão vigente: devolve o exp sem girar e sem mexer em cookie', async () => {
    const chamadas = rede({ rpc: sessaoAtiva, bearer: 'acesso-antigo' });
    const resposta = await renovarAcessoNativo(comFolga(), fonte, opcoesComFolga);
    expect(resposta.status).toBe(200);
    expect((await resposta.json()).dados).toEqual({ expira_em: agora + 600, renovado: false });
    expect(resposta.headers.getSetCookie()).toEqual([]);
    expect(chamadas).toEqual(['/rest/v1/rpc/consultar_sessao_pedido_nativa']);
  });

  it.each([
    ['sessão encerrada (saída)', null],
    ['conta revogada', { ...sessaoAtiva, usuario: { ...sessaoAtiva.usuario, ativo: false } }],
  ])('com folga e %s: 401 e apaga o cookie, sem girar', async (_, rpc) => {
    const chamadas = rede({ rpc, bearer: 'acesso-antigo' });
    const resposta = await renovarAcessoNativo(comFolga(), fonte, opcoesComFolga);
    expect(resposta.status).toBe(401);
    expect(resposta.headers.getSetCookie()).toEqual(cookiesApagados(resposta));
    expect(cookiesApagados(resposta).length).toBeGreaterThan(0);
    expect(chamadas).not.toContain('/auth/v1/token');
  });

  it('com folga e banco fora: 503 sem mexer em cookie', async () => {
    rede({ rpc: 500, bearer: 'acesso-antigo' });
    const resposta = await renovarAcessoNativo(comFolga(), fonte, opcoesComFolga);
    expect(resposta.status).toBe(503);
    expect(resposta.headers.getSetCookie()).toEqual([]);
  });

  it('recusa x-sessao de outra sessão sem apagar o cookie (outra aba)', async () => {
    const chamadas = rede();
    const resposta = await renovarAcessoNativo(pedido(), fonte, {
      verificador: verificadorPorToken({
        'acesso-antigo': valido(agora + 600, '44444444-4444-4444-8444-444444444444'),
      }),
      agora: () => agora,
    });
    expect(resposta.status).toBe(401);
    expect(resposta.headers.getSetCookie()).toEqual([]);
    expect(chamadas).toEqual([]);
  });

  it('vencido: gira uma vez, admite no banco e grava só cookie HttpOnly', async () => {
    const chamadas = rede({ rpc: sessaoAtiva });
    const resposta = await renovarAcessoNativo(pedido(), fonte, opcoesVencido);
    expect(resposta.status).toBe(200);
    // Um único giro: o cliente do pedido não gira o par antigo por conta própria.
    expect(chamadas.filter((c) => c === '/auth/v1/token')).toHaveLength(1);
    const texto = await resposta.text();
    expect(JSON.parse(texto).dados).toEqual({ expira_em: agora + 900, renovado: true });
    expect(texto).not.toContain('acesso-novo');
    expect(texto).not.toContain('refresh-novo');
    expect(chamadas).toEqual(['/auth/v1/token', '/rest/v1/rpc/consultar_sessao_pedido_nativa']);
    const cookies = resposta.headers.getSetCookie();
    expect(cookies.length).toBeGreaterThan(0);
    for (const c of cookies) {
      expect(c).toMatch(new RegExp(`^ffcm-auth-${fluxo}`));
      expect(c).toMatch(/HttpOnly/);
      expect(c).toMatch(/Secure/);
      expect(c).toMatch(/SameSite=Lax/);
    }
  });

  it('refresh negado (logout, conta revogada #252): 401 e apaga o cookie', async () => {
    const chamadas = rede({ refresh: 400 });
    const resposta = await renovarAcessoNativo(pedido(), fonte, opcoesVencido);
    expect(resposta.status).toBe(401);
    expect(cookiesApagados(resposta).length).toBeGreaterThan(0);
    expect(resposta.headers.getSetCookie()).toEqual(cookiesApagados(resposta));
    expect(chamadas).toEqual(['/auth/v1/token']);
  });

  it.each([
    ['sessão encerrada no banco', null],
    ['conta inativa', { ...sessaoAtiva, usuario: { ...sessaoAtiva.usuario, ativo: false } }],
    ['outra sessão', { ...sessaoAtiva, session_id: '44444444-4444-4444-8444-444444444444' }],
  ])('banco nega depois do giro (%s): 401 e só cookies apagados', async (_, rpc) => {
    rede({ rpc });
    const resposta = await renovarAcessoNativo(pedido(), fonte, opcoesVencido);
    expect(resposta.status).toBe(401);
    expect(resposta.headers.getSetCookie()).toEqual(cookiesApagados(resposta));
    expect(cookiesApagados(resposta).length).toBeGreaterThan(0);
  });

  it('banco fora do ar depois do giro: 503 e grava o par novo (refresh antigo já consumido)', async () => {
    rede({ rpc: 500 });
    const resposta = await renovarAcessoNativo(pedido(), fonte, opcoesVencido);
    expect(resposta.status).toBe(503);
    const cookies = resposta.headers.getSetCookie();
    expect(cookies.length).toBeGreaterThan(0);
    expect(cookies.every((c) => !/Max-Age=0/.test(c))).toBe(true);
  });

  it('Auth recusando por limite de taxa: 503 sem mexer em cookie e um só giro', async () => {
    const chamadas = rede({ refresh: 429 });
    const resposta = await renovarAcessoNativo(pedido(), fonte, opcoesVencido);
    expect(resposta.status).toBe(503);
    expect(resposta.headers.getSetCookie()).toEqual([]);
    expect(chamadas).toEqual(['/auth/v1/token']);
  });

  it('a menos de 3 min do exp (ainda válido): gira uma vez', async () => {
    const chamadas = rede({ rpc: sessaoAtiva });
    const exp = Math.floor(Date.now() / 1000) + 60;
    const resposta = await renovarAcessoNativo(
      pedido({ cookie: cookieDe('acesso-antigo', 'refresh-antigo', exp) }),
      fonte,
      {
        verificador: verificadorPorToken({
          'acesso-antigo': valido(agora + 120),
          'acesso-novo': valido(agora + 900),
        }),
        agora: () => agora,
      },
    );
    expect(resposta.status).toBe(200);
    expect(chamadas.filter((c) => c === '/auth/v1/token')).toHaveLength(1);
  });

  it('vencido de outra sessão: 401 sem girar nem apagar', async () => {
    const chamadas = rede();
    const resposta = await renovarAcessoNativo(pedido(), fonte, {
      verificador: verificadorPorToken({
        'acesso-antigo': {
          estado: 'expirado',
          usuarioId,
          sessionId: '44444444-4444-4444-8444-444444444444',
        },
      }),
    });
    expect(resposta.status).toBe(401);
    expect(resposta.headers.getSetCookie()).toEqual([]);
    expect(chamadas).toEqual([]);
  });

  it('token inválido (forjado ou kid ainda não visto): 401 sem girar nem apagar', async () => {
    const chamadas = rede();
    const resposta = await renovarAcessoNativo(pedido(), fonte, {
      verificador: verificadorPorToken({}),
      agora: () => agora,
    });
    expect(resposta.status).toBe(401);
    expect(resposta.headers.getSetCookie()).toEqual([]);
    expect(chamadas).toEqual([]);
  });

  it('JWKS indisponível: 503 sem girar nem apagar', async () => {
    const chamadas = rede();
    const resposta = await renovarAcessoNativo(pedido(), fonte, {
      verificador: verificadorPorToken({ 'acesso-antigo': { estado: 'indisponivel' } }),
    });
    expect(resposta.status).toBe(503);
    expect(resposta.headers.getSetCookie()).toEqual([]);
    expect(chamadas).toEqual([]);
  });

  it('sem cookie de sessão: 401 sem rede', async () => {
    const chamadas = rede();
    const resposta = await renovarAcessoNativo(pedido({ cookie: 'outro=1' }), fonte, opcoesVencido);
    expect(resposta.status).toBe(401);
    expect(chamadas).toEqual([]);
  });
});
