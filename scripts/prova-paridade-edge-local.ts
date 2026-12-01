/** Paridade de resposta entre a função Netlify (Node) e a Edge Function (Deno), na pilha local.
 *
 * Os dois lados executam a MESMA composição contra o MESMO Supabase local (Auth, PostgREST e
 * banco com o esquema de produção e fixture fictícia). O lado antigo é o módulo de
 * `netlify/functions/<rota>.ts` chamado neste processo Node; o lado novo é a Edge Function
 * servida por Deno, chamada por HTTP com `x-nf-sign` assinado como o rewrite da Netlify assina.
 *
 * Compara status, corpo (com `request_id` normalizado) e os cabeçalhos da rota. Mostra só as
 * falhas; sai com 1 se houver alguma. Nenhuma credencial é impressa.
 *
 * Uso: node --experimental-strip-types scripts/prova-paridade-edge-local.ts <lote> [fase]
 * Ambiente: FFCM_SUPABASE_URL, FFCM_SUPABASE_ANON_KEY, FFCM_APP_ORIGIN, FFCM_AUTH_ATIVADO (lado
 * Node), FFCM_PROVA_EDGE_BASE (origem do Deno), FFCM_PROXY_ASSINATURA (o mesmo do Deno) e
 * FFCM_PROVA_JWT_SECRET (segredo JWT da pilha LOCAL, nunca o de um projeto remoto). */

import { createHmac, randomUUID } from 'node:crypto';
import { createServerClient } from '@supabase/ssr';

type Caso = Readonly<{
  nome: string;
  caminho: string;
  metodo?: string;
  pessoa?: number | 'jwt_forjado' | 'jwt_expirado' | 'cookie_torto';
  cabecalhos?: Readonly<Record<string, string>>;
  /** Status que os dois lados precisam devolver. Paridade sem expectativa esconderia dois
   * lados errados do mesmo jeito. */
  esperado: number;
}>;

type Lote = Readonly<{
  funcao: string;
  modulo: string;
  casos: Readonly<Record<string, readonly Caso[]>>;
}>;

const pessoa = (n: number) => `10000000-0000-4000-8000-00000000000${n}`;
const sessao = (n: number) => `20000000-0000-4000-8000-00000000000${n}`;

const lotes: Readonly<Record<string, Lote>> = {
  sessao: {
    funcao: 'auth',
    modulo: '../netlify/functions/auth.ts',
    casos: {
      vigente: [
        { nome: 'administrador vigente', caminho: '/api/sessao', pessoa: 1, esperado: 200 },
        { nome: 'profissional vigente', caminho: '/api/sessao', pessoa: 2, esperado: 200 },
        {
          nome: 'x-sessao da própria sessão',
          caminho: '/api/sessao',
          pessoa: 1,
          cabecalhos: { 'x-sessao': sessao(1) },
          esperado: 200,
        },
        { nome: 'sem cookie', caminho: '/api/sessao', esperado: 401 },
        {
          nome: 'cookie malformado',
          caminho: '/api/sessao',
          pessoa: 'cookie_torto',
          esperado: 401,
        },
        {
          nome: 'JWT de outro emissor',
          caminho: '/api/sessao',
          pessoa: 'jwt_forjado',
          esperado: 401,
        },
        { nome: 'JWT expirado', caminho: '/api/sessao', pessoa: 'jwt_expirado', esperado: 401 },
        { nome: 'sem concessão', caminho: '/api/sessao', pessoa: 3, esperado: 401 },
        { nome: 'sessão encerrada no banco', caminho: '/api/sessao', pessoa: 4, esperado: 401 },
        { nome: 'usuário inativo', caminho: '/api/sessao', pessoa: 5, esperado: 401 },
        {
          nome: 'x-sessao de outra pessoa',
          caminho: '/api/sessao',
          pessoa: 1,
          cabecalhos: { 'x-sessao': sessao(2) },
          esperado: 401,
        },
        {
          nome: 'método não previsto',
          caminho: '/api/sessao',
          metodo: 'POST',
          pessoa: 1,
          esperado: 422,
        },
        { nome: 'consulta na URL', caminho: '/api/sessao?x=1', pessoa: 1, esperado: 422 },
      ],
      // Depois de revogar no Auth a sessão da pessoa 2 (efeito imediato, sem esperar o JWT expirar).
      revogada: [
        { nome: 'sessão revogada no Auth', caminho: '/api/sessao', pessoa: 2, esperado: 401 },
        { nome: 'outra pessoa segue vigente', caminho: '/api/sessao', pessoa: 1, esperado: 200 },
      ],
      // Com FFCM_AUTH_ATIVADO desligado nos dois lados.
      desligada: [
        { nome: 'interruptor desligado', caminho: '/api/sessao', pessoa: 1, esperado: 503 },
      ],
    },
  },
};

const [nomeLote = '', fase = 'vigente'] = process.argv.slice(2);
const lote = lotes[nomeLote];
const casos = lote?.casos[fase];
const exigir = (nome: string) => {
  const valor = process.env[nome];
  if (!valor) {
    console.error(`${nome} é obrigatória.`);
    process.exit(2);
  }
  return valor;
};
if (!lote || !casos) {
  console.error(`Lote/fase desconhecidos. Lotes: ${Object.keys(lotes).join(', ')}.`);
  process.exit(2);
}
const supabaseUrl = exigir('FFCM_SUPABASE_URL');
const anon = exigir('FFCM_SUPABASE_ANON_KEY');
const edgeBase = exigir('FFCM_PROVA_EDGE_BASE');
const assinatura = exigir('FFCM_PROXY_ASSINATURA');
const segredoJwt = exigir('FFCM_PROVA_JWT_SECRET');
for (const local of [supabaseUrl, edgeBase])
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(local)) {
    console.error('A prova só roda contra a pilha local.');
    process.exit(2);
  }

