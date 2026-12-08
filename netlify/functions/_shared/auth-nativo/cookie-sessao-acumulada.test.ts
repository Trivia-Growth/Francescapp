import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createChunks, stringToBase64URL } from '@supabase/ssr';
import auth from '../../auth.ts';
import { ORCAMENTO_SESSOES_NAVEGADOR_BYTES } from './cliente.ts';

/** O nome do cookie de sessão carrega o fluxo (`ffcm-auth-<fluxo>`), e cada entrada
 * bem-sucedida grava um nome inédito. Sem expirar os anteriores, cada entrada deixava para
 * trás cerca de 4,6 KB por 400 dias; na quarta o cabeçalho `Cookie` passava do limite da
 * plataforma e **toda** requisição à origem voltava `HTTP 400` — a página estática inclusive.
 *
 * Esse estado não se recupera sozinho: o 400 acontece na borda, antes de qualquer função
 * nossa, então nem a entrada seguinte consegue limpar nada. A única saída é apagar os
 * cookies à mão no navegador. Observado em 22/11/2026 com oito cookies (18.920 bytes).
 *
 * Desde 07/12/2026 (várias sessões por conta) a entrada nova não expira mais as sessões das
 * outras abas: só as que passam do orçamento do navegador, das mais antigas para as mais novas.
 *
 * Dados fictícios. */

const origem = 'https://app.example.test';
const fluxo = 'AAAAAAAAAAAAAAAAAAAAAA';
const fluxoAntigo = 'BBBBBBBBBBBBBBBBBBBBBB';
const fluxoEmCurso = 'CCCCCCCCCCCCCCCCCCCCCC';
const id = '11111111-1111-4111-8111-111111111111';
const usuario = {
  id,
  aud: 'authenticated',
  app_metadata: {
    provider: 'email',
    ffcm_provisionamento_id: '22222222-2222-4222-8222-222222222222',
  },
  user_metadata: {},
  email: 'ficticio@example.test',
  email_confirmed_at: '2026-11-18T10:00:00Z',
};
const sessao = {
  session_id: '33333333-3333-4333-8333-333333333333',
  usuario: { id, perfil: 'familia', ativo: true, versao: 1 },
  capacidades: [],
};
const exp = Math.floor(Date.now() / 1000) + 3600;
const token = `${Buffer.from('{"alg":"HS256"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: id, exp })).toString('base64url')}.ZmFrZQ`;
let bytesDoPerfil = 0;
let encerradas: string[] = [];

