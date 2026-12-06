import { exportJWK, generateKeyPair, type JWK, SignJWT } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import { criarVerificadorTokenAcesso } from './verificador-token-acesso.ts';

// Chaves e identificadores fictícios, gerados por execução. Nada de produção.
const projeto = new URL('https://projeto-teste.supabase.co');
const emissor = 'https://projeto-teste.supabase.co/auth/v1';
const usuario = '10000000-0000-4000-8000-000000000001';
const sessao = '20000000-0000-4000-8000-000000000002';
const agora = 1_900_000_000;

type Par = Awaited<ReturnType<typeof generateKeyPair>>;
let principal: Par;
let outra: Par;
let publicaPrincipal: JWK;
let publicaOutra: JWK;

beforeAll(async () => {
  principal = await generateKeyPair('ES256', { extractable: true });
  outra = await generateKeyPair('ES256', { extractable: true });
  publicaPrincipal = { ...(await exportJWK(principal.publicKey)), kid: 'kid-a', alg: 'ES256' };
  publicaOutra = { ...(await exportJWK(outra.publicKey)), kid: 'kid-b', alg: 'ES256' };
});

function servidorJwks(conjuntos: () => JWK[] | 'falha' | 500) {
  const chamadas: string[] = [];
  const buscar = (async (url: string | URL) => {
    chamadas.push(String(url));
    const atual = conjuntos();
    if (atual === 'falha') throw new TypeError('rede indisponível');
    if (atual === 500) return new Response('erro', { status: 500 });
    return Response.json({ keys: atual });
  }) as typeof fetch;
  return { buscar, chamadas };
}

function assinar(
  claims: Record<string, unknown> = {},
  opcoes: { chave?: Par['privateKey']; kid?: string; iat?: number; exp?: number } = {},
) {
  const iat = opcoes.iat ?? agora - 60;
  return new SignJWT({
    sub: usuario,
    session_id: sessao,
    role: 'authenticated',
    aal: 'aal1',
    is_anonymous: false,
    ...claims,
  })
    .setProtectedHeader({ alg: 'ES256', kid: opcoes.kid ?? 'kid-a', typ: 'JWT' })
    .setIssuer(emissor)
    .setAudience('authenticated')
    .setIssuedAt(iat)
    .setExpirationTime(opcoes.exp ?? iat + 900)
    .sign(opcoes.chave ?? principal.privateKey);
}

function verificador(buscar: typeof fetch, extras: { esperaEntreBuscasMs?: number } = {}) {
  return criarVerificadorTokenAcesso({
    supabaseUrl: projeto,
    buscar,
    agora: () => agora,
    esperaEntreBuscasMs: extras.esperaEntreBuscasMs ?? 30_000,
  });
}

function semAssinatura(cabecalho: Record<string, unknown>, corpo: Record<string, unknown>) {
  const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
  return `${b64(cabecalho)}.${b64(corpo)}.`;
}

const corpoValido = () => ({
  sub: usuario,
  session_id: sessao,
  role: 'authenticated',
  iss: emissor,
  aud: 'authenticated',
  iat: agora - 60,
  exp: agora + 840,
});

