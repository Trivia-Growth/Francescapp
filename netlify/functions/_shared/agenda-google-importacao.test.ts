import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ambientes from '../../../config/ambientes.json' with { type: 'json' };
import { assinarCaminhoLocal } from '../../../scripts/paridade-edge/assinatura-local.ts';
import type { ClienteCofrePostgres } from '../../../supabase/functions/_shared/cofre-vault-postgres.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import { criarFuncaoEdge } from '../../../supabase/functions/_shared/edge/funcao-edge.ts';
import { autorizarOperacaoNativa } from './auth-nativo/operacao-protegida.ts';
import { carregarCofreNativo } from './cofre-nativo.ts';
import { criarRotaAgendaGoogle } from './rota-agenda-google.ts';

vi.mock('./auth-nativo/operacao-protegida.ts');
vi.mock('./cofre-nativo.ts');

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
const refPiloto = 'zzzzzzzzzzzzzzzzzzzz';
const origemPiloto = 'https://agenda-piloto.example.test';
const supabasePiloto = `https://${refPiloto}.supabase.co`;
const hostPooler = 'piloto-ficticio.pooler.supabase.com';
const fonteHospedada = {
  SUPABASE_URL: supabasePiloto,
  FFCM_VAULT_DB_HOST: hostPooler,
  FFCM_VAULT_DB_PORT: '6543',
  FFCM_VAULT_DB_USER: `ffcmapp_vault_login.${refPiloto}`,
  FFCM_VAULT_DB_CA: '-----BEGIN CERTIFICATE-----\nYQ==\n-----END CERTIFICATE-----',
};
const itemPrivado = {
  id: 'af7253d0-d5b5-4694-830b-fdf398dee989',
  ...ate,
  atualizadoEm: ate.inicio,
  conferivel: true,
  tituloCifrado: { formato: 1, key_id: 'fixture', nonce: 'YQ', ciphertext: 'YQ', tag: 'YQ' },
};
const sessao = {
  session_id: '5c5c3069-2ae4-4eed-a03f-8beb732c8071',
  usuario: { id: '313c8e5c-b72a-4777-bb76-3032c755ca43', perfil: 'profissional' },
};
const autorizar = vi.mocked(autorizarOperacaoNativa);
const decifrar = vi.fn(async () => 'Compromisso fictício');
const rede = vi.fn<typeof fetch>();