beforeEach(() => {
  encerradas = [];
  bytesDoPerfil = 0;
  vi.stubEnv('FFCM_AUTH_ATIVADO', 'true');
  vi.stubEnv('FFCM_AUTH_INTERNO_ATIVADO', 'true');
  vi.stubEnv('FFCM_SUPABASE_URL', 'https://projeto-ficticio.supabase.co');
  vi.stubEnv('FFCM_SUPABASE_ANON_KEY', 'chave-publica-ficticia');
  vi.stubEnv('FFCM_APP_ORIGIN', origem);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(entrada));
      const perfil = bytesDoPerfil
        ? { ...usuario, user_metadata: { prova: 'a'.repeat(bytesDoPerfil) } }
        : usuario;
      if (url.pathname === '/auth/v1/token')
        return Response.json({
          access_token: token,
          refresh_token: 'refresh-ficticio',
          token_type: 'bearer',
          expires_in: 3600,
          expires_at: exp,
          user: perfil,
        });
      if (url.pathname === '/auth/v1/user') return Response.json(perfil);
      if (url.pathname === '/rest/v1/rpc/admitir_sessao_com_poda') {
        const candidatas = JSON.parse(String(init?.body)).p_candidatas;
        return Response.json({
          sessao,
          encerradas: encerradas.filter((sid) => candidatas.includes(sid)),
        });
      }
      if (url.pathname === '/rest/v1/rpc/encerrar_sessao_nativa') return Response.json(true);
      if (url.pathname === '/rest/v1/rpc/sessoes_cookie_encerradas')
        return Response.json(encerradas);
      throw new Error('Rota fictícia inesperada.');
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** A saída continua limitada ao session_id do Bearer enviado ao PostgREST. */
function encerramentosPedidos() {
  return vi
    .mocked(fetch)
    .mock.calls.filter(([url]) => String(url).endsWith('/rest/v1/rpc/encerrar_sessao_nativa'))
    .map(([, init]) => ({
      corpo: JSON.parse(String(init?.body)),
      autorizacao: new Headers(init?.headers).get('authorization'),
    }));
}

function pedirEntrada(cookie: string) {
  return auth(
    new Request(`${origem}/api/auth/interno`, {
      method: 'POST',
      headers: { origin: origem, 'content-type': 'application/json', 'x-fluxo': fluxo, cookie },
      body: JSON.stringify({ email: usuario.email, senha: 'senha-ficticia' }),
    }),
  );
}

async function entrar(cookie: string) {
  const resposta = await pedirEntrada(cookie);
  expect(resposta.status).toBe(200);
  return resposta.headers.getSetCookie();
}

function expirado(cookies: string[], nome: string): boolean {
  return cookies.some(
    (c) => c.startsWith(`${nome}=;`) && /max-age=0(?:;|$)/i.test(c.replace(/\s/g, '')),
  );
}

/** Cookie de sessão de outra aba no formato do `@supabase/ssr`, com `expires_at` próprio e o
 * tamanho de uma sessão real (~4,6 KB, em dois pedaços). */
function sessaoDeOutraAba(
  f: string,
  expiraEm: number,
  tamanho = 4_600,
  sessionId = '44444444-4444-4444-8444-444444444444',
  usuarioId = id,
  accessTokenExp = expiraEm,
): string {
  const sessao = {
    access_token: tokenDeOutraAba(sessionId, tamanho, usuarioId, accessTokenExp),
    refresh_token: 'r',
    expires_at: expiraEm,
  };
  return createChunks(`ffcm-auth-${f}`, `base64-${stringToBase64URL(JSON.stringify(sessao))}`)
    .map(({ name, value }) => `${name}=${value}`)
    .join('; ');
}

function tokenDeOutraAba(
  sessionId: string,
  tamanho: number,
  usuarioId = id,
  accessTokenExp = exp - 3_000,
): string {
  const carga = Buffer.from(
    JSON.stringify({ sub: usuarioId, session_id: sessionId, exp: accessTokenExp }),
  ).toString('base64url');
  return `e30.${carga}.${'a'.repeat(tamanho)}`;
}

it('mantém a sessão de outra aba do mesmo navegador (duas abas entradas)', async () => {
  const outra = sessaoDeOutraAba(fluxoAntigo, exp, 3_000);
  const cookies = await entrar(outra);
  for (const par of outra.split('; '))
    expect(expirado(cookies, par.slice(0, par.indexOf('=')))).toBe(false);
});

it('fora do orçamento, expira a sessão mais antiga e mantém a que renovou por último', async () => {
  const fluxoRecente = 'DDDDDDDDDDDDDDDDDDDDDD';
  const antiga = sessaoDeOutraAba(fluxoAntigo, exp - 3_000);
  const recente = sessaoDeOutraAba(fluxoRecente, exp - 60);
  // As duas juntas, mais a nova, não cabem; uma delas cabe.
  expect(antiga.length + recente.length).toBeGreaterThan(ORCAMENTO_SESSOES_NAVEGADOR_BYTES - 2_000);
  const cookies = await entrar(`${antiga}; ${recente}`);
  for (const par of antiga.split('; '))
    expect(expirado(cookies, par.slice(0, par.indexOf('=')))).toBe(true);
  for (const par of recente.split('; '))
    expect(expirado(cookies, par.slice(0, par.indexOf('=')))).toBe(false);
});

it('pede ao banco o encerramento da sessão cujo cookie saiu, e só dela', async () => {
  const fluxoRecente = 'DDDDDDDDDDDDDDDDDDDDDD';
  const descartada = '55555555-5555-4555-8555-555555555555';
  const antiga = sessaoDeOutraAba(fluxoAntigo, exp - 3_000, 4_600, descartada);
  const recente = sessaoDeOutraAba(
    fluxoRecente,
    exp - 60,
    4_600,
    '66666666-6666-4666-8666-666666666666',
  );
  await entrar(`${antiga}; ${recente}`);
  expect(encerramentosPedidos()).toEqual([
    {
      corpo: { p_session_id: descartada, p_request_id: expect.any(String) },
      autorizacao: `Bearer ${tokenDeOutraAba(descartada, 4_600)}`,
    },
  ]);
});

it('mantém a sessão se outro cookie da mesma sessão continuar no navegador', async () => {
  const maisVelho = sessaoDeOutraAba(fluxoAntigo, exp - 3_000);
  const maisNovo = sessaoDeOutraAba('DDDDDDDDDDDDDDDDDDDDDD', exp - 60);
  const cookies = await entrar(`${maisVelho}; ${maisNovo}`);
  expect(expirado(cookies, `ffcm-auth-${fluxoAntigo}.0`)).toBe(true);
  expect(encerramentosPedidos()).toEqual([]);
});

it('descarta o cookie de outra conta sem usar o token dela na saída', async () => {
  const antiga = sessaoDeOutraAba(
    fluxoAntigo,
    exp - 3_000,
    4_600,
    '55555555-5555-4555-8555-555555555555',
    '77777777-7777-4777-8777-777777777777',
  );
  const recente = sessaoDeOutraAba('DDDDDDDDDDDDDDDDDDDDDD', exp - 60);
  const cookies = await entrar(`${antiga}; ${recente}`);
  expect(expirado(cookies, `ffcm-auth-${fluxoAntigo}.0`)).toBe(true);
  expect(encerramentosPedidos()).toEqual([]);
});

it('não pede encerramento quando todas as outras abas cabem', async () => {
  await entrar(sessaoDeOutraAba(fluxoAntigo, exp, 3_000));
  expect(encerramentosPedidos()).toEqual([]);
});

it('cookie recente encerrado no banco não ocupa o orçamento da sessão anterior vigente', async () => {
  const sid = '77777777-7777-4777-8777-777777777777';
  encerradas = [sid];
  const antiga = sessaoDeOutraAba(fluxoAntigo, exp - 60);
  const fluxoRecente = 'DDDDDDDDDDDDDDDDDDDDDD';
  const recente = sessaoDeOutraAba(fluxoRecente, exp, 4_600, sid);
  const cookies = await entrar(`${antiga}; ${recente}`);
  expect(expirado(cookies, `ffcm-auth-${fluxoRecente}.0`)).toBe(true);
  expect(expirado(cookies, `ffcm-auth-${fluxoAntigo}.0`)).toBe(false);
  expect(encerramentosPedidos()).toEqual([]);
});

it('não preenche espaço com cookie antigo após a primeira exclusão por tamanho', async () => {
  const antiga = sessaoDeOutraAba(fluxoAntigo, exp - 60, 1_100);
  const fluxoRecente = 'DDDDDDDDDDDDDDDDDDDDDD';
  const recente = sessaoDeOutraAba(
    fluxoRecente,
    exp,
    8_400,
    '77777777-7777-4777-8777-777777777777',
  );
  const cookies = await entrar(`${antiga}; ${recente}`);
  expect(expirado(cookies, `ffcm-auth-${fluxoRecente}.0`)).toBe(true);
  expect(expirado(cookies, `ffcm-auth-${fluxoAntigo}`)).toBe(true);
});

it('recusa uma sessão que sozinha não cabe sem apagar cookies de outros fluxos', async () => {
  bytesDoPerfil = 8_800;
  const resposta = await pedirEntrada(sessaoDeOutraAba(fluxoAntigo, exp));
  expect(resposta.status).toBe(503);
  expect(resposta.headers.getSetCookie()).toEqual([]);
  expect(encerramentosPedidos()).toHaveLength(0);
  expect(
    vi
      .mocked(fetch)
      .mock.calls.some(([url]) => String(url).endsWith('/rest/v1/rpc/admitir_sessao_com_poda')),
  ).toBe(false);
});

it('preserva os cookies vizinhos quando não pode confirmar a vigência de outra conta', async () => {
  const anterior = vi.mocked(fetch).getMockImplementation();
  vi.mocked(fetch).mockImplementation(async (entrada, init) => {
    if (
      String(entrada).endsWith('/rest/v1/rpc/sessoes_cookie_encerradas') &&
      new Headers(init?.headers).get('authorization') !== `Bearer ${token}`
    )
      return Response.json({ message: 'JWT expirado' }, { status: 401 });
    return anterior?.(entrada, init) as Promise<Response>;
  });
  const antiga = sessaoDeOutraAba(fluxoAntigo, exp - 3_000);
  const recente = sessaoDeOutraAba(
    'DDDDDDDDDDDDDDDDDDDDDD',
    exp - 60,
    4_600,
    '55555555-5555-4555-8555-555555555555',
    '77777777-7777-4777-8777-777777777777',
  );
  const resposta = await pedirEntrada(`${antiga}; ${recente}`);
  expect(resposta.status).toBe(503);
  expect(resposta.headers.getSetCookie()).toEqual([]);
  expect(encerramentosPedidos()).toEqual([]);
});

it('recupera só a órfã antiga de outra conta e mantém a sessão ainda vigente', async () => {
  vi.stubEnv('FFCM_SUPABASE_AUTH_SECRET_KEY', 'chave-servidor-ficticia');
  const contaVizinha = '77777777-7777-4777-8777-777777777777';
  const sidOrfa = '55555555-5555-4555-8555-555555555555';
  const sidVigente = '66666666-6666-4666-8666-666666666666';
  const vencido = Math.floor(Date.now() / 1000) - 90;
  const orfa = sessaoDeOutraAba(fluxoAntigo, exp, 4_600, sidOrfa, contaVizinha, vencido);
  const fluxoVigente = 'DDDDDDDDDDDDDDDDDDDDDD';
  const vigente = sessaoDeOutraAba(
    fluxoVigente,
    exp - 60,
    4_600,
    sidVigente,
    contaVizinha,
    vencido,
  );
  let confirmadas: string[] = [];
  const anterior = vi.mocked(fetch).getMockImplementation();
  vi.mocked(fetch).mockImplementation(async (entrada, init) => {
    if (String(entrada).endsWith('/rest/v1/rpc/sessoes_cookie_encerradas'))
      return Response.json({ message: 'JWT expirado' }, { status: 401 });
    if (String(entrada).endsWith('/rest/v1/rpc/sessoes_cookie_orfas')) {
      expect(new Headers(init?.headers).get('apikey')).toBe('chave-servidor-ficticia');
      expect(JSON.parse(String(init?.body))).toEqual({
        p_usuario: contaVizinha,
        p_sessoes: [sidOrfa, sidVigente],
      });
      return Response.json(confirmadas);
    }
    return anterior?.(entrada, init) as Promise<Response>;
  });
  const semOrfa = await pedirEntrada(`${orfa}; ${vigente}`);
  expect(semOrfa.status).toBe(503);
  expect(semOrfa.headers.getSetCookie()).toEqual([]);
  expect(
    vi
      .mocked(fetch)
      .mock.calls.some(([url]) => String(url).endsWith('/rest/v1/rpc/admitir_sessao_com_poda')),
  ).toBe(false);
  confirmadas = [sidOrfa];
  const cookies = await entrar(`${orfa}; ${vigente}`);
  expect(expirado(cookies, `ffcm-auth-${fluxoAntigo}.0`)).toBe(true);
  expect(expirado(cookies, `ffcm-auth-${fluxoVigente}.0`)).toBe(false);
  expect(encerramentosPedidos()).toEqual([]);
});

it('preserva a outra sessão após a sexta admissão sem depender de leitura pós-commit', async () => {
  const sidMaisAntiga = '55555555-5555-4555-8555-555555555555';
  const sidMaisNova = '66666666-6666-4666-8666-666666666666';
  const maisAntiga = sessaoDeOutraAba(fluxoAntigo, exp, 4_600, sidMaisAntiga);
  const fluxoVigente = 'DDDDDDDDDDDDDDDDDDDDDD';
  const maisNova = sessaoDeOutraAba(fluxoVigente, exp - 60, 4_600, sidMaisNova);
  const anterior = vi.mocked(fetch).getMockImplementation();
  let admitiu = false;
  vi.mocked(fetch).mockImplementation(async (entrada, init) => {
    if (String(entrada).endsWith('/rest/v1/rpc/sessoes_cookie_encerradas') && admitiu)
      throw new Error('leitura pós-commit indisponível');
    if (String(entrada).endsWith('/rest/v1/rpc/admitir_sessao_com_poda')) {
      expect(JSON.parse(String(init?.body)).p_candidatas).toEqual([sidMaisAntiga, sidMaisNova]);
      admitiu = true;
      encerradas = [sidMaisAntiga];
    }
    return anterior?.(entrada, init) as Promise<Response>;
  });
  const cookies = await entrar(`${maisAntiga}; ${maisNova}`);
  expect(expirado(cookies, `ffcm-auth-${fluxoAntigo}.0`)).toBe(true);
  expect(expirado(cookies, `ffcm-auth-${fluxoVigente}.0`)).toBe(false);
  expect(encerramentosPedidos()).toEqual([]);
});

it('a falha do encerramento não impede a entrada', async () => {
  const anterior = vi.mocked(fetch).getMockImplementation();
  vi.mocked(fetch).mockImplementation(async (entrada, init) => {
    if (String(entrada).endsWith('/rest/v1/rpc/encerrar_sessao_nativa'))
      return new Response('{}', { status: 503 });
    return anterior?.(entrada, init) as Promise<Response>;
  });
  const antiga = sessaoDeOutraAba(fluxoAntigo, exp - 3_000);
  const recente = sessaoDeOutraAba(
    'DDDDDDDDDDDDDDDDDDDDDD',
    exp - 60,
    4_600,
    '66666666-6666-4666-8666-666666666666',
  );
  await entrar(`${antiga}; ${recente}`);
  expect(encerramentosPedidos()).toHaveLength(1);
});

it('nunca passa do orçamento, mesmo com muitas sessões acumuladas por versões anteriores', async () => {
  const fluxos = ['FFFFFFFFFFFFFFFFFFFFFF', 'GGGGGGGGGGGGGGGGGGGGGG', 'HHHHHHHHHHHHHHHHHHHHHH'];
  const outras = fluxos.map((f, i) => sessaoDeOutraAba(f, exp - i * 100));
  const cookies = await entrar(outras.join('; '));
  const mantidos = outras
    .flatMap((o) => o.split('; '))
    .filter((par) => !expirado(cookies, par.slice(0, par.indexOf('='))));
  const doAtual = cookies
    .filter((c) => c.startsWith(`ffcm-auth-${fluxo}`))
    .map((c) => c.split(';')[0] ?? '');
  const total = [...mantidos, ...doAtual].join('; ').length;
  expect(total).toBeLessThanOrEqual(ORCAMENTO_SESSOES_NAVEGADOR_BYTES);
  // A que renovou por último (primeiro fluxo) é a que fica.
  expect(mantidos.every((par) => par.startsWith(`ffcm-auth-${fluxos[0]}`))).toBe(true);
  expect(mantidos.length).toBeGreaterThan(0);
});

it('conta os separadores do cabeçalho no limite de um cookie fragmentado', async () => {
  const atual = (await entrar('')).map((cookie) => cookie.split(';')[0]).join('; ');
  let preenchimento = Math.floor((ORCAMENTO_SESSOES_NAVEGADOR_BYTES - atual.length) * 0.75) - 500;
  let outra = sessaoDeOutraAba(fluxoAntigo, exp, preenchimento);
  while (`${atual}; ${outra}`.length <= ORCAMENTO_SESSOES_NAVEGADOR_BYTES) {
    preenchimento++;
    outra = sessaoDeOutraAba(fluxoAntigo, exp, preenchimento);
  }
  expect(`${atual}; ${outra}`.length).toBeLessThanOrEqual(ORCAMENTO_SESSOES_NAVEGADOR_BYTES + 2);
  expect(expirado(await entrar(outra), `ffcm-auth-${fluxoAntigo}.0`)).toBe(true);
});

it('expira a sessão ilegível de outra aba', async () => {
  const cookies = await entrar(
    `ffcm-auth-${fluxoAntigo}.0=base64-ficticio-parte-0; ffcm-auth-${fluxoAntigo}.1=base64-ficticio-parte-1`,
  );
  expect(expirado(cookies, `ffcm-auth-${fluxoAntigo}.0`)).toBe(true);
  expect(expirado(cookies, `ffcm-auth-${fluxoAntigo}.1`)).toBe(true);
});

it('grava a sessão do fluxo atual sem expirá-la', async () => {
  const cookies = await entrar(`ffcm-auth-${fluxoAntigo}.0=base64-ficticio`);
  const doAtual = cookies.filter((c) => c.startsWith(`ffcm-auth-${fluxo}`));
  expect(doAtual.length).toBeGreaterThan(0);
  expect(doAtual.every((c) => !/max-age=0(?:;|$)/i.test(c.replace(/\s/g, '')))).toBe(true);
});

it('não toca no verificador de uma entrada ainda em andamento', async () => {
  // O `-code-verifier` de outro fluxo é uma entrada concorrente, dura dez minutos e some
  // sozinha. Expirá-lo derrubaria um login legítimo acontecendo em outra aba.
  const cookies = await entrar(`ffcm-auth-${fluxoEmCurso}-code-verifier=verificador-ficticio`);
  expect(cookies.some((c) => c.startsWith(`ffcm-auth-${fluxoEmCurso}-code-verifier`))).toBe(false);
});
