import { once } from 'node:events';
import { createServer } from 'node:http';
import { SignJWT, generateKeyPair } from 'jose';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ambientes from '../../../config/ambientes.json' with { type: 'json' };
import { assinarCaminhoLocal } from '../../../scripts/paridade-edge/assinatura-local.ts';
import type { ClienteCofrePostgres } from '../../../supabase/functions/_shared/cofre-vault-postgres.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import {
  assinarComoNetlify,
  segredoProxyFicticio,
} from '../../../supabase/functions/_shared/edge/assinatura-proxy.teste-apoio.ts';
import { criarCookieAgenda } from './agenda-google-cookie.ts';
import { derivarChavesAgendaGoogle } from './chaves-agenda-google.ts';
import { esquecerConfiguracaoServidor } from './configuracao-servidor.ts';
import { autorizarOperacaoNativa } from './auth-nativo/operacao-protegida.ts';
import { carregarCofreNativo } from './cofre-nativo.ts';
import type { SelecaoImportacaoHospedada } from './agenda-google-importacao-hospedada.ts';
import { criarRotaAgendaGoogleNaEdge } from './rota-agenda-google.ts';

vi.mock('./auth-nativo/operacao-protegida.ts');
vi.mock('./cofre-nativo.ts');

const chaves = generateKeyPair('RS256');
vi.mock('../../../supabase/functions/_shared/identidade/google-jwks.ts', () => ({
  criarInfraGoogleJwks: () => ({ chaveDeVerificacao: async () => (await chaves).publicKey }),
}));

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
const concessaoId = '4fc64621-2553-4e51-850e-e267f4470c38';
const inscricaoId = 'c7168e99-ea80-4b10-b606-c09739d96707';
const subject = 'titular-ficticio';
const evidencias = {
  inscricao: {
    inscricaoId,
    ativa: true,
    origem,
    usuarioId: sessao.usuario.id,
    concessaoId,
    subject,
  },
  sessao: {
    sessaoId: sessao.session_id,
    usuarioId: sessao.usuario.id,
    concessaoId,
    perfil: 'profissional',
    vigente: true,
    vinculada: true,
  },
  conta: { subject, geracao: '1' },
};
const autorizar = vi.mocked(autorizarOperacaoNativa);
const cifrar = vi.fn(async () => itemPrivado.tituloCifrado);
const decifrar = vi.fn(async () => 'Compromisso fictício');
const rede = vi.fn<typeof fetch>();
const clienteLoopback = globalThis.fetch;