beforeEach(() => {
  autorizar.mockReset();
  autorizar.mockResolvedValue({ estado: 'autorizado', sessao } as Awaited<
    ReturnType<typeof autorizarOperacaoNativa>
  >);
  decifrar.mockReset();
  decifrar.mockResolvedValue('Compromisso fictício');
  vi.mocked(carregarCofreNativo).mockResolvedValue({ cifra: { decifrar } } as unknown as Awaited<
    ReturnType<typeof carregarCofreNativo>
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
    ambiente?: FonteDeConfiguracao;
    opcoesD8?: Readonly<Record<string, unknown>>;
    ler?: () => {
      lista: { conectada: boolean; itens: (typeof itemPrivado)[] };
      geracao: string | null;
    };
    aoLerOAuth?: () => void;
  } = {},
) {
  const app = opcoes.origem ?? origem;
  const fonte = {
    FFCM_APP_ORIGIN: app,
    FFCM_SUPABASE_URL: opcoes.supabase ?? supabase,
    SUPABASE_URL: supabase,
    FFCM_SUPABASE_ANON_KEY: 'anon-ficticia',
    FFCM_PILHA_SLOT: '3',
    FFCM_VAULT_DB_HOST: '127.0.0.1',
    FFCM_VAULT_DB_PORT: '55465',
    FFCM_VAULT_DB_USER: 'ffcmapp_vault_login.pooler-dev',
    FFCM_VAULT_DB_NAME: 'postgres',
    FFCM_PROXY_ASSINATURA_MESTRA: mestra,
    FFCM_INTEGRACOES_STUB_URL: stub,
    FFCM_AGENDA_IMPORTACAO_PILOTO: Object.hasOwn(opcoes, 'flag') ? opcoes.flag : piloto,
    ...opcoes.ambiente,
  } satisfies FonteDeConfiguracao;
  const consulta = vi.fn(async (sql: string, args?: unknown[]) => {
    if (sql.includes('agenda_importacao_comando')) {
      if (opcoes.sessaoEncerrada)
        throw Object.assign(new Error('AGENDA_IMPORTACAO_SESSAO_ENCERRADA'), { code: '28000' });
      if (sql.includes('with leitura as materialized'))
        return {
          rows: [opcoes.ler?.() ?? { lista: { conectada: true, itens: [] }, geracao: '1' }],
        };
      const comando = args?.[2];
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
    if (sql.includes('ler_segredo_integracao_vault')) {
      opcoes.aoLerOAuth?.();
      return { rows: [{ segredo: opcoes.semOAuth ? null : 'credencial-ficticia' }] };
    }
    if (sql.includes('ler_chave_cifra_vault'))
      return { rows: [{ chave: Buffer.alloc(32, 7).toString('base64') }] };
    return { rows: [] };
  });
  const abrirD8 = vi.fn(async () => ({
    query: consulta as unknown as ClienteCofrePostgres['query'],
    release: vi.fn(),
  }));
  const configurar = vi.fn(() => {
    if (opcoes.semD8) throw new Error('D8 indisponível');
    return {
      fonte,
      pool: {
        options: {
          connectionTimeoutMillis: 100,
          query_timeout: 100,
          host: fonte.FFCM_VAULT_DB_HOST,
          port: Number(fonte.FFCM_VAULT_DB_PORT),
          user: fonte.FFCM_VAULT_DB_USER,
          database: fonte.FFCM_VAULT_DB_NAME,
          ...opcoes.opcoesD8,
        },
        connect: abrirD8,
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
    abrirD8,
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

it.each([
  ['slot ausente', { ambiente: { FFCM_PILHA_SLOT: undefined } }],
  ['slot inválido', { ambiente: { FFCM_PILHA_SLOT: '5' } }],
  ['origem divergente da flag', { origem: 'https://localhost:55427' }],
  [
    'origem declarada em outro slot',
    {
      origem: 'https://localhost:55427',
      flag: JSON.stringify({ ativo: true, origem: 'https://localhost:55427', ref: 'local' }),
    },
  ],
  ['backend local incompatível', { supabase: supabasePiloto }],
  ['API Auth de outro slot', { supabase: 'http://127.0.0.1:55421' }],
  ['API interna ausente', { ambiente: { SUPABASE_URL: undefined } }],
  ['API interna de outro slot', { ambiente: { SUPABASE_URL: 'http://127.0.0.1:55421' } }],
  ['projeto hospedado no runtime local', { ambiente: { SUPABASE_URL: supabasePiloto } }],
  ['pooler de outro slot', { ambiente: { FFCM_VAULT_DB_PORT: '55425' } }],
  ['pooler local fora dos slots', { ambiente: { FFCM_VAULT_DB_PORT: '5432' } }],
  ['pooler efetivo de outro slot', { opcoesD8: { port: 55425 } }],
  ['pooler efetivo indisponível', { semD8: true }],
  ['dublê de outro slot', { ambiente: { FFCM_INTEGRACOES_STUB_URL: 'http://127.0.0.1:55428' } }],
  [
    'pilha coerente fora do slot reservado',
    {
      origem: 'https://localhost:55427',
      supabase: 'http://127.0.0.1:55421',
      flag: JSON.stringify({ ativo: true, origem: 'https://localhost:55427', ref: 'local' }),
      ambiente: {
        SUPABASE_URL: 'http://127.0.0.1:55421',
        FFCM_VAULT_DB_PORT: '55425',
        FFCM_INTEGRACOES_STUB_URL: 'http://127.0.0.1:55428',
      },
    },
  ],
] as const)('recusa %s antes de Auth, D8 ou Google', async (_caso, opcoes) => {
  const { chamar, abrirD8 } = preparar(opcoes);
  expect((await chamar(caminho, lista)).status).toBe(503);
  expect((await chamar(caminho, { acao: 'desconectar' })).status).toBe(503);
  expect((await chamar(conectar, {})).status).toBe(503);
  expect(autorizar).not.toHaveBeenCalled();
  expect(abrirD8).not.toHaveBeenCalled();
  expect(rede).not.toHaveBeenCalled();
});

it.each([1, 2, 3, 4])('mantém lista privada e desconexão autorizadas no slot %i', async (slot) => {
  const portaApi = 55421 + (slot - 1) * 20;
  const origem = `https://localhost:${portaApi + 6}`;
  const api = `http://127.0.0.1:${portaApi}`;
  const { chamar, consulta } = preparar({
    origem,
    supabase: api,
    flag: JSON.stringify({ ativo: true, origem, ref: 'local' }),
    ambiente: {
      FFCM_PILHA_SLOT: String(slot),
      SUPABASE_URL: api,
      FFCM_VAULT_DB_PORT: String(portaApi + 4),
      FFCM_INTEGRACOES_STUB_URL: `http://127.0.0.1:${portaApi + 7}`,
    },
    ler: () => ({ lista: { conectada: true, itens: [itemPrivado] }, geracao: '1' }),
  });
  expect(await (await chamar(caminho, lista)).json()).toMatchObject({
    disponivel: true,
    conectada: true,
    itens: [{ titulo: 'Compromisso fictício' }],
  });
  expect((await chamar(caminho, { acao: 'desconectar' })).status).toBe(200);
  expect(consulta.mock.calls.some(([, args]) => args?.[2] === 'desconectar')).toBe(true);
  expect(rede).not.toHaveBeenCalled();
});

it.each([
  ['host diferente na configuração', { FFCM_VAULT_DB_HOST: 'outro.pooler.supabase.com' }, {}],
  ['loopback apresentado como hospedado', { FFCM_VAULT_DB_HOST: '127.0.0.1' }, {}],
  ['porta de sessão', { FFCM_VAULT_DB_PORT: '5432' }, {}],
  ['CA ausente', { FFCM_VAULT_DB_CA: undefined }, {}],
  ['CA inválida', { FFCM_VAULT_DB_CA: 'texto-invalido' }, {}],
  ['usuário de outro ref', { FFCM_VAULT_DB_USER: 'ffcmapp_vault_login.outro' }, {}],
  [
    'ref diferente no runtime',
    { SUPABASE_URL: `https://${ambientes.supabase.ref}.supabase.co` },
    {},
  ],
  ['host efetivo divergente', {}, { host: 'outro.pooler.supabase.com' }],
  ['porta efetiva divergente', {}, { port: 5432 }],
  ['destino efetivo não demonstrável', {}, { host: undefined }],
] as const)('recusa piloto hospedado com %s', async (_caso, ambiente, opcoesD8) => {
  const { chamar, consulta } = prepararHospedada(ambiente, opcoesD8);
  expect(await (await chamar(caminho, lista)).json()).toEqual({
    disponivel: false,
    conectada: false,
    itens: [],
  });
  expect((await chamar(conectar, {})).status).toBe(503);
  expect(consulta).not.toHaveBeenCalled();
  expect(rede).not.toHaveBeenCalled();
});

function prepararHospedada(ambiente: FonteDeConfiguracao = {}, opcoesD8 = {}) {
  return preparar({
    origem: origemPiloto,
    supabase: supabasePiloto,
    flag: JSON.stringify({ ativo: true, origem: origemPiloto, ref: refPiloto, hostPooler }),
    ambiente: { ...fonteHospedada, ...ambiente },
    opcoesD8,
  });
}

it('libera somente o alvo hospedado declarado com D8 do mesmo ref e TLS', async () => {
  const { chamar } = prepararHospedada();
  expect(await (await chamar(caminho, lista)).json()).toEqual({
    disponivel: true,
    conectada: true,
    itens: [],
  });
  expect(rede).not.toHaveBeenCalled();
});

it('revalida a sessão após consultar as referências OAuth mesmo com a lista vazia', async () => {
  let revogada = false;
  const { chamar } = preparar({
    aoLerOAuth() {
      revogada = true;
    },
    ler() {
      if (revogada)
        throw Object.assign(new Error('AGENDA_IMPORTACAO_SESSAO_ENCERRADA'), { code: '28000' });
      return { lista: { conectada: true, itens: [] }, geracao: '1' };
    },
  });
  expect((await chamar(caminho, lista)).status).toBe(401);
  expect(rede).not.toHaveBeenCalled();
});

it.each(['sessão', 'geração', 'retirada', 'mantida'] as const)(
  'revalida a lista privada depois de decifrar, com autorização %s',
  async (resultado) => {
    let decifragemTerminou = false;
    const { chamar, consulta } = preparar({
      flag: undefined,
      ler() {
        if (decifragemTerminou && resultado === 'sessão')
          throw Object.assign(new Error('AGENDA_IMPORTACAO_SESSAO_ENCERRADA'), { code: '28000' });
        return {
          lista: {
            conectada: true,
            itens: decifragemTerminou && resultado === 'retirada' ? [] : [itemPrivado],
          },
          geracao: decifragemTerminou && resultado === 'geração' ? '2' : '1',
        };
      },
    });
    decifrar.mockImplementationOnce(async () => {
      await Promise.resolve();
      decifragemTerminou = true;
      return 'Compromisso fictício';
    });
    const resposta = await chamar(caminho, lista);
    expect(
      consulta.mock.calls.filter(([sql]) => sql.includes('with leitura as materialized')),
    ).toHaveLength(2);
    expect(decifrar).toHaveBeenCalledOnce();
    if (resultado === 'mantida') {
      const corpo = await resposta.json();
      expect(corpo).toMatchObject({
        disponivel: false,
        conectada: true,
        itens: [{ titulo: 'Compromisso fictício' }],
      });
    } else {
      expect(resposta.status).toBe(resultado === 'sessão' ? 401 : 200);
      expect(await resposta.text()).not.toContain('Compromisso fictício');
    }
    expect(rede).not.toHaveBeenCalled();
  },
);

it('recusa sem proxy, sessão ou perfil profissional e preserva a recusa da revogação SQL', async () => {
  const { chamar, configurar } = preparar({ flag: undefined, sessaoEncerrada: true });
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
  const semD8 = preparar({ flag: undefined, semD8: true });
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