const b64 = (valor: Buffer | string) => Buffer.from(valor).toString('base64url');
function jws(carga: Record<string, unknown>, segredo: string): string {
  const corpo = `${b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64(JSON.stringify(carga))}`;
  return `${corpo}.${b64(createHmac('sha256', segredo).update(corpo).digest())}`;
}

function jwtDaPessoa(n: number, opcoes: { segredo?: string; exp?: number } = {}): string {
  const agora = Math.floor(Date.now() / 1000);
  return jws(
    {
      aud: 'authenticated',
      role: 'authenticated',
      iss: `${supabaseUrl}/auth/v1`,
      sub: pessoa(n),
      session_id: sessao(n),
      email: `pessoa-ficticia-${n}@example.test`,
      aal: 'aal1',
      amr: [{ method: 'oauth', timestamp: agora - 60 }],
      iat: agora - 60,
      exp: opcoes.exp ?? agora + 600,
    },
    opcoes.segredo ?? segredoJwt,
  );
}

/** Cookie no formato que o próprio `@supabase/ssr` grava: o SDK escreve, ninguém imita. */
async function cookieDe(token: string): Promise<string> {
  const gravados = new Map<string, string>();
  const cliente = createServerClient(supabaseUrl, anon, {
    cookies: {
      getAll: () => [],
      setAll: (cookies) => {
        for (const { name, value } of cookies) gravados.set(name, value);
      },
    },
  });
  // `setSession` valida o token no Auth antes de gravar; para o JWT negativo, grava direto.
  const { error } = await cliente.auth.setSession({ access_token: token, refresh_token: 'x' });
  if (error || gravados.size === 0) {
    const nomeCookie = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`;
    const sessaoCrua = {
      access_token: token,
      refresh_token: 'x',
      token_type: 'bearer',
      expires_in: 600,
      expires_at: Math.floor(Date.now() / 1000) + 600,
      user: { id: pessoa(1) },
    };
    gravados.set(nomeCookie, `base64-${b64(JSON.stringify(sessaoCrua))}`);
  }
  return [...gravados].map(([nome, valor]) => `${nome}=${valor}`).join('; ');
}

async function cabecalhosDoCaso(caso: Caso): Promise<Record<string, string>> {
  const cabecalhos: Record<string, string> = { ...caso.cabecalhos };
  const p = caso.pessoa;
  if (typeof p === 'number') cabecalhos.cookie = await cookieDe(jwtDaPessoa(p));
  else if (p === 'jwt_forjado')
    cabecalhos.cookie = await cookieDe(
      jwtDaPessoa(1, { segredo: 'segredo-ficticio-de-outro-emissor-32c' }),
    );
  else if (p === 'jwt_expirado')
    cabecalhos.cookie = await cookieDe(jwtDaPessoa(1, { exp: Math.floor(Date.now() / 1000) - 60 }));
  else if (p === 'cookie_torto')
    cabecalhos.cookie = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token=base64-%%%`;
  return cabecalhos;
}

const cabecalhosDaRota = [
  'cache-control',
  'content-type',
  'referrer-policy',
  'x-content-type-options',
];
const normalizar = (corpo: string) =>
  corpo.replace(/"request_id":"[0-9a-f-]{36}"/g, '"request_id":"X"');

const { default: antiga } = (await import(lote.modulo)) as {
  default: (request: Request) => Promise<Response>;
};
const assinaturaNetlify = () =>
  jws(
    { iss: 'netlify', exp: Math.floor(Date.now() / 1000) + 60, deploy_context: 'local' },
    assinatura,
  );

const falhas: unknown[] = [];
for (const caso of casos) {
  const cabecalhos = await cabecalhosDoCaso(caso);
  const metodo = caso.metodo ?? 'GET';
  const velha = await antiga(
    new Request(`http://localhost:5173${caso.caminho}`, { method: metodo, headers: cabecalhos }),
  );
  const nova = await fetch(`${edgeBase}/${lote.funcao}${caso.caminho}`, {
    method: metodo,
    headers: { ...cabecalhos, 'x-nf-sign': assinaturaNetlify() },
  });
  const [corpoVelho, corpoNovo] = [normalizar(await velha.text()), normalizar(await nova.text())];
  const divergencias: string[] = [];
  if (velha.status !== caso.esperado || nova.status !== caso.esperado)
    divergencias.push(`status ${velha.status}/${nova.status}, esperado ${caso.esperado}`);
  if (corpoVelho !== corpoNovo) divergencias.push('corpo');
  for (const nome of cabecalhosDaRota)
    if (velha.headers.get(nome) !== nova.headers.get(nome)) divergencias.push(`cabeçalho ${nome}`);
  // A leitura de sessão nunca publica cookie, nos dois lados.
  if (velha.headers.has('set-cookie') || nova.headers.has('set-cookie'))
    divergencias.push('set-cookie');
  if (divergencias.length > 0)
    falhas.push({
      caso: caso.nome,
      divergencias,
      antiga: corpoVelho.slice(0, 160),
      nova: corpoNovo.slice(0, 160),
    });
}

console.log(
  JSON.stringify(
    { lote: nomeLote, fase, casos: casos.length, falhas, execucao: randomUUID() },
    null,
    1,
  ),
);
process.exit(falhas.length === 0 ? 0 : 1);
