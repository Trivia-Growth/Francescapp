import { readdirSync, readFileSync } from 'node:fs';
import { exportJWK, generateKeyPair, type JWK, SignJWT } from 'jose';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { dominiosDaApi } from '../../../../supabase/functions/api/dominios.ts';
import { criarAgregadora } from '../../../../supabase/functions/_shared/edge/agregadora.ts';
import {
  cabecalhoAssinaturaProxy,
  variavelAssinaturaProxy,
} from '../../../../supabase/functions/_shared/edge/assinatura-proxy.ts';
import {
  assinarComoNetlify,
  origemFicticia,
  segredoProxyFicticio,
} from '../../../../supabase/functions/_shared/edge/assinatura-proxy.teste-apoio.ts';
import { esquecerConfiguracaoServidor } from '../configuracao-servidor.ts';
import { tabelaEncaminhamentoApi } from '../encaminhamento-api.ts';
import { criarRotaAgendaGoogle } from '../rota-agenda-google.ts';

/** Prova de paridade da autenticação por pedido (item 32, parte 1: ponto único).
 *
 * Cada padrão da tabela de encaminhamento atendido pela agregadora `api` (a mesma tabela da
 * prova de roteamento do #276) recebe, por método aceito, os mesmos cenários de credencial:
 * sem cookie, token recusado, Auth fora, sessão recusada ou de outra pessoa, sessão válida,
 * token renovado no pedido, origem divergente. Auth, PostgREST e a conexão do cofre são dublês
 * em memória (dados fictícios). Para cada pedido o retrato guarda o status, o código público,
 * as chaves do corpo, os cookies alterados, as chamadas de saída (rota do Auth, nome da RPC,
 * chaves do corpo e quais identidades fictícias ela carrega) e as etapas do Server-Timing (#275)
 * sem os milissegundos.
 *
 * O retrato em `__paridade__/autenticacao.txt` foi gerado sobre a `origin/main` ANTES da
 * consolidação. Mudança nele é mudança de comportamento: só regenerar (`vitest -u`) sobre a
 * `main` sem a refatoração, nunca para fazer a refatoração passar. */

vi.mock('../../../../supabase/functions/_shared/edge/conexao-supavisor.ts', () => ({
  criarConexaoSupavisor: () => conexaoCofreFicticia,
}));

const SUPABASE = 'https://projeto-ficticio.supabase.co';
const USUARIO = '00000000-0000-4000-8000-00000000a001';
const OUTRO_USUARIO = '00000000-0000-4000-8000-00000000a002';
const SESSAO = '00000000-0000-4000-8000-00000000b001';
const OUTRA_SESSAO = '00000000-0000-4000-8000-00000000b002';
const PARAMETRO = '00000000-0000-4000-8000-0000000000aa';
const rotulos: ReadonlyArray<[string, string]> = [
  [USUARIO, 'USUARIO'],
  [OUTRO_USUARIO, 'OUTRO_USUARIO'],
  [SESSAO, 'SESSAO'],
  [OUTRA_SESSAO, 'OUTRA_SESSAO'],
  [PARAMETRO, 'PARAMETRO'],
];

/** Todos os interruptores de serviço ligados: a leitura de configuração não decide o retrato. */
function interruptoresLigados() {
  const valores: Record<string, unknown> = {};
  const ambiente: Record<string, string> = {};
  for (const pasta of ['../../', '../../../../supabase/functions/']) {
    const raiz = new URL(pasta, import.meta.url);
    for (const arquivo of readdirSync(raiz, { recursive: true }) as string[]) {
      if (!arquivo.endsWith('.ts') || arquivo.endsWith('.test.ts')) continue;
      const texto = readFileSync(new URL(arquivo, raiz), 'utf8');
      for (const [, chave] of texto.matchAll(/'(ffcm\.[a-z_]+\.[a-z_]*ativ[oa]s?)'/g))
        if (chave) valores[chave] = { valor: true, tipo: 'booleano', versao: 1 };
      for (const [, nome] of texto.matchAll(/\b(FFCM_[A-Z_]+_ATIV(?:O|A|OS|AS|ADO))\b/g))
        if (nome) ambiente[nome] = 'true';
    }
  }
  return { valores, ambiente };
}
const interruptores = interruptoresLigados();
const configuracaoFicticia = interruptores.valores;

