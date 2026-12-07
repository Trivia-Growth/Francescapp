/* Servidor local de uma origem só para a N3 (E2E conectado): emula o que a Netlify faz em produção.
 *
 * - `/api/*` segue `tabelaEncaminhamentoApi`: caminho em `edge` vai ao Deno da pilha local
 *   (`pilha-edge-local.sh servir <funcao>`) com `x-nf-sign` assinado como o rewrite da Netlify
 *   assina (`deploy_context: production`); caminho em `netlify` chama o handler de
 *   `netlify/functions/<arquivo>.ts` direto, casado pelo `config.path`, como a Netlify casa.
 * - O resto é o build `web/dist`, como a Netlify publica (o Vite em modo dev não reproduz a
 *   restauração de sessão do build; medido em 01/12/2026).
 *
 * Uma origem só, porque o nome do cookie do Supabase deriva do host de FFCM_SUPABASE_URL e a
 * composição de Auth confere a origem com FFCM_APP_ORIGIN. Sem rede externa: com
 * FFCM_INTEGRACOES_SIMULADAS=1, o `fetch` do processo passa por `integracoes-simuladas.ts` e
 * qualquer host fora de 127.0.0.1/localhost que não esteja simulado falha.
 *
 * Uso: node --experimental-strip-types scripts/local/servidor-local.ts   (variáveis da pilha
 * no ambiente; ver `pnpm run pilha:servir`). Porta: FFCM_SERVIDOR_LOCAL_PORTA (padrão 55427). */

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import {
  createServer as criarServidorHttp,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import { createServer as criarServidorHttps } from 'node:https';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  funcaoPublicada,
  tabelaEncaminhamentoApi,
} from '../../netlify/functions/_shared/encaminhamento-api.ts';
import {
  cabecalhoAssinaturaProxy,
  derivarSegredoDoPrefixo,
  prefixoDaAssinatura,
  variavelAssinaturaProxy,
} from '../../supabase/functions/_shared/edge/assinatura-proxy.ts';
import { assinarComoNetlify } from '../../supabase/functions/_shared/edge/assinatura-proxy.teste-apoio.ts';

type Handler = (request: Request) => Promise<Response> | Response;
type RotaNetlify = { padroes: RegExp[]; exclusoes: RegExp[]; arquivo: string; handler?: Handler };

/** `/api/x/:id` → expressão exata. `:parametro` casa um segmento, como na Netlify. (Sem
 * URLPattern: não existe no Node 22, alvo do projeto.) */
const casador = (padrao: string) =>
  new RegExp(
    `^${padrao.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/:[a-z][a-z0-9_]*/gi, '[^/]+')}$`,
  );

const raiz = fileURLToPath(new URL('../..', import.meta.url));
const porta = Number(process.env.FFCM_SERVIDOR_LOCAL_PORTA ?? 55427);
// A prova OAuth usa HTTPS porque o redirect_uri da agenda exige HTTPS.
const https = process.env.FFCM_APP_ORIGIN === `https://localhost:${porta}`;
const origem = `${https ? 'https' : 'http'}://localhost:${porta}`;
const edgeBase = process.env.FFCM_PROVA_EDGE_BASE ?? 'http://127.0.0.1:55426';
// Chave mestra local: o segredo de cada regra é derivado dela, como a CDN assina por regra.
const segredoProxy = process.env[variavelAssinaturaProxy];

