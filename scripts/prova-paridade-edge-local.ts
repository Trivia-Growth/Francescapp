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
 * Uso: node --experimental-strip-types scripts/prova-paridade-edge-local.ts \
 *        scripts/paridade-edge/<lote>.ts [fase]
 * Casos e fixture de cada lote ficam em `scripts/paridade-edge/<lote>.{ts,sql}`, um arquivo por
 * frente; a pilha local sobe com `scripts/local/pilha-edge-local.sh`.
 * Ambiente: FFCM_SUPABASE_URL, FFCM_SUPABASE_ANON_KEY, FFCM_APP_ORIGIN, FFCM_AUTH_ATIVADO (lado
 * Node), FFCM_PROVA_EDGE_BASE (origem do Deno), FFCM_PROXY_ASSINATURA_MESTRA (mestre local) e
 * FFCM_PROVA_JWT_SECRET (segredo JWT da pilha LOCAL, nunca o de um projeto remoto). */

import { createHmac, randomUUID } from 'node:crypto';
import { createServerClient } from '@supabase/ssr';

import { tabelaEncaminhamentoApi } from '../netlify/functions/_shared/encaminhamento-api.ts';
import { derivarSegredoDaRegra } from '../supabase/functions/_shared/edge/assinatura-proxy.ts';
import { casarCaminho } from '../supabase/functions/_shared/edge/caminho-edge.ts';
import { type Caso, type Lote, pessoa, sessao } from './paridade-edge/tipos.ts';

const [arquivoLote = '', fase = 'vigente'] = process.argv.slice(2);
const nomeLote = arquivoLote.replace(/^.*\//, '').replace(/\.ts$/, '');
const lote = arquivoLote
  ? ((await import(new URL(arquivoLote, `file://${process.cwd()}/`).href)) as { lote?: Lote }).lote
  : undefined;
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
  console.error('Uso: <scripts/paridade-edge/<lote>.ts> <fase>; lote ou fase desconhecidos.');
  process.exit(2);
}
const supabaseUrl = exigir('FFCM_SUPABASE_URL');
const anon = exigir('FFCM_SUPABASE_ANON_KEY');
const edgeBase = exigir('FFCM_PROVA_EDGE_BASE');
const assinaturaMestra = exigir('FFCM_PROXY_ASSINATURA_MESTRA');
const segredoJwt = exigir('FFCM_PROVA_JWT_SECRET');
const origem = new URL(exigir('FFCM_APP_ORIGIN')).origin;
for (const local of [supabaseUrl, edgeBase, origem])
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(local)) {
    console.error('A prova só roda contra a pilha local.');
    process.exit(2);
  }

const b64 = (valor: Buffer | string) => Buffer.from(valor).toString('base64url');
function jws(carga: Record<string, unknown>, segredo: string): string {
  const corpo = `${b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64(JSON.stringify(carga))}`;
  return `${corpo}.${b64(createHmac('sha256', segredo).update(corpo).digest())}`;
}

function jwtDaPessoa(
  n: number,
  opcoes: { segredo?: string; exp?: number; metodoAuth?: Caso['metodoAuth'] } = {},
): string {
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
      amr: [{ method: opcoes.metodoAuth ?? 'oauth', timestamp: agora - 60 }],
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
  if (typeof p === 'number')
    cabecalhos.cookie = await cookieDe(jwtDaPessoa(p, { metodoAuth: caso.metodoAuth }));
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

const { default: antiga } = (await import(
  new URL(lote.modulo, `file://${process.cwd()}/`).href
)) as {
  default: (request: Request) => Promise<Response>;
};
const padroes = tabelaEncaminhamentoApi
  .filter((rota) => rota.funcao === lote.funcao)
  .map((rota) => rota.padrao);

const falhas: unknown[] = [];
for (const caso of casos) {
  const cabecalhos = await cabecalhosDoCaso(caso);
  const metodo = caso.metodo ?? 'GET';
  const urlLegada = new URL(`${origem}${caso.caminho}`);
  const velha = await antiga(
    new Request(urlLegada, {
      method: metodo,
      headers: cabecalhos,
      ...(caso.corpo === undefined ? {} : { body: caso.corpo }),
    }),
  );
  const regra = casarCaminho(padroes, urlLegada.pathname);
  const cabecalhosEdge = new Headers(cabecalhos);
  if (regra !== null) {
    const chave = await derivarSegredoDaRegra(assinaturaMestra, lote.funcao, regra.padrao);
    const carga = {
      iss: 'netlify',
      exp: Math.floor(Date.now() / 1000) + 60,
      deploy_context: 'production',
      site_url: origem,
    };
    cabecalhosEdge.set('x-nf-sign', jws(carga, chave));
  }
  const nova = await fetch(`${edgeBase}/${lote.funcao}${caso.caminho}`, {
    method: metodo,
    headers: cabecalhosEdge,
    ...(caso.corpo === undefined ? {} : { body: caso.corpo }),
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