describe('verificador local do token de acesso', () => {
  it('aceita token ES256 do emissor e devolve usuário, sessão e exp', async () => {
    const jwks = servidorJwks(() => [publicaPrincipal]);
    const verificar = verificador(jwks.buscar);
    await expect(verificar(await assinar())).resolves.toEqual({
      estado: 'valido',
      usuarioId: usuario,
      sessionId: sessao,
      expiraEm: agora + 840,
    });
    // Segundo pedido usa o JWKS em memória: o objetivo é zero ida à rede por pedido.
    await verificar(await assinar());
    expect(jwks.chamadas).toEqual([`${emissor}/.well-known/jwks.json`]);
  });

  it('separa vencido (autêntico) de inválido', async () => {
    const verificar = verificador(servidorJwks(() => [publicaPrincipal]).buscar);
    const vencido = await assinar({}, { iat: agora - 1000, exp: agora - 100 });
    await expect(verificar(vencido)).resolves.toEqual({
      estado: 'expirado',
      usuarioId: usuario,
      sessionId: sessao,
    });
  });

  it('a menos de 120 s do exp conta como vencido (o SDK giraria o refresh na RPC)', async () => {
    const verificar = verificador(servidorJwks(() => [publicaPrincipal]).buscar);
    const quase = await assinar({}, { iat: agora - 840, exp: agora + 60 });
    await expect(verificar(quase)).resolves.toMatchObject({ estado: 'expirado' });
    const folga = await assinar({}, { iat: agora - 750, exp: agora + 150 });
    await expect(verificar(folga)).resolves.toMatchObject({ estado: 'valido' });
  });

  it('recusa assinatura de outra chave com o mesmo kid', async () => {
    const verificar = verificador(servidorJwks(() => [publicaPrincipal]).buscar);
    const forjado = await assinar({}, { chave: outra.privateKey, kid: 'kid-a' });
    await expect(verificar(forjado)).resolves.toEqual({ estado: 'invalido' });
  });

  it('recusa vencido forjado como inválido, não como vencido', async () => {
    const verificar = verificador(servidorJwks(() => [publicaPrincipal]).buscar);
    const forjado = await assinar(
      {},
      { chave: outra.privateKey, kid: 'kid-a', iat: agora - 1000, exp: agora - 100 },
    );
    await expect(verificar(forjado)).resolves.toEqual({ estado: 'invalido' });
  });

  it('recusa alg none e HS256 sem ir ao JWKS', async () => {
    const jwks = servidorJwks(() => [publicaPrincipal]);
    const verificar = verificador(jwks.buscar);
    await expect(
      verificar(semAssinatura({ alg: 'none', typ: 'JWT' }, corpoValido())),
    ).resolves.toEqual({ estado: 'invalido' });
    const hs = await new SignJWT(corpoValido())
      .setProtectedHeader({ alg: 'HS256', kid: 'kid-a' })
      .sign(new TextEncoder().encode('segredo-de-teste-com-32-bytes-ok!!'));
    await expect(verificar(hs)).resolves.toEqual({ estado: 'invalido' });
    expect(jwks.chamadas).toHaveLength(0);
  });

  it('recusa chave embutida no cabeçalho (jwk/jku) e cabeçalho sem kid', async () => {
    const jwks = servidorJwks(() => [publicaPrincipal]);
    const verificar = verificador(jwks.buscar);
    const embutida = await new SignJWT(corpoValido())
      .setProtectedHeader({ alg: 'ES256', kid: 'kid-a', jwk: publicaOutra })
      .sign(outra.privateKey);
    await expect(verificar(embutida)).resolves.toEqual({ estado: 'invalido' });
    const semKid = await new SignJWT(corpoValido())
      .setProtectedHeader({ alg: 'ES256' })
      .sign(principal.privateKey);
    await expect(verificar(semKid)).resolves.toEqual({ estado: 'invalido' });
    await expect(verificar('nao.e.jwt')).resolves.toEqual({ estado: 'invalido' });
    await expect(verificar('')).resolves.toEqual({ estado: 'invalido' });
    expect(jwks.chamadas).toHaveLength(0);
  });

  it('kid desconhecido busca o JWKS uma vez e respeita a espera entre buscas', async () => {
    const jwks = servidorJwks(() => [publicaPrincipal]);
    const verificar = verificador(jwks.buscar);
    await verificar(await assinar());
    const desconhecido = await assinar({}, { chave: outra.privateKey, kid: 'kid-b' });
    await expect(verificar(desconhecido)).resolves.toEqual({ estado: 'invalido' });
    await expect(verificar(desconhecido)).resolves.toEqual({ estado: 'invalido' });
    // 1ª carga; o kid desconhecido não força nova busca dentro da espera de 30 s.
    expect(jwks.chamadas).toHaveLength(1);
  });

  it('aceita chave nova publicada na rotação (com a antiga ainda no JWKS)', async () => {
    let publicadas = [publicaPrincipal];
    const jwks = servidorJwks(() => publicadas);
    const verificar = verificador(jwks.buscar, { esperaEntreBuscasMs: 0 });
    await expect(verificar(await assinar())).resolves.toMatchObject({ estado: 'valido' });
    publicadas = [publicaPrincipal, publicaOutra];
    const daNova = await assinar({}, { chave: outra.privateKey, kid: 'kid-b' });
    await expect(verificar(daNova)).resolves.toMatchObject({ estado: 'valido' });
    await expect(verificar(await assinar())).resolves.toMatchObject({ estado: 'valido' });
    expect(jwks.chamadas).toHaveLength(2);
  });

  it.each([
    ['emissor', { iss: 'https://outro.supabase.co/auth/v1' }],
    ['audiência', { aud: 'outra' }],
    ['papel anon', { role: 'anon' }],
    ['papel service_role', { role: 'service_role' }],
    ['anônimo', { is_anonymous: true }],
    ['sub fora do formato', { sub: 'nao-uuid' }],
    ['session_id ausente', { session_id: undefined }],
    ['session_id fora do formato', { session_id: '123' }],
  ])('recusa %s errado', async (_, claims) => {
    const verificar = verificador(servidorJwks(() => [publicaPrincipal]).buscar);
    const corpo = { ...corpoValido(), ...claims };
    const token = await new SignJWT(corpo)
      .setProtectedHeader({ alg: 'ES256', kid: 'kid-a' })
      .sign(principal.privateKey);
    await expect(verificar(token)).resolves.toEqual({ estado: 'invalido' });
  });

  it('recusa token de vida longa (exp − iat acima do teto)', async () => {
    const verificar = verificador(servidorJwks(() => [publicaPrincipal]).buscar);
    const longo = await assinar({}, { iat: agora - 60, exp: agora + 86_400 });
    await expect(verificar(longo)).resolves.toEqual({ estado: 'invalido' });
  });

  it('falha fechada como indisponível quando o JWKS não responde ou erra', async () => {
    for (const falha of ['falha', 500] as const) {
      const verificar = verificador(servidorJwks(() => falha).buscar);
      await expect(verificar(await assinar())).resolves.toEqual({ estado: 'indisponivel' });
    }
  });

  it('recusa configuração insegura', () => {
    expect(() =>
      criarVerificadorTokenAcesso({ supabaseUrl: new URL('http://projeto.supabase.co') }),
    ).toThrow(TypeError);
    expect(() =>
      criarVerificadorTokenAcesso({
        supabaseUrl: projeto,
        algoritmos: ['HS256' as unknown as 'ES256'],
      }),
    ).toThrow(TypeError);
  });
});