if (process.env.FFCM_APP_ORIGIN !== origem) {
  throw new Error(`FFCM_APP_ORIGIN precisa ser ${origem} (a origem servida aqui).`);
}
for (const [nome, valor] of Object.entries(process.env)) {
  if (/supabase\.co(m)?\b/.test(valor ?? ''))
    throw new Error(`${nome} aponta para fora da máquina.`);
}
if (process.env.FFCM_INTEGRACOES_SIMULADAS === '1') {
  await import('./integracoes-simuladas.ts');
}
// Stub das integrações no mesmo processo, no endereço que o Deno da Edge também recebe
// (pilha.sh servir). Sem a variável, integracao-url.ts recusa as integrações (contraprova).
const stubUrl = process.env.FFCM_INTEGRACOES_STUB_URL;
if (stubUrl) {
  const { iniciarStubIntegracoes } = await import('./stub-integracoes.ts');
  await iniciarStubIntegracoes({
    porta: Number(new URL(stubUrl).port),
    sub: process.env.FFCM_STUB_GOOGLE_SUB,
    dominio: process.env.FFCM_STUB_GOOGLE_DOMINIO,
  });
}

// FFCM_LOCAL_EDGE (padrões separados por vírgula) encaminha à Edge caminhos que a tabela ainda
// deixa na Netlify: é assim que um lote é provado de ponta a ponta antes do corte.
const forcados = new Set((process.env.FFCM_LOCAL_EDGE ?? '').split(',').filter(Boolean));
for (const padrao of forcados) {
  if (!tabelaEncaminhamentoApi.some((rota) => rota.padrao === padrao)) {
    throw new Error(`FFCM_LOCAL_EDGE: ${padrao} não está em tabelaEncaminhamentoApi.`);
  }
}
const rotasEdge = tabelaEncaminhamentoApi
  .filter((rota) => rota.destino !== 'netlify' || forcados.has(rota.padrao))
  .map((rota) => ({ ...rota, casa: casador(rota.padrao) }));

const rotasNetlify: RotaNetlify[] = [];
for (const nome of readdirSync(`${raiz}/netlify/functions`)) {
  if (!nome.endsWith('.ts') || nome.includes('.test.')) continue;
  const arquivo = `${raiz}/netlify/functions/${nome}`;
  const modulo = await import(pathToFileURL(arquivo).href);
  const caminhos = [modulo.config?.path ?? []].flat() as string[];
  if (caminhos.length === 0) continue;
  const exclusoes = [modulo.config?.excludedPath ?? []].flat() as string[];
  rotasNetlify.push({
    padroes: caminhos.map(casador),
    exclusoes: exclusoes.map(casador),
    arquivo: nome,
    handler: modulo.default,
  });
}

async function paraRequest(req: IncomingMessage): Promise<Request> {
  const partes: Buffer[] = [];
  for await (const parte of req) partes.push(parte as Buffer);
  const corpo = partes.length > 0 ? Buffer.concat(partes) : undefined;
  const headers = new Headers();
  for (const [nome, valor] of Object.entries(req.headers)) {
    if (valor !== undefined) headers.set(nome, Array.isArray(valor) ? valor.join(', ') : valor);
  }
  return new Request(`${origem}${req.url}`, {
    method: req.method,
    headers,
    body: req.method === 'GET' || req.method === 'HEAD' ? undefined : corpo,
  });
}

async function responder(res: ServerResponse, resposta: Response): Promise<void> {
  const cabecalhos: Record<string, string | string[]> = {};
  resposta.headers.forEach((valor, nome) => {
    if (nome !== 'set-cookie') cabecalhos[nome] = valor;
  });
  const cookies = resposta.headers.getSetCookie();
  if (cookies.length > 0) cabecalhos['set-cookie'] = cookies;
  res.writeHead(resposta.status, cabecalhos);
  res.end(Buffer.from(await resposta.arrayBuffer()));
}

