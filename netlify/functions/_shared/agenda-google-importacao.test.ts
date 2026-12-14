import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ambientes from '../../../config/ambientes.json' with { type: 'json' };
import { assinarCaminhoLocal } from '../../../scripts/paridade-edge/assinatura-local.ts';
import type { ClienteCofrePostgres } from '../../../supabase/functions/_shared/cofre-vault-postgres.ts';
import { criarFuncaoEdge } from '../../../supabase/functions/_shared/edge/funcao-edge.ts';
import { autorizarOperacaoNativa } from './auth-nativo/operacao-protegida.ts';
import { criarRotaAgendaGoogle } from './rota-agenda-google.ts';

vi.mock('./auth-nativo/operacao-protegida.ts');

const origem = 'https://localhost:55467';
const supabase = 'http://127.0.0.1:55461';
const stub = 'http://127.0.0.1:55468';
const mestra = 'assinatura-de-proxy-ficticia-para-teste';
const caminho = '/api/agenda/google/importacao';
const conectar = '/api/agenda/google/conectar';
const callback = '/api/agenda/google/callback';
const ate = { inicio: '2026-12-13T00:00:00Z', fim: '2026-12-14T00:00:00Z' };
const lista = { acao: 'listar', ...ate };
const piloto = JSON.stringify({ ativo: true, origem, ref: 'local' });
const sessao = {
  session_id: '5c5c3069-2ae4-4eed-a03f-8beb732c8071',
  usuario: { id: '313c8e5c-b72a-4777-bb76-3032c755ca43', perfil: 'profissional' },
};
const autorizar = vi.mocked(autorizarOperacaoNativa);
const rede = vi.fn<typeof fetch>();

