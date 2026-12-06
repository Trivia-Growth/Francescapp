/**
 * Prova conectada do item 32 contra o GoTrue e o PostgREST da pilha local com ES256.
 *
 *   FFCM_PILHA_ES256=1 pnpm run pilha rodar sessao -- sh -c \
 *     'eval "$(scripts/local/pilha-edge-local.sh ambiente)" && node --experimental-strip-types scripts/prova-token-local.ts'
 *
 * Usuário fictício `@example.test`, criado e apagado aqui. Imprime só o resultado de cada
 * verificação; nunca imprime token.
 */
import { createHmac, randomUUID } from 'node:crypto';
import { criarVerificadorTokenAcesso } from '../supabase/functions/_shared/sessao/verificador-token-acesso.ts';

const url = new URL(process.env.FFCM_SUPABASE_URL ?? '');
const anon = process.env.FFCM_SUPABASE_ANON_KEY ?? '';
const servico = process.env.FFCM_PROVA_SERVICE_ROLE_KEY ?? '';
const segredoLegado = process.env.FFCM_PROVA_JWT_SECRET ?? '';
if (!/^(127\.0\.0\.1|localhost)$/.test(url.hostname) || !anon || !servico) {
  console.error('prova-token-local: exige a pilha local (127.0.0.1) e as chaves do ambiente.');
  process.exit(2);
}

let falhas = 0;
function conferir(nome: string, ok: boolean) {
  console.log(`${ok ? 'OK  ' : 'FALHA'} ${nome}`);
  if (!ok) falhas += 1;
}

async function auth(caminho: string, corpo: unknown, chave = anon, bearer = chave) {
  return fetch(new URL(`/auth/v1${caminho}`, url), {
    method: 'POST',
    headers: {
      apikey: chave,
      authorization: `Bearer ${bearer}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(corpo),
  });
}

const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
const partes = (t: string) => t.split('.') as [string, string, string];
const cabecalho = (t: string) => JSON.parse(Buffer.from(partes(t)[0], 'base64url').toString());
const corpo = (t: string) => JSON.parse(Buffer.from(partes(t)[1], 'base64url').toString());

const verificar = criarVerificadorTokenAcesso({ supabaseUrl: url, esperaEntreBuscasMs: 0 });

const jwks = await (await fetch(new URL('/auth/v1/.well-known/jwks.json', url))).json();
conferir(
  'JWKS local publica chave ES256 (pilha com FFCM_PILHA_ES256=1)',
  Array.isArray(jwks.keys) && jwks.keys.some((k: { alg?: string }) => k.alg === 'ES256'),
);

const email = `token-local-${randomUUID().slice(0, 8)}@example.test`;
const senha = `Prova-${randomUUID()}`;
const criado = await auth('/admin/users', { email, password: senha, email_confirm: true }, servico);
const usuario = (await criado.json()) as { id: string };
conferir('usuário fictício criado', criado.ok);

async function entrar() {
  const r = await auth('/token?grant_type=password', { email, password: senha });
  return (await r.json()) as { access_token: string; refresh_token: string };
}

try {
  const sessao = await entrar();
  conferir(
    'token emitido com alg ES256 e kid',
    cabecalho(sessao.access_token).alg === 'ES256' &&
      typeof cabecalho(sessao.access_token).kid === 'string',
  );
  const claims = corpo(sessao.access_token);
  const r1 = await verificar(sessao.access_token);
  conferir(
    `verificador aceita token real (iss ${claims.iss})`,
    r1.estado === 'valido' && r1.usuarioId === usuario.id && r1.sessionId === claims.session_id,
  );

  const [h, , s] = partes(sessao.access_token);
  const adulterado = `${h}.${b64({ ...claims, sub: randomUUID() })}.${s}`;
  conferir('corpo adulterado recusado', (await verificar(adulterado)).estado === 'invalido');

  if (segredoLegado) {
    const cab = b64({ alg: 'HS256', typ: 'JWT', kid: cabecalho(sessao.access_token).kid });
    const pl = b64(claims);
    const assinatura = createHmac('sha256', segredoLegado)
      .update(`${cab}.${pl}`)
      .digest('base64url');
    conferir(
      'token HS256 com o segredo legado recusado na Edge',
      (await verificar(`${cab}.${pl}.${assinatura}`)).estado === 'invalido',
    );
  }

  const chamarRest = (token: string) =>
    fetch(new URL('/rest/v1/rpc/consultar_sessao_pedido_nativa', url), {
      method: 'POST',
      headers: {
        apikey: anon,
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        'content-profile': 'api',
      },
      body: JSON.stringify({ p_request_id: randomUUID(), p_rota: 'GET /api/sessao' }),
    });
  const codigo = async (r: Response) => {
    try {
      return String(((await r.json()) as { code?: string }).code ?? 'sem-codigo');
    } catch {
      return 'sem-json';
    }
  };
  const rest = await chamarRest(sessao.access_token);
  const codigoRest = await codigo(rest);
  conferir(
    `PostgREST aceita o token ES256 (HTTP ${rest.status}, código ${codigoRest})`,
    rest.status !== 401 && !/^PGRST30/.test(codigoRest),
  );
  const restForjado = await chamarRest(adulterado);
  const codigoForjado = await codigo(restForjado);
  conferir(
    `PostgREST recusa o adulterado (HTTP ${restForjado.status}, código ${codigoForjado})`,
    restForjado.status === 401 && /^PGRST30/.test(codigoForjado),
  );

  const girado = await auth('/token?grant_type=refresh_token', {
    refresh_token: sessao.refresh_token,
  });
  const nova = (await girado.json()) as { access_token: string; refresh_token: string };
  const r2 = girado.ok ? await verificar(nova.access_token) : { estado: 'falha' };
  conferir(
    'refresh gera token novo da MESMA sessão, aceito pelo verificador',
    r2.estado === 'valido' && 'sessionId' in r2 && r2.sessionId === claims.session_id,
  );

  const saida = await auth('/logout?scope=local', {}, anon, nova.access_token);
  conferir('logout aceito', saida.status === 204);
  const depois = await auth('/token?grant_type=refresh_token', {
    refresh_token: nova.refresh_token,
  });
  conferir('refresh negado na hora depois do logout', depois.status >= 400 && depois.status < 500);
  conferir(
    'acesso antigo segue válido até o exp (só assinatura; o banco é quem nega)',
    (await verificar(nova.access_token)).estado === 'valido',
  );

  const outra = await entrar();
  const apagar = await fetch(new URL(`/auth/v1/admin/users/${usuario.id}`, url), {
    method: 'DELETE',
    headers: { apikey: servico, authorization: `Bearer ${servico}` },
  });
  conferir('conta apagada (revogação de conta)', apagar.ok);
  const aposConta = await auth('/token?grant_type=refresh_token', {
    refresh_token: outra.refresh_token,
  });
  conferir(
    'refresh negado depois da revogação da conta',
    aposConta.status >= 400 && aposConta.status < 500,
  );
} finally {
  await fetch(new URL(`/auth/v1/admin/users/${usuario.id}`, url), {
    method: 'DELETE',
    headers: { apikey: servico, authorization: `Bearer ${servico}` },
  }).catch(() => undefined);
}

console.log(falhas === 0 ? 'PROVA_TOKEN_LOCAL_OK' : `PROVA_TOKEN_LOCAL_FALHOU (${falhas})`);
process.exit(falhas === 0 ? 0 : 1);