const fonte = Object.freeze({
  ...interruptores.ambiente,
  FFCM_COOKIE_SEALING_KEY: 'c2VsYWdlbS1maWN0aWNpYS1kZS10ZXN0ZS0zMi1ieXQ',
  FFCM_ALLOWED_ORIGINS: origemFicticia,
  FFCM_GOOGLE_OAUTH_CLIENT_ID: 'cliente-ficticio.apps.googleusercontent.com',
  FFCM_GOOGLE_WORKSPACE_DOMAIN: 'exemplo.invalid',
  [variavelAssinaturaProxy]: segredoProxyFicticio,
  FFCM_APP_ORIGIN: origemFicticia,
  FFCM_SUPABASE_URL: SUPABASE,
  FFCM_SUPABASE_ANON_KEY: 'chave-anon-ficticia',
  FFCM_SERVER_TIMING: 'cabecalho',
  FFCM_VAULT_CIFRA_KEY_ID: 'k1',
  FFCM_VAULT_ATESTADO_KEY_ID: 'a1',
  FFCM_VAULT_CIFRA_REFERENCIAS: 'k1=ffcmapp.cifra.k1',
  FFCM_VAULT_HMAC_REFERENCIA: 'ffcmapp.cifra.hmac',
  FFCM_VAULT_DB_HOST: '127.0.0.1',
  FFCM_VAULT_DB_PORT: '55425',
  FFCM_VAULT_DB_NAME: 'postgres',
  FFCM_VAULT_DB_USER: 'ffcmapp_vault_login',
  FFCM_VAULT_DB_PASSWORD: 'senha-ficticia',
});

/** Chaves determinísticas por referência: a cifra e o atestado reais rodam sobre elas. */
function chaveFicticia(referencia: string): Uint8Array {
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) bytes[i] = (referencia.charCodeAt(i % referencia.length) + i) & 255;
  return bytes;
}
const conexaoCofreFicticia = Object.freeze({
  options: Object.freeze({ connectionTimeoutMillis: 5_000, query_timeout: 15_000 }),
  async connect() {
    return {
      async query(sql: string, parametros?: string[]) {
        const referencia = parametros?.[0] ?? '';
        if (sql.includes('ler_chave_cifra_vault'))
          return { rows: [{ chave: btoa(String.fromCharCode(...chaveFicticia(referencia))) }] };
        if (sql.includes('ler_chave_atestado_vault'))
          return { rows: [{ chave: chaveFicticia(referencia) }] };
        if (sql.includes('ler_configuracao_sistema_publica'))
          return { rows: [{ configuracao: configuracaoFicticia }] };
        return { rows: [] };
      },
      async release() {},
    };
  },
  async executarAutorizado() {
    throw new Error('fora do dublê');
  },
});

type Cenario = Readonly<{
  cookie: 'nenhum' | 'valido' | 'expirado';
  xSessao: boolean;
  origem: 'propria' | 'outra';
  auth: 'ok' | 'recusa' | 'falha';
  sessao: 'ok' | 'falha' | 'outra_sessao' | 'outro_usuario' | 'inativo' | 'familia';
}>;

const cenarios: Readonly<Record<string, Cenario>> = {
  anonimo: { cookie: 'nenhum', xSessao: false, origem: 'propria', auth: 'ok', sessao: 'ok' },
  sem_x_sessao: { cookie: 'valido', xSessao: false, origem: 'propria', auth: 'ok', sessao: 'ok' },
  token_recusado: {
    cookie: 'valido',
    xSessao: true,
    origem: 'propria',
    auth: 'recusa',
    sessao: 'ok',
  },
  auth_fora: { cookie: 'valido', xSessao: true, origem: 'propria', auth: 'falha', sessao: 'ok' },
  sessao_fora: {
    cookie: 'valido',
    xSessao: true,
    origem: 'propria',
    auth: 'ok',
    sessao: 'falha',
  },
  outra_sessao: {
    cookie: 'valido',
    xSessao: true,
    origem: 'propria',
    auth: 'ok',
    sessao: 'outra_sessao',
  },
  outro_usuario: {
    cookie: 'valido',
    xSessao: true,
    origem: 'propria',
    auth: 'ok',
    sessao: 'outro_usuario',
  },
  inativo: { cookie: 'valido', xSessao: true, origem: 'propria', auth: 'ok', sessao: 'inativo' },
  familia: { cookie: 'valido', xSessao: true, origem: 'propria', auth: 'ok', sessao: 'familia' },
  valido: { cookie: 'valido', xSessao: true, origem: 'propria', auth: 'ok', sessao: 'ok' },
  renovado: { cookie: 'expirado', xSessao: true, origem: 'propria', auth: 'ok', sessao: 'ok' },
  origem_outra: { cookie: 'valido', xSessao: true, origem: 'outra', auth: 'ok', sessao: 'ok' },
};