beforeEach(() => {
  esquecerConfiguracaoServidor();
  autorizar.mockReset();
  autorizar.mockResolvedValue({ estado: 'autorizado', sessao } as Awaited<
    ReturnType<typeof autorizarOperacaoNativa>
  >);
  decifrar.mockReset();
  decifrar.mockResolvedValue('Compromisso fictício');
  vi.mocked(carregarCofreNativo).mockClear();
  vi.mocked(carregarCofreNativo).mockResolvedValue({
    cifra: { decifrar, cifrar },
  } as unknown as Awaited<ReturnType<typeof carregarCofreNativo>>);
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
    evidencias?: () => unknown;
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
    aoConsumir?: () => void;
    selecao?: SelecaoImportacaoHospedada;
    ingresso?: string;
    assinaturaLegada?: boolean;
    catalogoLegado?: boolean;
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
  let estado: { selado: string; geracao: string; inscricaoId: string } | null = null;
  const consulta = vi.fn(async (sql: string, args?: unknown[]) => {
    if (sql.includes('agenda_importacao_piloto')) {
      if (opcoes.sessaoEncerrada)
        throw Object.assign(new Error('AGENDA_IMPORTACAO_SESSAO_ENCERRADA'), { code: '28000' });
      if (sql.includes('with leitura as materialized'))
        return {
          rows: [opcoes.ler?.() ?? { lista: { conectada: true, itens: [] }, geracao: '1' }],
        };
      const comando = args?.[2];
      if (comando === 'evidencias')
        return {
          rows: [
            {
              resultado: opcoes.evidencias
                ? opcoes.evidencias()
                : { ...evidencias, inscricao: { ...evidencias.inscricao, origem: app } },
            },
          ],
        };
      if (comando === 'registrar') {
        const dados = JSON.parse(String(args?.[3]));
        estado = { selado: dados.selado, geracao: '1', inscricaoId: dados.inscricaoId };
      }
      if (comando === 'consumir') {
        const dados = JSON.parse(String(args?.[3]));
        if (!estado || dados.inscricaoId !== estado.inscricaoId)
          return { rows: [{ resultado: null }] };
        const { selado, geracao } = estado;
        estado = null;
        opcoes.aoConsumir?.();
        return { rows: [{ resultado: { selado, geracao } }] };
      }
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
    if (opcoes.catalogoLegado && sql.includes('ler_configuracao_sistema_publica')) {
      return {
        rows: [
          {
            configuracao: {
              'ffcm.agenda_google.ativa': { tipo: 'booleano', valor: true, versao: 1 },
              'ffcm.agenda_google.dominio_workspace': {
                tipo: 'texto',
                valor: 'equipe.example.test',
                versao: 1,
              },
            },
          },
        ],
      };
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
  const atender = criarRotaAgendaGoogleNaEdge(
    fonte,
    configurar,
    [caminho, conectar, callback],
    opcoes.selecao,
  );
  return {
    consulta,
    configurar,
    abrirD8,
    async chamar(
      rota: string,
      corpo?: object,
      assinado = true,
      cookie?: string,
      adicionais?: Readonly<Record<string, string>>,
    ) {
      const url = new URL(rota, app);
      const headers = new Headers({
        origin: app,
        'content-type': 'application/json',
        'x-sessao': sessao.session_id,
        ...(url.pathname === callback ? {} : { 'x-ffcm-agenda-importacao': '1' }),
        ...adicionais,
      });
      if (cookie) headers.set('cookie', cookie);
      if (assinado) {
        const assinatura = opcoes.ingresso
          ? await assinarComoNetlify(
              { site_url: app },
              {
                regra: { funcao: 'agenda-google', padrao: url.pathname },
                legada: opcoes.assinaturaLegada ?? false,
              },
            )
          : await assinarCaminhoLocal('agenda-google', url, mestra);
        if (!assinatura) throw new Error('Rota sem assinatura na fixture');
        headers.set('x-nf-sign', assinatura);
      }
      return atender(
        new Request(
          `${opcoes.ingresso ?? `${supabase}/agenda-google`}${url.pathname}${url.search}`,
          {
            method: corpo ? 'POST' : 'GET',
            body: corpo && JSON.stringify(corpo),
            headers,
          },
        ),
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

it('atende listar por HTTP no ingresso real agenda-google e fecha a prévia sem acionar OAuth', async () => {
  const { configurar, consulta } = preparar({
    origem: origemPiloto,
    supabase: supabasePiloto,
    flag: undefined,
    ambiente: {
      ...fonteHospedada,
      FFCM_PILHA_SLOT: undefined,
      FFCM_INTEGRACOES_STUB_URL: undefined,
      FFCM_PROXY_ASSINATURA_MESTRA: segredoProxyFicticio,
    },
    ler: () => ({ lista: { conectada: false, itens: [] }, geracao: null }),
  });
  const servir = vi.fn<(handler: (request: Request) => Promise<Response>) => void>();
  vi.stubGlobal('Deno', { args: [], env: { toObject: () => configurar().fonte }, serve: servir });
  vi.doMock('../../../supabase/functions/_shared/edge/dependencias-edge.ts', () => ({
    configurarDependenciasEdge: configurar,
  }));
  const servidor = createServer(async (entrada, saida) => {
    try {
      const partes = [];
      for await (const parte of entrada) partes.push(parte);
      const headers = new Headers();
      for (const [nome, valor] of Object.entries(entrada.headers))
        if (typeof valor === 'string') headers.set(nome, valor);
      const resposta = await atender(
        new Request(`${supabasePiloto}${entrada.url}`, {
          method: entrada.method,
          headers,
          body: Buffer.concat(partes),
        }),
      );
      resposta.headers.forEach((valor, nome) => saida.setHeader(nome, valor));
      saida.writeHead(resposta.status);
      saida.end(await resposta.text());
    } catch {
      saida.writeHead(500).end();
    }
  });
  async function atender(request: Request): Promise<Response> {
    const handler = servir.mock.calls[0]?.[0];
    if (!handler) throw new Error('Função não registrada');
    return handler(request);
  }
  try {
    // O próprio index registra os caminhos. Não passamos uma lista fabricada ao roteador.
    await vi.importActual('../../../supabase/functions/agenda-google/index.ts');
    expect(servir).toHaveBeenCalledOnce();
    servidor.listen(0, '127.0.0.1');
    await once(servidor, 'listening');
    const endereco = servidor.address();
    if (!endereco || typeof endereco === 'string') throw new Error('Porta efêmera indisponível');
    const url = `http://127.0.0.1:${endereco.port}/functions/v1/agenda-google${caminho}`;
    const assinatura = await assinarComoNetlify(
      { site_url: origemPiloto },
      { regra: { funcao: 'agenda-google', padrao: caminho } },
    );
    const enviar = (acao: string, assinado = true) =>
      clienteLoopback(url, {
        method: 'POST',
        redirect: 'error',
        headers: {
          origin: origemPiloto,
          'content-type': 'application/json',
          'x-sessao': sessao.session_id,
          cookie: 'sessao=ficticia',
          ...(assinado ? { 'x-nf-sign': assinatura } : {}),
        },
        body: JSON.stringify({ acao, ...ate }),
      });
    expect((await enviar('listar', false)).status).toBe(404);
    expect(autorizar).not.toHaveBeenCalled();
    const resposta = await enviar('listar');
    expect(resposta.status).toBe(200);
    expect(resposta.headers.get('cache-control')).toBe('private, no-store');
    expect(await resposta.json()).toEqual({ disponivel: false, conectada: false, itens: [] });
    const leituras = consulta.mock.calls.filter(([sql]) =>
      sql.includes('agenda_importacao_piloto'),
    );
    expect(leituras).toHaveLength(2);
    for (const [sql, args] of leituras) {
      expect(sql).toContain("'lista_local'");
      expect(args?.slice(0, 2)).toEqual([sessao.usuario.id, sessao.session_id]);
    }
    const consultasAposLista = consulta.mock.calls.length;
    const previa = await enviar('previa');
    expect(previa.status).toBe(503);
    expect(await previa.json()).toMatchObject({ erro: { codigo: 'servico_indisponivel' } });
    expect(autorizar).toHaveBeenCalledTimes(2);
    expect(consulta.mock.calls.some(([sql]) => sql.includes('ler_segredo_integracao_vault'))).toBe(
      false,
    );
    expect(carregarCofreNativo).not.toHaveBeenCalled();
    autorizar.mockResolvedValueOnce({ estado: 'nao_autenticado' });
    expect((await enviar('listar')).status).toBe(401);
    expect(consulta).toHaveBeenCalledTimes(consultasAposLista);
    expect(rede).not.toHaveBeenCalled();
  } finally {
    servidor.close();
    vi.doUnmock('../../../supabase/functions/_shared/edge/dependencias-edge.ts');
  }
});

it('mantém a oferta de bancada fechada mesmo em alvo hospedado com D8 compatível', async () => {
  const { chamar } = prepararHospedada();
  expect(await (await chamar(caminho, lista)).json()).toEqual({
    disponivel: false,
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

it('sem inscrição, mantém a lista local e impede início e prévia antes do Google', async () => {
  const { chamar } = preparar({ evidencias: () => null });
  expect(await (await chamar(caminho, lista)).json()).toMatchObject({
    disponivel: false,
    conectada: true,
  });
  expect((await chamar(conectar, {})).ok).toBe(false);
  expect((await chamar(caminho, { acao: 'previa', ...ate })).ok).toBe(false);
  expect(rede).not.toHaveBeenCalled();
});

it.each([
  ['sessão expirada', { sessao: { ...evidencias.sessao, vigente: false } }],
  ['concessão revogada', { sessao: { ...evidencias.sessao, vinculada: false } }],
  ['outra concessão', { sessao: { ...evidencias.sessao, concessaoId: crypto.randomUUID() } }],
  ['outro profissional', { sessao: { ...evidencias.sessao, usuarioId: crypto.randomUUID() } }],
  ['outra origem', { inscricao: { ...evidencias.inscricao, origem: 'https://localhost:55427' } }],
  ['subject ausente', { conta: { geracao: '1' } }],
  ['outra conta', { conta: { ...evidencias.conta, subject: 'outro' } }],
  ['inscrição revogada', { inscricao: { ...evidencias.inscricao, ativa: false } }],
] as const)('impede início e prévia com %s antes da rede', async (_caso, divergencia) => {
  const { chamar, consulta } = preparar({ evidencias: () => ({ ...evidencias, ...divergencia }) });
  expect((await chamar(conectar, {})).status).toBe(403);
  expect((await chamar(caminho, { acao: 'previa', ...ate })).status).toBe(403);
  expect(consulta.mock.calls.some(([, args]) => args?.[2] === 'credencial')).toBe(false);
  expect(rede).not.toHaveBeenCalled();
});

it.each([subject, 'outro-subject', undefined])(
  'valida ID token e confronta subject no retorno OAuth (%s)',
  async (sub) => {
    const { chamar, consulta } = preparar({ evidencias: () => ({ ...evidencias, conta: null }) });
    const inicio = await chamar(conectar, {});
    const destino = new URL((await inicio.json()).url);
    const cookie = inicio.headers.get('set-cookie')?.split(';')[0];
    const idToken = await new SignJWT({
      sub,
      nonce: destino.searchParams.get('nonce'),
      email: 'teste@example.test',
      email_verified: true,
    })
      .setProtectedHeader({ alg: 'RS256' })
      .setAudience('credencial-ficticia')
      .setIssuer('https://accounts.google.com')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign((await chaves).privateKey);
    rede.mockResolvedValueOnce(
      Response.json({
        access_token: 'acesso-ficticio',
        refresh_token: 'refresh-ficticio',
        id_token: idToken,
        scope: destino.searchParams.get('scope'),
      }),
    );
    const resposta = await chamar(
      `${callback}?code=ficticio&state=${destino.searchParams.get('state')}`,
      undefined,
      true,
      cookie,
    );
    expect(resposta.status).toBe(303);
    expect(resposta.headers.get('location')).toContain(
      sub === subject ? 'agenda-importacao=conectada' : 'agenda-importacao=autorizar-novamente',
    );
    expect(rede).toHaveBeenCalledTimes(1);
    expect(String(rede.mock.calls[0]?.[0])).toBe(`${stub}/google-oauth/token`);
    const conexoes = consulta.mock.calls.filter(([, args]) => args?.[2] === 'conectar');
    expect(conexoes).toHaveLength(sub === subject ? 1 : 0);
    if (sub === subject)
      expect(JSON.parse(String(conexoes[0]?.[1]?.[3]))).toMatchObject({
        inscricaoId,
        origem,
        subject,
        geracao: '1',
      });
  },
);

it.each(['mesma', 'substituída', 'revogada no refresh'] as const)(
  'vincula a prévia ao aceite com inscrição %s',
  async (caso) => {
    let ativa: typeof evidencias | null = evidencias;
    const { chamar, consulta } = preparar({ evidencias: () => ativa });
    const evento = {
      id: 'evento-ficticio',
      status: 'confirmed',
      etag: 'v1',
      summary: 'Evento privado',
      start: { dateTime: ate.inicio },
      end: { dateTime: ate.fim },
    };
    let leituras = 0;
    rede.mockImplementation(async (url) => {
      const alvo = new URL(String(url));
      expect(alvo.origin).toBe(stub);
      if (alvo.pathname === '/google-oauth/token') {
        if (leituras && caso === 'revogada no refresh') ativa = null;
        return Response.json({ access_token: 'acesso-ficticio' });
      }
      leituras++;
      return Response.json(leituras === 1 ? { accessRole: 'owner', items: [evento] } : evento);
    });
    const previa = await chamar(caminho, { acao: 'previa', ...ate });
    expect(previa.status).toBe(200);
    const { itens } = await previa.json();
    if (caso === 'substituída')
      ativa = {
        ...evidencias,
        inscricao: { ...evidencias.inscricao, inscricaoId: crypto.randomUUID() },
      };
    const resposta = await chamar(caminho, { acao: 'aceitar', comprovante: itens[0].comprovante });
    expect(resposta.status).toBe(caso === 'mesma' ? 200 : caso === 'substituída' ? 409 : 503);
    expect(leituras).toBe(caso === 'mesma' ? 2 : 1);
    const escritas = consulta.mock.calls.filter(([, args]) => args?.[2] === 'importar');
    expect(escritas).toHaveLength(caso === 'mesma' ? 1 : 0);
    if (caso === 'mesma')
      expect(JSON.parse(String(escritas[0]?.[1]?.[3]))).toMatchObject({
        inscricaoId,
        origem,
        geracao: '1',
        evento: evento.id,
        tituloCifrado: itemPrivado.tituloCifrado,
      });
  },
);

it('retira e desconecta sob autorização local mesmo sem inscrição', async () => {
  const { chamar } = preparar({ evidencias: () => null });
  expect((await chamar(caminho, { acao: 'retirar', id: itemPrivado.id })).status).toBe(200);
  expect((await chamar(caminho, { acao: 'desconectar' })).status).toBe(200);
  expect(rede).not.toHaveBeenCalled();
});

it('responde 401 à expiração confirmada pela RPC antes da prévia', async () => {
  const { chamar } = preparar({ sessaoEncerrada: true });
  expect((await chamar(caminho, { acao: 'previa', ...ate })).status).toBe(401);
  expect(rede).not.toHaveBeenCalled();
});

it('perde apenas a oferta se a inscrição mudar durante a listagem', async () => {
  let ativa = true;
  const { chamar } = preparar({
    evidencias: () => (ativa ? evidencias : null),
    aoLerOAuth: () => {
      ativa = false;
    },
    ler: () => ({ lista: { conectada: true, itens: [itemPrivado] }, geracao: '1' }),
  });
  expect(await (await chamar(caminho, lista)).json()).toMatchObject({
    disponivel: false,
    conectada: true,
    itens: [{ titulo: 'Compromisso fictício' }],
  });
  expect(rede).not.toHaveBeenCalled();
});

const alvoHospedadoFicticio = {
  origem: origemPiloto,
  ref: refPiloto,
  revisaoDeploy: 'revisao-ficticia',
  hostPooler,
};
const trio = { usuarioId: sessao.usuario.id, concessaoId, inscricaoId };
const provaHospedada = {
  ref: refPiloto,
  revisaoDeploy: alvoHospedadoFicticio.revisaoDeploy,
  rpc: 'agenda_importacao_piloto',
  originalExecutavel: false,
  inscricoesAtivas: 1,
  titular: { ...evidencias, inscricao: { ...evidencias.inscricao, origem: origemPiloto } },
  identidadeDedicada: { ...trio, subjectVerificado: subject, exclusivaParaTeste: true },
  exclusaoEspelho: {
    ...trio,
    selecao: true,
    fila: true,
    gatilhos: true,
    cron: true,
    retomada: true,
  },
};

function prepararComIngressoHospedado(opcoes: NonNullable<Parameters<typeof preparar>[0]> = {}) {
  return preparar({
    origem: origemPiloto,
    supabase: supabasePiloto,
    flag: undefined,
    evidencias: () => provaHospedada,
    selecao: { alvo: alvoHospedadoFicticio, conferirAuth: async () => true },
    ingresso: `${supabasePiloto}/functions/v1/agenda-google`,
    ...opcoes,
    opcoesD8: { tlsComCa: true, ...opcoes.opcoesD8 },
    ambiente: {
      ...fonteHospedada,
      FFCM_PILHA_SLOT: undefined,
      FFCM_INTEGRACOES_STUB_URL: undefined,
      FFCM_PROXY_ASSINATURA_MESTRA: segredoProxyFicticio,
      FFCM_AGENDA_IMPORTACAO_HOSPEDADA: 'true',
      DENO_DEPLOYMENT_ID: alvoHospedadoFicticio.revisaoDeploy,
      ...opcoes.ambiente,
    },
  });
}

const alvosIncompativeis = [
  { ingresso: 'https://outro.example.test/functions/v1/agenda-google' },
  { ingresso: `${supabasePiloto}/agenda-google` },
  { ambiente: { FFCM_APP_ORIGIN: 'https://preview.example.test' } },
  { ambiente: { SUPABASE_URL: 'https://outro.example.test' } },
  { ambiente: { FFCM_SUPABASE_URL: 'https://outro.example.test' } },
  { ambiente: { DENO_DEPLOYMENT_ID: 'revisao-anterior' } },
  { ambiente: { FFCM_INTEGRACOES_REAIS_LOCAL: '0' } },
  { ambiente: { FFCM_VAULT_DB_CA: 'invalida' } },
  { opcoesD8: { host: 'outro.pooler.supabase.com' } },
  { opcoesD8: { port: 5432 } },
  { opcoesD8: { user: 'postgres' } },
  { opcoesD8: { database: 'outro' } },
  { opcoesD8: { tlsComCa: false } },
] satisfies NonNullable<Parameters<typeof preparar>[0]>[];

it.each(alvosIncompativeis)('alvo hospedado incompatível recusa sem I/O (%j)', async (opcoes) => {
  const { chamar, abrirD8, consulta } = prepararComIngressoHospedado(opcoes);
  for (const [rota, pedido] of [
    [conectar, {}],
    [caminho, lista],
    [caminho, { acao: 'desconectar' }],
  ] as const)
    expect([404, 503]).toContain((await chamar(rota, pedido)).status);
  expect(autorizar).not.toHaveBeenCalled();
  expect(abrirD8).not.toHaveBeenCalled();
  expect(consulta).not.toHaveBeenCalled();
  expect(carregarCofreNativo).not.toHaveBeenCalled();
  expect(rede).not.toHaveBeenCalled();
});

it.each([
  { selecao: undefined },
  { selecao: { alvo: alvoHospedadoFicticio } },
  { ambiente: { FFCM_AGENDA_IMPORTACAO_HOSPEDADA: undefined } },
  { assinaturaLegada: true },
] satisfies NonNullable<Parameters<typeof preparar>[0]>[])(
  'fecha a oferta hospedada e mantém manutenção (%j)',
  async (opcoes) => {
    const { chamar, consulta } = prepararComIngressoHospedado(opcoes);
    const resposta = await chamar(caminho, lista);
    expect(await resposta.json()).toEqual({ disponivel: false, conectada: true, itens: [] });
    expect(resposta.headers.get('cache-control')).toBe('private, no-store');
    expect((await chamar(conectar, {})).status).toBe(503);
    expect((await chamar(caminho, { acao: 'retirar', id: itemPrivado.id })).status).toBe(200);
    expect((await chamar(caminho, { acao: 'desconectar' })).status).toBe(200);
    expect(consulta.mock.calls.some(([, args]) => args?.[2] === 'evidencias')).toBe(false);
    expect(rede).not.toHaveBeenCalled();
  },
);

it('confere e reutiliza um só conector no pedido, com evidências por READ COMMITTED', async () => {
  const { chamar, configurar, consulta } = prepararComIngressoHospedado();
  const resposta = await chamar(caminho, lista);
  expect(await resposta.json()).toEqual({ disponivel: true, conectada: true, itens: [] });
  expect(configurar).toHaveBeenCalledTimes(1);
  const provas = consulta.mock.calls.filter(([, args]) => args?.[2] === 'evidencias');
  expect(provas).toHaveLength(2);
  expect(
    consulta.mock.calls.filter(([sql]) => sql === 'BEGIN ISOLATION LEVEL READ COMMITTED'),
  ).toHaveLength(2);
  expect(JSON.parse(String(provas[0]?.[1]?.[3]))).toEqual({
    origem: origemPiloto,
    ref: refPiloto,
    revisaoDeploy: alvoHospedadoFicticio.revisaoDeploy,
  });
  expect(JSON.parse(String(provas[1]?.[1]?.[3])).inscricaoId).toBe(inscricaoId);
  expect(autorizar.mock.calls[0]?.[0].headers.has('x-nf-sign')).toBe(false);
  expect(rede).not.toHaveBeenCalled();
});

it('preserva o 401 se a sessão encerrar na leitura de evidências hospedada', async () => {
  const { chamar } = prepararComIngressoHospedado({
    evidencias: () => {
      throw Object.assign(new Error('AGENDA_IMPORTACAO_SESSAO_ENCERRADA'), { code: '28000' });
    },
  });
  expect((await chamar(caminho, lista)).status).toBe(401);
  expect(rede).not.toHaveBeenCalled();
});

it.each([
  'cancelado',
  'sessao perdida',
  'inscricao perdida',
  'PKCE e subject',
  'subject alheio',
] as const)('separa o ingresso do callback, o consumo do state e o retorno (%s)', async (caso) => {
  let ativa = true;
  const { chamar, consulta } = prepararComIngressoHospedado({
    evidencias: () =>
      ativa ? { ...provaHospedada, titular: { ...provaHospedada.titular, conta: null } } : null,
    aoConsumir() {
      if (caso === 'sessao perdida') autorizar.mockResolvedValue({ estado: 'nao_autenticado' });
      if (caso === 'inscricao perdida') ativa = false;
    },
  });
  const inicio = await chamar(conectar, {});
  expect(inicio.status).toBe(200);
  const url = new URL((await inicio.json()).url);
  const cookie = inicio.headers.get('set-cookie')?.split(';')[0];
  const state = url.searchParams.get('state');
  expect(state).toMatch(/^importar_[\w-]{43}$/);
  const troca = caso === 'PKCE e subject' || caso === 'subject alheio';
  if (troca) {
    const idToken = await new SignJWT({
      sub: caso === 'subject alheio' ? 'outro-subject' : subject,
      nonce: url.searchParams.get('nonce'),
      email: 'teste@example.test',
      email_verified: true,
    })
      .setProtectedHeader({ alg: 'RS256' })
      .setAudience('credencial-ficticia')
      .setIssuer('https://accounts.google.com')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign((await chaves).privateKey);
    rede.mockResolvedValueOnce(
      Response.json({
        access_token: 'acesso-ficticio',
        refresh_token: 'refresh-ficticio',
        id_token: idToken,
        scope: url.searchParams.get('scope'),
      }),
    );
  }
  const query = caso === 'cancelado' ? 'error=access_denied' : 'code=ficticio';
  const resposta = await chamar(`${callback}?${query}&state=${state}`, undefined, true, cookie);
  if (caso === 'sessao perdida') expect(resposta.status).toBe(401);
  else if (caso === 'inscricao perdida') expect(resposta.status).toBe(503);
  else expect(resposta.status).toBe(303);
  expect(rede).toHaveBeenCalledTimes(troca ? 1 : 0);
  if (troca) {
    const dados = new URLSearchParams(String(rede.mock.calls[0]?.[1]?.body));
    expect(dados.get('code_verifier')).toMatch(/^[\w-]{43}$/);
    const desafio = Buffer.from(
      await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(dados.get('code_verifier') ?? ''),
      ),
    ).toString('base64url');
    expect(desafio).toBe(url.searchParams.get('code_challenge'));
  }
  const conexoes = consulta.mock.calls.filter(([, args]) => args?.[2] === 'conectar');
  expect(conexoes).toHaveLength(caso === 'PKCE e subject' ? 1 : 0);
  const consumo = consulta.mock.calls.find(([, args]) => args?.[2] === 'consumir');
  expect(JSON.parse(String(consumo?.[1]?.[3]))).toMatchObject({
    inscricaoId,
    origem: origemPiloto,
    ref: refPiloto,
    revisaoDeploy: alvoHospedadoFicticio.revisaoDeploy,
  });
  if (caso === 'cancelado') {
    expect(resposta.headers.get('location')).toContain('agenda-importacao=cancelada');
    expect(
      (await chamar(`${callback}?${query}&state=${state}`, undefined, true, cookie)).status,
    ).toBe(503);
    expect(rede).not.toHaveBeenCalled();
  }
});

it('recusa callback pessoal sem state, duplicado ou trocado sem cair no legado', async () => {
  const { chamar, consulta } = prepararComIngressoHospedado();
  const inicio = await chamar(conectar, {});
  const cookie = inicio.headers.get('set-cookie')?.split(';')[0];
  expect(cookie).toMatch(/^__Host-ffcm-agenda-importacao=/);
  const state = new URL((await inicio.json()).url).searchParams.get('state');
  consulta.mockClear();
  for (const query of [
    '?code=ficticio',
    `?code=ficticio&state=${state}&state=${'a'.repeat(43)}`,
    `?code=ficticio&state=${'a'.repeat(43)}`,
  ])
    expect((await chamar(callback + query, undefined, true, cookie)).status).toBe(503);
  expect(consulta).not.toHaveBeenCalled();
  expect(rede).not.toHaveBeenCalled();
});

it.each([undefined, 'revisao-incompativel'])(
  'recusa callback pessoal ou sem finalidade inequívoca antes de I/O (%s)',
  async (revisao) => {
    const { chamar, configurar, abrirD8, consulta } = prepararComIngressoHospedado(
      revisao ? { ambiente: { DENO_DEPLOYMENT_ID: revisao } } : {},
    );
    const statePessoal = `importar_${'p'.repeat(43)}`;
    const stateLegado = 'l'.repeat(43);
    const pessoal = { 'x-ffcm-agenda-importacao': '1' };
    const misto = { ...pessoal, 'x-ffcm-agenda-institucional': '1' };
    const stateEspelho = `espelho_${'e'.repeat(43)}`;
    for (const [query, cookie, adicionais, status] of [
      ['', undefined, pessoal, 503],
      ['&state=invalido', undefined, pessoal, 503],
      [`&state=${stateLegado}`, undefined, undefined, 503],
      [`&state=${stateLegado}`, '__Host-ffcm-agenda=ilegivel', undefined, 503],
      ['', undefined, undefined, 503],
      [`&state=${statePessoal}`, undefined, undefined, 503],
      [`&state=${statePessoal}`, '__Host-ffcm-agenda-importacao=ilegivel', undefined, 503],
      [`&state=${stateEspelho}&state=${statePessoal}`, undefined, undefined, 503],
      [`&state=${stateEspelho}`, undefined, misto, 403],
    ] as const) {
      const resposta = await chamar(
        `${callback}?code=ficticio${query}`,
        undefined,
        true,
        cookie,
        adicionais,
      );
      expect(resposta.status).toBe(status);
      expect(resposta.headers.get('cache-control')).toBe('private, no-store');
    }
    expect(configurar).not.toHaveBeenCalled();
    expect(autorizar).not.toHaveBeenCalled();
    expect(abrirD8).not.toHaveBeenCalled();
    expect(consulta).not.toHaveBeenCalled();
    expect(carregarCofreNativo).not.toHaveBeenCalled();
    expect(rede).not.toHaveBeenCalled();
  },
);

it.each([false, true])(
  'a assinatura legada admite o callback da finalidade indicada por state e cookie (institucional=%s)',
  async (institucional) => {
    const { chamar, configurar } = prepararComIngressoHospedado({
      assinaturaLegada: true,
      catalogoLegado: true,
    });
    autorizar.mockResolvedValue({ estado: 'nao_autenticado' });
    const chavesFixture = await derivarChavesAgendaGoogle(new Uint8Array(32).fill(7));
    const state = `${institucional ? 'espelho_' : ''}${'v'.repeat(43)}`;
    const outraSessao = crypto.randomUUID();
    const cookie = await criarCookieAgenda(
      institucional ? chavesFixture.cookieEspelho : chavesFixture.cookie,
      institucional,
    ).emitir(state, outraSessao, null);
    const cookiePessoal = await criarCookieAgenda(
      chavesFixture.cookieImportacao,
      'importacao',
    ).emitir(`importar_${'p'.repeat(43)}`, sessao.session_id, null);
    const coexistentes = `${cookie.split(';')[0]}; ${cookiePessoal.split(';')[0]}`;
    const rota = `${callback}?code=ficticio&state=${state}`;

    expect(
      (
        await chamar(rota, undefined, true, coexistentes, {
          'x-ffcm-agenda-importacao': '1',
        })
      ).status,
    ).toBe(503);
    expect(configurar).not.toHaveBeenCalled();
    expect(autorizar).not.toHaveBeenCalled();

    expect((await chamar(rota, undefined, true, coexistentes)).status).toBe(401);
    expect(configurar).toHaveBeenCalledOnce();
    expect(autorizar).toHaveBeenCalledOnce();
    expect(autorizar.mock.calls[0]?.[0].headers.get('x-sessao')).toBe(outraSessao);
    expect(rede).not.toHaveBeenCalled();
  },
);