beforeEach(() => {
  autorizar.mockReset();
  autorizar.mockResolvedValue({ estado: 'autorizado', sessao } as Awaited<
    ReturnType<typeof autorizarOperacaoNativa>
  >);
  rede.mockReset();
  rede.mockRejectedValue(new Error('Rede bloqueada no teste'));
  vi.stubGlobal('fetch', rede);
  vi.stubEnv('FFCM_SUPABASE_URL', supabase);
  vi.stubEnv('FFCM_INTEGRACOES_STUB_URL', stub);
  vi.stubEnv('FFCM_INTEGRACOES_REAIS_LOCAL', '0');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function preparar(
  opcoes: {
    flag?: string | undefined;
    origem?: string;
    supabase?: string;
    semD8?: boolean;
    semOAuth?: boolean;
    sessaoEncerrada?: boolean;
  } = {},
) {
  const app = opcoes.origem ?? origem;
  const fonte = {
    FFCM_APP_ORIGIN: app,
    FFCM_SUPABASE_URL: opcoes.supabase ?? supabase,
    FFCM_SUPABASE_ANON_KEY: 'anon-ficticia',
    FFCM_VAULT_DB_HOST: '127.0.0.1',
    FFCM_PROXY_ASSINATURA_MESTRA: mestra,
    FFCM_INTEGRACOES_STUB_URL: stub,
    FFCM_AGENDA_IMPORTACAO_PILOTO: Object.hasOwn(opcoes, 'flag') ? opcoes.flag : piloto,
  };
  const consulta = vi.fn(async (sql: string, args?: unknown[]) => {
    if (sql.includes('agenda_importacao_comando')) {
      if (opcoes.sessaoEncerrada)
        throw Object.assign(new Error('AGENDA_IMPORTACAO_SESSAO_ENCERRADA'), { code: '28000' });
      const comando = args?.[2];
      if (comando === 'listar') return { rows: [{ resultado: { conectada: true, itens: [] } }] };
      if (comando === 'credencial')
        return {
          rows: [
            {
              resultado: {
                id: null,
                geracao: '1',
                refresh: 'refresh-ficticio',
                evento: null,
                revisaoLocal: null,
              },
            },
          ],
        };
      if (comando === 'filtrar') return { rows: [{ resultado: ['evento-ficticio'] }] };
      return { rows: [{ resultado: null }] };
    }
    if (sql.includes('ler_segredo_integracao_vault'))
      return { rows: [{ segredo: opcoes.semOAuth ? null : 'credencial-ficticia' }] };
    if (sql.includes('ler_chave_cifra_vault'))
      return { rows: [{ chave: Buffer.alloc(32, 7).toString('base64') }] };
    return { rows: [] };
  });
  const configurar = vi.fn(() => {
    if (opcoes.semD8) throw new Error('D8 indisponível');
    return {
      fonte,
      pool: {
        options: { connectionTimeoutMillis: 100, query_timeout: 100 },
        connect: async () => ({
          query: consulta as unknown as ClienteCofrePostgres['query'],
          release: vi.fn(),
        }),
      },
      referencias: {
        keyIdAtiva: 'fixture',
        referenciasCifra: { fixture: 'ffcmapp.cifra.fixture' },
        referenciaHmac: 'ffcmapp.cifra.fixture-hmac',
      },
      keyIdAtestado: 'fixture',
    };
  });
  const atender = criarFuncaoEdge(
    {
      nome: 'agenda-google',
      caminhos: [caminho, conectar, callback],
      atender: criarRotaAgendaGoogle(fonte, configurar),
    },
    fonte,
  );
  return {
    consulta,
    configurar,
    async chamar(rota: string, corpo?: object, assinado = true) {
      const url = new URL(rota, app);
      const headers = new Headers({
        origin: app,
        'content-type': 'application/json',
        'x-sessao': sessao.session_id,
        'x-ffcm-agenda-importacao': '1',
      });
      if (assinado) {
        const assinatura = await assinarCaminhoLocal('agenda-google', url, mestra);
        if (!assinatura) throw new Error('Rota sem assinatura na fixture');
        headers.set('x-nf-sign', assinatura);
      }
      return atender(
        new Request(`${supabase}/agenda-google${url.pathname}${url.search}`, {
          method: corpo ? 'POST' : 'GET',
          body: corpo && JSON.stringify(corpo),
          headers,
        }),
      );
    },
  };
}

it.each([
  ['sem flag', { flag: undefined }],
  ['flag inválida', { flag: 'true' }],
  ['origem diferente', { origem: 'https://localhost:55427' }],
  ['backend incompatível', { supabase: `https://${ambientes.supabase.ref}.supabase.co` }],
  [
    'destino produtivo',
    {
      origem: ambientes.contextos.production.origem,
      supabase: `https://${ambientes.supabase.ref}.supabase.co`,
      flag: JSON.stringify({
        ativo: true,
        origem: ambientes.contextos.production.origem,
        ref: ambientes.supabase.ref,
      }),
    },
  ],
] as const)('mantém o piloto fechado %s, preservando o vínculo local', async (_caso, opcoes) => {
  const { chamar, consulta } = preparar(opcoes);
  const resposta = await chamar(caminho, lista);
  expect(resposta.headers.get('cache-control')).toBe('private, no-store');
  expect(await resposta.json()).toEqual({ disponivel: false, conectada: true, itens: [] });
  expect((await chamar(caminho, { acao: 'previa', ...ate })).status).toBe(503);
  expect((await chamar(conectar, {})).status).toBe(503);
  expect(consulta.mock.calls.some(([sql]) => sql.includes('ler_segredo_integracao_vault'))).toBe(
    false,
  );
  expect(rede).not.toHaveBeenCalled();
});

it('recusa sem proxy, sessão ou perfil profissional e preserva a recusa da revogação SQL', async () => {
  const { chamar, configurar } = preparar({ sessaoEncerrada: true });
  expect((await chamar(caminho, lista, false)).status).toBe(404);
  expect(autorizar).not.toHaveBeenCalled();
  autorizar.mockResolvedValueOnce({ estado: 'nao_autenticado' });
  expect((await chamar(caminho, lista)).status).toBe(401);
  autorizar.mockResolvedValueOnce({
    estado: 'autorizado',
    sessao: { ...sessao, usuario: { ...sessao.usuario, perfil: 'administrador' } },
  } as Awaited<ReturnType<typeof autorizarOperacaoNativa>>);
  expect((await chamar(caminho, lista)).status).toBe(403);
  expect(configurar).not.toHaveBeenCalled();
  expect((await chamar(caminho, lista)).status).toBe(401);
  expect(rede).not.toHaveBeenCalled();
});

it('responde genericamente sem configuração D8 ou OAuth e mantém a desconexão local possível', async () => {
  const semD8 = preparar({ semD8: true });
  expect(await (await semD8.chamar(caminho, lista)).json()).toEqual({
    disponivel: false,
    conectada: false,
    itens: [],
  });
  const semOAuth = preparar({ semOAuth: true });
  expect(await (await semOAuth.chamar(caminho, lista)).json()).toEqual({
    disponivel: false,
    conectada: true,
    itens: [],
  });
  expect((await semOAuth.chamar(conectar, {})).status).toBe(503);
  expect((await semOAuth.chamar(caminho, { acao: 'desconectar' })).status).toBe(200);
  expect(semOAuth.consulta.mock.calls.some(([, args]) => args?.[2] === 'desconectar')).toBe(true);
  expect(rede).not.toHaveBeenCalled();
});

it('recusa callback do piloto fechado sem cair em outro fluxo, inclusive com state repetido', async () => {
  const { chamar, configurar } = preparar({ flag: undefined });
  expect((await chamar(`${callback}?state=legado&state=importar_invalido`)).status).toBe(503);
  expect(configurar).not.toHaveBeenCalled();
  expect(rede).not.toHaveBeenCalled();
});

it('habilita a sessão fictícia e lê somente a agenda primária pelo dublê de loopback', async () => {
  const { chamar } = preparar();
  expect(await (await chamar(caminho, lista)).json()).toEqual({
    disponivel: true,
    conectada: true,
    itens: [],
  });
  const consentimento = await chamar(conectar, {});
  expect(consentimento.status).toBe(200);
  const destino = new URL((await consentimento.json()).url);
  expect(destino.searchParams.get('state')).toMatch(/^importar_/);
  expect(destino.searchParams.get('scope')).toBe(
    'openid email https://www.googleapis.com/auth/calendar.events.owned.readonly',
  );
  expect(rede).not.toHaveBeenCalled();

  rede.mockImplementation(async (url, init) => {
    const pedido = new URL(String(url));
    expect(pedido.origin).toBe(stub);
    if (pedido.pathname === '/google-oauth/token' && init?.method === 'POST')
      return Response.json({ access_token: 'acesso-ficticio' });
    expect(pedido.pathname).toBe('/google-apis/calendar/v3/calendars/primary/events');
    expect(init?.method).toBe('GET');
    return Response.json({ accessRole: 'owner', items: [] });
  });
  const previa = await chamar(caminho, { acao: 'previa', ...ate });
  expect(previa.status).toBe(200);
  expect(await previa.json()).toEqual({ itens: [] });
  expect(rede).toHaveBeenCalledTimes(2);
});