const base64Url = (texto: string) =>
  btoa(texto).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Item 32, parte 2: no modo local o token é ES256 de verdade, contra um JWKS do dublê. */
let modoLocal = false;
let cenarioAtual: Cenario | undefined;
type ParDeChaves = Awaited<ReturnType<typeof generateKeyPair>>;
let chaveLocal: ParDeChaves | undefined;
let chaveForjada: ParDeChaves | undefined;
let jwksLocal: { keys: JWK[] } | undefined;

async function tokenFicticio(exp: number) {
  const carga = {
    sub: USUARIO,
    session_id: SESSAO,
    exp,
    role: 'authenticated',
    aud: 'authenticated',
  };
  if (!modoLocal || !chaveLocal || !chaveForjada)
    return `${base64Url('{"alg":"HS256","typ":"JWT"}')}.${base64Url(JSON.stringify(carga))}.assinatura`;
  // "Auth recusa" no modo local = assinatura de outra chave com o mesmo kid.
  const chave = cenarioAtual?.auth === 'recusa' ? chaveForjada : chaveLocal;
  return new SignJWT(carga)
    .setProtectedHeader({ alg: 'ES256', kid: 'kid-paridade', typ: 'JWT' })
    .setIssuer(`${SUPABASE}/auth/v1`)
    .setIssuedAt(exp - 900)
    .sign(chave.privateKey);
}

const usuarioAuth = {
  id: USUARIO,
  aud: 'authenticated',
  role: 'authenticated',
  email: 'pessoa@exemplo.invalid',
  app_metadata: {},
  user_metadata: {},
  created_at: '2026-01-01T00:00:00Z',
};

async function sessaoAuth(expiraEm: number) {
  return {
    access_token: await tokenFicticio(expiraEm),
    token_type: 'bearer',
    expires_in: expiraEm - Math.floor(Date.now() / 1000),
    expires_at: expiraEm,
    refresh_token: 'renovacao-ficticia',
    user: usuarioAuth,
  };
}

async function cookieDe(cenario: Cenario): Promise<string | undefined> {
  if (cenario.cookie === 'nenhum') return undefined;
  const agora = Math.floor(Date.now() / 1000);
  // Modo local: 900 s, o `jwt_exp` alvo; o verificador barra vida acima de 3600 s.
  const expira = cenario.cookie === 'expirado' ? agora - 60 : agora + (modoLocal ? 900 : 3600);
  return `sb-projeto-ficticio-auth-token=base64-${base64Url(JSON.stringify(await sessaoAuth(expira)))}`;
}

function sessaoBanco(cenario: Cenario) {
  return {
    usuario: {
      id: cenario.sessao === 'outro_usuario' ? OUTRO_USUARIO : USUARIO,
      perfil: cenario.sessao === 'familia' ? 'familia' : 'administrador',
      ativo: cenario.sessao !== 'inativo',
      versao: 1,
    },
    capacidades: cenario.sessao === 'familia' ? [] : ['administrar_concessoes'],
    session_id: cenario.sessao === 'outra_sessao' ? OUTRA_SESSAO : SESSAO,
  };
}

function rotular(texto: string): string[] {
  return rotulos.filter(([valor]) => texto.toLowerCase().includes(valor)).map(([, r]) => r);
}

function chavesDe(valor: unknown): string[] {
  return valor && typeof valor === 'object' && !Array.isArray(valor)
    ? Object.keys(valor).sort()
    : [typeof valor];
}

