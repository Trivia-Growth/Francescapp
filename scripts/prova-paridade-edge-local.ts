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

import { randomUUID } from 'node:crypto';

import { tabelaEncaminhamentoApi } from '../netlify/functions/_shared/encaminhamento-api.ts';
import { criarErroPublicoSemCampos } from '../packages/contracts/src/erros.ts';
import { derivarSegredoDaRegra } from '../supabase/functions/_shared/edge/assinatura-proxy.ts';
import { casarCaminho } from '../supabase/functions/_shared/edge/caminho-edge.ts';
import {
  cookiesDaSessao,
  jws,
  jwtDaPessoa as jwtDaPessoaLocal,
  nomeCookieSessao,
} from './paridade-edge/sessao-ficticia.ts';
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

const jwtDaPessoa = (
  n: number,
  opcoes: { segredo?: string; exp?: number; metodoAuth?: Caso['metodoAuth'] } = {},
) => jwtDaPessoaLocal(supabaseUrl, segredoJwt, n, opcoes);
async function cookieDe(token: string): Promise<string> {
  const gravados = await cookiesDaSessao(supabaseUrl, anon, token);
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
  else if (p === 'cookie_torto') cabecalhos.cookie = `${nomeCookieSessao(supabaseUrl)}=base64-%%%`;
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
const funcao = lote.funcao;

async function preparar(caso: Caso) {
  const cabecalhos = await cabecalhosDoCaso(caso);
  const metodo = caso.metodo ?? 'GET';
  const urlLegada = new URL(`${origem}${caso.caminho}`);
  const regra = casarCaminho(padroes, urlLegada.pathname);
  return {
    caso,
    netlify: () =>
      antiga(
        new Request(urlLegada, {
          method: metodo,
          headers: cabecalhos,
          body: caso.corpoNetlify ?? caso.corpo,
        }),
      ),
    edge: async () => {
      const cabecalhosEdge = new Headers(cabecalhos);
      if (regra !== null) {
        const chave = await derivarSegredoDaRegra(assinaturaMestra, funcao, regra.padrao);
        const carga = {
          iss: 'netlify',
          exp: Math.floor(Date.now() / 1000) + 60,
          deploy_context: 'production',
          site_url: origem,
        };
        cabecalhosEdge.set('x-nf-sign', jws(carga, chave));
      }
      return fetch(`${edgeBase}/${funcao}${caso.caminho}`, {
        method: metodo,
        headers: cabecalhosEdge,
        body: caso.corpo,
      });
    },
  };
}

function estadoDaResposta(corpo: string): unknown {
  try {
    return (JSON.parse(corpo) as { dados?: { estado?: unknown } } | null)?.dados?.estado;
  } catch {
    return undefined;
  }
}

const preparados = [];
for (const caso of casos) preparados.push(await preparar(caso));
const respostasEdge: Response[] = [];
// Completa a sequência de escrita do Edge antes de iniciar a da Netlify. Na mesma barreira,
// tentar a segunda reserva antes de encerrar e reconhecer a primeira daria bloqueio legítimo.
if (casos.some((caso) => caso.corpoNetlify !== undefined)) {
  for (const preparado of preparados) respostasEdge.push(await preparado.edge());
}

const falhas: unknown[] = [];
for (const [indice, preparado] of preparados.entries()) {
  const { caso } = preparado;
  const velha = await preparado.netlify();
  const nova = respostasEdge[indice] ?? (await preparado.edge());
  const [corpoVelho, corpoNovo] = [normalizar(await velha.text()), normalizar(await nova.text())];
  const divergencias: string[] = [];
  if (velha.status !== caso.esperado || nova.status !== caso.esperado)
    divergencias.push(`status ${velha.status}/${nova.status}, esperado ${caso.esperado}`);
  if (corpoVelho !== corpoNovo) divergencias.push('corpo');
  if (caso.erroEsperado !== undefined) {
    const erro = JSON.stringify(criarErroPublicoSemCampos(caso.erroEsperado, 'X'));
    if (corpoVelho !== erro || corpoNovo !== erro) divergencias.push('envelope do erro esperado');
  }
  if (
    caso.estadoEsperado !== undefined &&
    (estadoDaResposta(corpoNovo) !== caso.estadoEsperado ||
      estadoDaResposta(corpoVelho) !== caso.estadoEsperado)
  ) {
    divergencias.push(`estado esperado ${caso.estadoEsperado}`);
  }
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
