import { readdirSync, readFileSync } from 'node:fs';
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

function tokenFicticio(exp: number) {
  const carga = {
    sub: USUARIO,
    session_id: SESSAO,
    exp,
    role: 'authenticated',
    aud: 'authenticated',
  };
  return `${base64Url('{"alg":"HS256","typ":"JWT"}')}.${base64Url(JSON.stringify(carga))}.assinatura`;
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

function sessaoAuth(expiraEm: number) {
  return {
    access_token: tokenFicticio(expiraEm),
    token_type: 'bearer',
    expires_in: expiraEm - Math.floor(Date.now() / 1000),
    expires_at: expiraEm,
    refresh_token: 'renovacao-ficticia',
    user: usuarioAuth,
  };
}

function cookieDe(cenario: Cenario): string | undefined {
  if (cenario.cookie === 'nenhum') return undefined;
  const agora = Math.floor(Date.now() / 1000);
  const expira = cenario.cookie === 'expirado' ? agora - 60 : agora + 3600;
  return `sb-projeto-ficticio-auth-token=base64-${base64Url(JSON.stringify(sessaoAuth(expira)))}`;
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
    if (url.pathname === '/auth/v1/user') {
      chamadas.push(`auth ${pedido.method} /user`);
      if (cenario.auth === 'recusa')
        return Response.json({ code: 'bad_jwt', message: 'invalid JWT' }, { status: 401 });
      if (cenario.auth === 'falha') return Response.json({ message: 'falha' }, { status: 500 });
      return Response.json(usuarioAuth);
    }
    if (url.pathname === '/auth/v1/token') {
      chamadas.push(`auth ${pedido.method} /token ${url.searchParams.get('grant_type')}`);
      return Response.json(sessaoAuth(Math.floor(Date.now() / 1000) + 3600));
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

const { caminhos, atender } = criarAgregadora({
  nome: 'api',
  tabela: tabelaEncaminhamentoApi,
  dominios: dominiosDaApi,
  fonte,
});

async function pedir(padrao: string, metodo: string, nome: string) {
  const cenario = cenarios[nome];
  if (!cenario) throw new Error(nome);
  const chamadas: string[] = [];
  // A janela de 30 s da configuração dependeria do relógio: cada pedido lê de novo.
  esquecerConfiguracaoServidor();
  vi.stubGlobal('fetch', criarFetchFicticio(cenario, chamadas));
  const cabecalhos = new Headers({
    [cabecalhoAssinaturaProxy]: await assinarComoNetlify({}, { regra: { funcao: 'api', padrao } }),
    origin: cenario.origem === 'propria' ? origemFicticia : 'https://outro.exemplo.invalid',
  });
  const cookie = cookieDe(cenario);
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
beforeAll(() => {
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