/** Atende `/api/*` como a Netlify: rewrite assinado para a Edge ou a função que declara o caminho. */
export async function atenderApi(request: Request): Promise<Response> {
  const { pathname, search } = new URL(request.url);
  const edge = rotasEdge.find((rota) => rota.casa.test(pathname));
  if (edge) {
    if (!segredoProxy)
      throw new Error(`${variavelAssinaturaProxy} ausente: rode com o ambiente da pilha.`);
    const headers = new Headers(request.headers);
    headers.set(
      cabecalhoAssinaturaProxy,
      await assinarComoNetlify(
        { site_url: origem },
        // A chave da regra por prefixo, a mesma que o `netlify.toml` gerado nomeia.
        {
          segredo: await derivarSegredoDoPrefixo(
            segredoProxy,
            funcaoPublicada(edge),
            prefixoDaAssinatura(edge.padrao),
          ),
        },
      ),
    );
    headers.set('x-region', 'sa-east-1');
    return fetch(`${edgeBase}/${funcaoPublicada(edge)}${pathname}${search}`, {
      method: request.method,
      headers,
      body: request.body,
      redirect: 'manual',
      // @ts-expect-error: o Node exige duplex para corpo em stream.
      duplex: 'half',
    });
  }
  const netlify = rotasNetlify.find(
    (rota) =>
      rota.padroes.some((p) => p.test(pathname)) && !rota.exclusoes.some((p) => p.test(pathname)),
  );
  if (netlify?.handler) return netlify.handler(request);
  return new Response('{"erro":"nao_encontrado"}', { status: 404 });
}

const dist = join(raiz, 'web', 'dist');
if (!existsSync(`${dist}/index.html`)) {
  throw new Error('web/dist ausente: rode `pnpm run build:web` (a Netlify também serve o build).');
}
const tipos: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

/** Arquivo do build, como a Netlify publica `web/dist`; caminho desconhecido volta ao
 * `index.html` (aplicação de página única). Nunca sai de `web/dist`. */
function servirArquivo(caminhoUrl: string, res: ServerResponse): void {
  const pedido = normalize(decodeURIComponent(caminhoUrl.split('?')[0] ?? '/'));
  let arquivo = join(dist, pedido);
  if (arquivo.startsWith(dist) && existsSync(arquivo) && statSync(arquivo).isDirectory()) {
    arquivo = join(arquivo, 'index.html');
  }
  if (!arquivo.startsWith(dist) || !existsSync(arquivo) || statSync(arquivo).isDirectory()) {
    arquivo = join(dist, 'index.html');
  }
  res.writeHead(200, { 'content-type': tipos[extname(arquivo)] ?? 'application/octet-stream' });
  res.end(readFileSync(arquivo));
}

function opcoesTls() {
  const pastaTls =
    process.env.FFCM_SERVIDOR_LOCAL_TLS ??
    join(process.env.HOME ?? raiz, '.cache', 'ffcm-servidor-local');
  if (!existsSync(join(pastaTls, 'cert.pem'))) {
    mkdirSync(pastaTls, { recursive: true, mode: 0o700 });
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '30',
        '-subj',
        '/CN=localhost',
        '-addext',
        'subjectAltName=DNS:localhost,IP:127.0.0.1',
        '-keyout',
        join(pastaTls, 'key.pem'),
        '-out',
        join(pastaTls, 'cert.pem'),
      ],
      { stdio: 'ignore' },
    );
  }
  return {
    key: readFileSync(join(pastaTls, 'key.pem')),
    cert: readFileSync(join(pastaTls, 'cert.pem')),
  };
}

const servidor = https ? criarServidorHttps(opcoesTls()) : criarServidorHttp();
servidor
  .on('request', async (req: IncomingMessage, res: ServerResponse) => {
    try {
      if (req.url?.startsWith('/api/')) {
        await responder(res, await atenderApi(await paraRequest(req)));
        return;
      }
      servirArquivo(req.url ?? '/', res);
    } catch (erro) {
      console.error('servidor-local:', erro instanceof Error ? erro.message : erro);
      if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' });
      res.end('{"erro":"servidor_local"}');
    }
  })
  .listen(porta, '127.0.0.1', () => {
    console.log(
      `servidor-local: ${origem} — ${rotasEdge.length} caminho(s) na Edge, ${rotasNetlify.length} função(ões) Netlify${stubUrl ? `, stub de integrações em ${stubUrl}` : ', sem stub (integrações recusadas)'}.`,
    );
  });
