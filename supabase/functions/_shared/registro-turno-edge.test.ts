import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';

// Item 32 (R3-3): com FFCM_TOKEN_LOCAL, o registro de turno usa o verificador estrito do ponto
// único (ES256 pelo JWKS, sem ida ao Auth); desligado, segue no `getClaims`. Dados fictícios.
vi.mock('./edge/dependencias-edge.ts', () => ({
  configurarDependenciasEdge: () => {
    throw new Error('cofre: passou da autenticação');
  },
}));
const { criarRotaRegistroTurno } = await import('./registro-turno-edge.ts');

const SUPABASE = 'https://projeto-turno.supabase.co';
const ORIGEM = 'https://app.example.test';
const FLUXO = 'TTTTTTTTTTTTTTTTTTTTTT';
const USUARIO = '10000000-0000-4000-8000-0000000000a1';
const SESSAO = '20000000-0000-4000-8000-0000000000b1';
const PACIENTE = '30000000-0000-4000-8000-0000000000c1';
const fonte = (local: boolean) => ({
  FFCM_SUPABASE_URL: SUPABASE,
  FFCM_SUPABASE_ANON_KEY: 'chave-anon-ficticia',
  FFCM_APP_ORIGIN: ORIGEM,
  ...(local ? { FFCM_TOKEN_LOCAL: 'true' } : {}),
});

let chave: Awaited<ReturnType<typeof generateKeyPair>>;
let jwk: Record<string, unknown>;
beforeAll(async () => {
  chave = await generateKeyPair('ES256', { extractable: true });
  jwk = { ...(await exportJWK(chave.publicKey)), kid: 'kid-turno', alg: 'ES256' };
});
afterEach(() => vi.unstubAllGlobals());

const agora = () => Math.floor(Date.now() / 1000);
const es256 = (sessao = SESSAO, kid = 'kid-turno') =>
  new SignJWT({ sub: USUARIO, session_id: sessao, role: 'authenticated' })
    .setProtectedHeader({ alg: 'ES256', kid, typ: 'JWT' })
    .setIssuer(`${SUPABASE}/auth/v1`)
    .setAudience('authenticated')
    .setIssuedAt(agora() - 60)
    .setExpirationTime(agora() + 840)
    .sign(chave.privateKey);
const hs256 = () => {
  const b = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
  return `${b({ alg: 'HS256', typ: 'JWT' })}.${b({ sub: USUARIO, session_id: SESSAO, role: 'authenticated', aud: 'authenticated', iss: `${SUPABASE}/auth/v1`, exp: agora() + 840, iat: agora() - 60 })}.assinatura`;
};

function pedido(token: string) {
  const sessao = {
    access_token: token,
    refresh_token: 'refresh-ficticio',
    token_type: 'bearer',
    expires_in: 840,
    expires_at: agora() + 840,
    user: { id: USUARIO },
  };
  return new Request(`${ORIGEM}/api/pacientes/${PACIENTE}/ultimo-turno-compartilhado`, {
    headers: {
      cookie: `ffcm-auth-${FLUXO}=base64-${Buffer.from(JSON.stringify(sessao)).toString('base64url')}`,
      'x-sessao': SESSAO,
      'x-fluxo': FLUXO,
    },
  });
}

function rede() {
  const chamadas: string[] = [];
  vi.stubGlobal('fetch', async (entrada: RequestInfo | URL) => {
    const url = new URL(entrada instanceof Request ? entrada.url : String(entrada));
    chamadas.push(url.pathname);
    if (url.pathname === '/auth/v1/.well-known/jwks.json') return Response.json({ keys: [jwk] });
    if (url.pathname === '/auth/v1/user')
      return Response.json({ id: USUARIO, aud: 'authenticated' });
    return Response.json({}, { status: 500 });
  });
  return chamadas;
}

const atender = (local: boolean, token: string) =>
  criarRotaRegistroTurno(fonte(local))(pedido(token), { paciente_id: PACIENTE });

it('ligado: ES256 da própria sessão passa da autenticação sem ida ao Auth', async () => {
  const chamadas = rede();
  await expect(atender(true, await es256())).rejects.toThrow('cofre: passou da autenticação');
  expect(chamadas.filter((c) => c.startsWith('/auth/v1/') && !c.endsWith('jwks.json'))).toEqual([]);
});

it.each([
  ['HS256', async () => hs256()],
  ['sessão de outra aba', async () => es256('20000000-0000-4000-8000-0000000000b2')],
  ['kid desconhecido', async () => es256(SESSAO, 'kid-outro')],
])('ligado: %s é recusado (401) antes de qualquer RPC e sem getUser', async (_, token) => {
  const chamadas = rede();
  const resposta = await atender(true, await token());
  expect(resposta.status).toBe(401);
  expect(chamadas.filter((c) => !c.endsWith('jwks.json'))).toEqual([]);
});

it('desligado: segue no getClaims de antes (HS256 cai no getUser)', async () => {
  const chamadas = rede();
  await expect(atender(false, hs256())).rejects.toThrow('cofre: passou da autenticação');
  expect(chamadas).toContain('/auth/v1/user');
});