/** Dublê do Auth e do PostgREST: só rotas e formas, nenhum dado real. */
function criarFetchFicticio(cenario: Cenario, chamadas: string[]): typeof fetch {
  return async (entrada, init) => {
    const pedido = new Request(entrada, init);
    const url = new URL(pedido.url);
    if (url.origin !== SUPABASE) {
      chamadas.push(`externo ${pedido.method} ${url.host}`);
      return new Response('{}', { status: 503 });
    }
    const corpo = pedido.method === 'GET' ? '' : await pedido.text();
    if (url.pathname === '/auth/v1/.well-known/jwks.json') {
      if (cenario.auth === 'falha') return Response.json({ message: 'falha' }, { status: 500 });
      return Response.json(jwksLocal ?? { keys: [] });
    }
    if (url.pathname === '/auth/v1/user') {
      chamadas.push(`auth ${pedido.method} /user`);
      if (cenario.auth === 'recusa')
        return Response.json({ code: 'bad_jwt', message: 'invalid JWT' }, { status: 401 });
      if (cenario.auth === 'falha') return Response.json({ message: 'falha' }, { status: 500 });
      return Response.json(usuarioAuth);
    }
    if (url.pathname === '/auth/v1/token') {
      chamadas.push(`auth ${pedido.method} /token ${url.searchParams.get('grant_type')}`);
      return Response.json(await sessaoAuth(Math.floor(Date.now() / 1000) + 3600));
    }
    if (url.pathname.startsWith('/auth/v1/')) {
      chamadas.push(`auth ${pedido.method} ${url.pathname.slice(8)}`);
      return Response.json({}, { status: 204 });
    }
    const rpc = /^\/rest\/v1\/rpc\/([a-z0-9_]+)$/.exec(url.pathname)?.[1];
    let json: unknown = null;
    try {
      json = corpo ? JSON.parse(corpo) : null;
    } catch {
      json = 'corpo-nao-json';
    }
    const descricao = `${pedido.method} ${rpc ? `rpc ${rpc}` : url.pathname} ${pedido.headers.get('accept-profile') ?? pedido.headers.get('content-profile') ?? '-'} {${chavesDe(json).join(',')}} [${rotular(corpo + url.search).join(',')}]`;
    chamadas.push(descricao);
    if (rpc === 'consultar_sessao_pedido_nativa' || rpc === 'consultar_sessao_nativa') {
      if (cenario.sessao === 'falha') return Response.json({ message: 'falha' }, { status: 500 });
      return Response.json(sessaoBanco(cenario));
    }
    return Response.json({ code: 'XX000', message: 'dublê' }, { status: 500 });
  };
}

const metodos = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
const exemplo = (padrao: string) => padrao.replace(/:[a-z_]+/g, PARAMETRO).replace(/\*$/, 'x');

const { caminhos, atender: atenderGetUser } = criarAgregadora({
  nome: 'api',
  tabela: tabelaEncaminhamentoApi,
  dominios: dominiosDaApi,
  fonte,
});
/** Modo local num grafo de módulos novo, como um isolate à parte: os domínios guardam as
 * dependências (e a `fonte`) em variável de módulo, uma vez por isolate. */
let atenderLocal: typeof atenderGetUser | undefined;
let esquecerConfiguracaoLocal: (() => void) | undefined;
async function prepararModoLocal() {
  vi.resetModules();
  const [agregadora, dominios, encaminhamento, configuracao] = await Promise.all([
    import('../../../../supabase/functions/_shared/edge/agregadora.ts'),
    import('../../../../supabase/functions/api/dominios.ts'),
    import('../encaminhamento-api.ts'),
    import('../configuracao-servidor.ts'),
  ]);
  atenderLocal = agregadora.criarAgregadora({
    nome: 'api',
    tabela: encaminhamento.tabelaEncaminhamentoApi,
    dominios: dominios.dominiosDaApi,
    fonte: { ...fonte, FFCM_TOKEN_LOCAL: 'true' },
  }).atender;
  esquecerConfiguracaoLocal = configuracao.esquecerConfiguracaoServidor;
}

async function pedir(padrao: string, metodo: string, nome: string, local = false) {
  const cenario = cenarios[nome];
  if (!cenario) throw new Error(nome);
  modoLocal = local;
  cenarioAtual = cenario;
  const atender = local ? atenderLocal : atenderGetUser;
  if (!atender) throw new Error('modo local não preparado');
  const chamadas: string[] = [];
  // A janela de 30 s da configuração dependeria do relógio: cada pedido lê de novo.
  esquecerConfiguracaoServidor();
  esquecerConfiguracaoLocal?.();
  vi.stubGlobal('fetch', criarFetchFicticio(cenario, chamadas));
  const cabecalhos = new Headers({
    [cabecalhoAssinaturaProxy]: await assinarComoNetlify({}, { regra: { funcao: 'api', padrao } }),
    origin: cenario.origem === 'propria' ? origemFicticia : 'https://outro.exemplo.invalid',
  });
  const cookie = await cookieDe(cenario);
  if (cookie) cabecalhos.set('cookie', cookie);
  if (cenario.xSessao) cabecalhos.set('x-sessao', SESSAO);
  const semCorpo = metodo === 'GET';
  if (!semCorpo) {
    cabecalhos.set('content-type', 'application/json');
    cabecalhos.set('idempotency-key', '00000000-0000-4000-8000-00000000c001');
  }
  const resposta = await atender(
    new Request(`${SUPABASE}/functions/v1/api${exemplo(padrao)}`, {
      method: metodo,
      headers: cabecalhos,
      ...(semCorpo ? {} : { body: '{}' }),
    }),
  );
  const texto = await resposta.text();
  // O SDK pode renovar o token em segundo plano depois da resposta: a chamada fica com este
  // pedido, não com o próximo.
  for (let i = 0; i < 3; i++) await new Promise((resolver) => setTimeout(resolver, 1));
  let corpo: unknown = texto;
  try {
    corpo = JSON.parse(texto);
  } catch {}
  const erro =
    corpo && typeof corpo === 'object' && 'erro' in corpo
      ? (corpo as { erro?: { codigo?: unknown } }).erro?.codigo
      : undefined;
  return {
    status: resposta.status,
    ...(erro !== undefined ? { erro } : {}),
    corpo: chavesDe(corpo).join(','),
    cookies: resposta.headers
      .getSetCookie()
      .map((valor) => valor.split('=')[0])
      .sort(),
    chamadas,
    etapas: (resposta.headers.get('server-timing') ?? '')
      .split(', ')
      .map((parte) => parte.replace(/;dur=[0-9.]+/, ''))
      .filter((parte) => parte !== 'total'),
  };
}

let consoleErro: ReturnType<typeof vi.spyOn>;
beforeAll(async () => {
  chaveLocal = await generateKeyPair('ES256', { extractable: true });
  chaveForjada = await generateKeyPair('ES256', { extractable: true });
  jwksLocal = {
    keys: [{ ...(await exportJWK(chaveLocal.publicKey)), kid: 'kid-paridade', alg: 'ES256' }],
  };
  // Rotas registram falhas do dublê; o retrato é o que importa.
  consoleErro = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterAll(() => {
  consoleErro.mockRestore();
  vi.unstubAllGlobals();
});

type Retrato = Awaited<ReturnType<typeof pedir>>;
const linha = (r: Retrato) =>
  [
    `${r.status} ${r.erro ?? '-'} corpo={${r.corpo}}`,
    `cookies=[${r.cookies.join(',')}]`,
    `etapas=[${r.etapas.join(',')}]`,
    ...r.chamadas.map((chamada) => `  > ${chamada}`),
  ].join('\n');

it.each([
  ['GET', origemFicticia],
  ['PUT', origemFicticia],
  ['PATCH', origemFicticia],
  ['DELETE', origemFicticia],
  ['POST', 'https://outro.exemplo.invalid'],
])('importação recusa %s com Origin %s antes de I/O', async (method, origin) => {
  const rede = vi.fn<typeof fetch>();
  const configurar = vi.fn((): never => {
    throw new Error('A guarda deve recusar antes de compor as dependências.');
  });
  const atender = criarRotaAgendaGoogle(fonte, configurar);
  vi.stubGlobal('fetch', rede);
  try {
    const resposta = await atender(
      new Request(`${origemFicticia}/api/agenda/google/importacao`, {
        method,
        headers: { origin },
      }),
    );
    expect(resposta.status).toBe(403);
    expect(resposta.headers.get('content-type')).toContain('application/json');
    expect(resposta.headers.get('cache-control')).toBe('private, no-store');
    expect(await resposta.json()).toEqual({
      erro: { codigo: 'sem_permissao', mensagem: 'Operação não permitida.' },
      request_id: expect.any(String),
    });
    expect(configurar).not.toHaveBeenCalled();
    expect(rede).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('cada rota da agregadora responde igual em cada cenário de credencial', async () => {
  const linhas: string[] = [];
  let pedidos = 0;
  let pedidosComAuth = 0;
  for (const padrao of caminhos) {
    for (const metodo of metodos) {
      const valido = await pedir(padrao, metodo, 'valido');
      if (valido.status === 405 || (valido.status === 404 && valido.chamadas.length === 0)) {
        continue;
      }
      pedidos += 1;
      const porCenario: Array<[string, Retrato]> = [['valido', valido]];
      for (const nome of Object.keys(cenarios))
        if (nome !== 'valido') porCenario.push([nome, await pedir(padrao, metodo, nome)]);
      if (porCenario.some(([, r]) => r.chamadas.some((c) => c.startsWith('auth '))))
        pedidosComAuth += 1;
      linhas.push(`## ${metodo} ${padrao}`);
      for (const [nome, r] of porCenario) linhas.push(`${nome}: ${linha(r)}`);
    }
  }
  linhas.unshift(
    `# ${caminhos.length} padrões, ${pedidos} pares método+padrão, ${pedidosComAuth} chegam ao Auth`,
  );
  await expect(`${linhas.join('\n')}\n`).toMatchFileSnapshot('./__paridade__/autenticacao.txt');
}, 600_000);

/** Item 32, parte 2: com `FFCM_TOKEN_LOCAL`, cada rota responde o mesmo status e código em
 * cada cenário, sem nenhuma ida ao Auth (nem `/user`, nem `/token`: o SDK não gira o refresh
 * escondido). Diferença aceita: com o Auth fora do ar, o modo local segue pelo JWKS em
 * memória, e é esse o ganho. */
it('com o token verificado localmente, cada rota responde igual e sem ida ao Auth', async () => {
  await prepararModoLocal();
  const divergencias: string[] = [];
  const idasAoAuth: string[] = [];
  let comparados = 0;
  for (const padrao of caminhos) {
    for (const metodo of metodos) {
      const valido = await pedir(padrao, metodo, 'valido');
      if (valido.status === 405 || (valido.status === 404 && valido.chamadas.length === 0)) {
        continue;
      }
      for (const nome of Object.keys(cenarios)) {
        const antes = nome === 'valido' ? valido : await pedir(padrao, metodo, nome);
        const depois = await pedir(padrao, metodo, nome, true);
        comparados += 1;
        // A renovação é a única rota que vai ao Auth: gira o refresh.
        for (const c of depois.chamadas)
          if (c.startsWith('auth ') && padrao !== '/api/auth/renovar')
            idasAoAuth.push(`${metodo} ${padrao} ${nome}: ${c}`);
        if (nome === 'auth_fora') continue;
        // Rota nova do item 32: só existe com o interruptor (desligado → 503).
        if (padrao === '/api/auth/renovar') continue;
        // Saída com token vencido: o SDK girava o refresh escondido e a saída falhava com 503;
        // no modo local, 401 explícito, e a aba renova uma vez e repete a saída
        // (`web/api.ts`, `#sair`; teste em `web/renovacao-sessao-cliente.test.ts`).
        if (nome === 'renovado' && /\/sessao\/sair$/.test(padrao) && depois.status === 401)
          continue;
        if (`${antes.status} ${antes.erro ?? '-'}` !== `${depois.status} ${depois.erro ?? '-'}`)
          divergencias.push(
            `${metodo} ${padrao} ${nome}: ${antes.status} ${antes.erro ?? '-'} -> ${depois.status} ${depois.erro ?? '-'}`,
          );
      }
    }
  }
  expect(comparados).toBeGreaterThan(1000);
  expect(divergencias).toEqual([]);
  expect([...new Set(idasAoAuth.map((l) => l.split(' ').slice(0, 2).join(' ')))]).toEqual([]);
}, 900_000);
