import type { Pool } from 'pg';
import { afterEach, expect, it, vi } from 'vitest';
import { criarCifraAutenticada } from '../../../supabase/functions/_shared/cifra-autenticada.ts';
import { comporDocumentoCasoNativo } from './compor-documento-caso-nativo.ts';
import { comporOrientacaoNativa } from './compor-orientacao-nativa.ts';
import { criarEntradaDocumentoCasoNativa } from './entrada-documento-caso-nativa.ts';
import { criarEntradaOrientacaoNativa } from './entrada-orientacao-nativa.ts';

// Pré-checagem de sessão de Orientações e Documentos (fatia seguinte ao #359): a sessão
// familiar dedicada só é reconhecida na LEITURA (lista e entrega do arquivo, por GET, sem
// seletor de exportação); a escrita da família continua parando na pré-checagem. Rede
// simulada: prova só o que a Edge faz; vínculo, audiência e revogação ficam com as RPCs e com a
// prova conectada.

const origem = 'https://app.example.test';
const usuarioId = '11111111-1111-4111-8111-111111111111';
const pacienteId = '22222222-2222-4222-8222-222222222222';
const sessaoId = '33333333-3333-4333-8333-333333333333';
const documentoId = '44444444-4444-4444-8444-444444444444';
const fonte = {
  FFCM_SUPABASE_URL: 'https://projeto-ficticio.supabase.co',
  FFCM_SUPABASE_ANON_KEY: 'chave-publica',
  FFCM_APP_ORIGIN: origem,
};
/** SQL que o cofre e a configuração recebem, para afirmar que a lista da família não alcança
 * a credencial do Drive. */
const consultasBanco: string[] = [];
const query = async (sql: string, args?: string[]) => {
  consultasBanco.push(sql);
  if (sql.includes('ler_configuracao_sistema_publica'))
    return {
      rows: [
        {
          configuracao: {
            'ffcm.documentos.drive_pasta_raiz': {
              valor: 'pasta-ficticia',
              tipo: 'texto',
              versao: 1,
            },
          },
        },
      ],
    };
  if (sql.includes('ler_segredo_integracao_vault'))
    return { rows: [{ segredo: '{"credencial":"ficticia"}' }] };
  if (sql.includes('ler_chave_cifra_vault'))
    return {
      rows: [
        {
          chave: btoa(
            String.fromCharCode(...new Uint8Array(32).fill(args?.[0]?.endsWith('hmac') ? 2 : 1)),
          ),
        },
      ],
    };
  if (sql.includes('ler_chave_atestado_vault'))
    return { rows: [{ chave: new Uint8Array(32).fill(3) }] };
  return { rows: [] };
};
const pool = {
  options: { connectionTimeoutMillis: 1000, query_timeout: 1000 },
  connect: async () => ({ query, release: () => {} }),
} as unknown as Pool;
const dependencias = {
  fonte,
  pool,
  referencias: {
    keyIdAtiva: 'v1',
    referenciasCifra: { v1: 'ffcmapp.cifra.ativa' },
    referenciaHmac: 'ffcmapp.cifra.hmac',
  },
  keyIdAtestado: 'v1',
};

// Mesma chave que o cofre simulado entrega (`ler_chave_cifra_vault` → 32 bytes 0x01).
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'v1',
  chavesDeCifra: { v1: new Uint8Array(32).fill(1) },
  chaveHmac: new Uint8Array(32).fill(2),
});
const registroId = '55555555-5555-4555-8555-555555555555';
const autorId = '66666666-6666-4666-8666-666666666666';
async function documentoCompartilhado() {
  return {
    documento_id: documentoId,
    registro_id: registroId,
    paciente_id: pacienteId,
    versao: 1,
    categoria: 'Exame [TESTE]',
    origem: null,
    data_documento: null,
    audiencia: 'equipe_e_familia',
    estado: 'disponivel',
    criado_por_usuario_id: autorId,
    criado_em: new Date().toISOString(),
    conteudo: await cifra.cifrar(
      JSON.stringify({ nome_visivel: 'Anexo [TESTE].pdf', drive_file_id: 'arquivo-ficticio' }),
      {
        tabela: 'cadastro.documento_caso_versao',
        paciente_id: pacienteId,
        registro_id: registroId,
        versao: 1,
        campo: 'conteudo',
        formato: 1,
      },
    ),
  };
}

/** `dedicada`: a sessão só se resolve com `p_aceitar_familiar`. `sessaoVigente: false`: o banco
 * não resolve a sessão (encerrada, revogada, sem vínculo). `recusa`: a RPC devolve
 * `{ok:false, sem_permissao}` (outro caso, documento interno). */
function prepararRede(
  opcoes: {
    dedicada?: boolean;
    perfil?: 'familia' | 'profissional';
    sessaoVigente?: boolean;
    recusa?: boolean;
    comDocumento?: boolean;
  } = {},
) {
  const {
    dedicada = false,
    perfil = 'profissional',
    sessaoVigente = true,
    recusa = false,
    comDocumento = false,
  } = opcoes;
  consultasBanco.length = 0;
  const usuario = { id: usuarioId, aud: 'authenticated' };
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const token = `${Buffer.from('{"alg":"HS256"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: usuario.id, exp })).toString('base64url')}.ZmFrZQ`;
  const sessao = {
    access_token: token,
    refresh_token: 'ficticio',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: exp,
    user: usuario,
  };
  const cookie = `sb-projeto-ficticio-auth-token=base64-${Buffer.from(JSON.stringify(sessao)).toString('base64url')}`;
  const rede = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const caminho = new URL(String(input)).pathname;
    if (caminho === '/auth/v1/user') return Response.json(usuario);
    if (caminho === '/rest/v1/rpc/consultar_sessao_pedido_nativa') {
      const { p_aceitar_familiar } = JSON.parse(String(init?.body));
      if (!sessaoVigente || (dedicada && !p_aceitar_familiar)) return Response.json(null);
      return Response.json({
        session_id: sessaoId,
        usuario: { id: usuario.id, perfil, ativo: true, versao: 1 },
        capacidades: ['consultar_pacientes_vinculados'],
      });
    }
    if (
      caminho === '/rest/v1/rpc/orientacao_privada' ||
      caminho === '/rest/v1/rpc/documento_operacao_privada'
    ) {
      const { p_transporte } = JSON.parse(String(init?.body));
      const e = p_transporte.entrada;
      if (recusa)
        return Response.json({
          ok: false,
          erro: { codigo: 'sem_permissao' },
          request_id: e.request_id,
        });
      return Response.json(
        caminho.endsWith('orientacao_privada')
          ? { ok: true, dados: [], request_id: e.request_id }
          : {
              ok: true,
              repeticao: false,
              dados: { documentos: comDocumento ? [await documentoCompartilhado()] : [] },
              request_id: e.request_id,
            },
      );
    }
    throw new Error('Rota inesperada');
  });
  vi.stubGlobal('fetch', rede);
  const consultas = () =>
    rede.mock.calls
      .filter(([url]) => String(url).endsWith('/consultar_sessao_pedido_nativa'))
      .map(([, init]) => JSON.parse(String(init?.body)));
  const rpcs = (nome: string) =>
    rede.mock.calls
      .filter(([url]) => String(url).endsWith(`/rpc/${nome}`))
      .map(([, init]) => JSON.parse(String(init?.body)).p_transporte.entrada);
  return { cookie, consultas, rpcs };
}
afterEach(() => vi.unstubAllGlobals());

const ler = (caminho: string, cookie: string) =>
  new Request(`${origem}/api/pacientes/${pacienteId}/${caminho}`, {
    headers: { cookie, 'x-sessao': sessaoId },
  });
const orientacoes = () => criarEntradaOrientacaoNativa(dependencias);
const documentos = () => criarEntradaDocumentoCasoNativa(dependencias);

it.each(['orientacoes', 'orientacoes?apenas_vigentes=true'])(
  'família dedicada lê %s: uma consulta de sessão que aceita a família e a RPC decide',
  async (caminho) => {
    const { cookie, consultas, rpcs } = prepararRede({ dedicada: true, perfil: 'familia' });
    const resposta = await orientacoes().atender(ler(caminho, cookie));
    expect(resposta.status).toBe(200);
    expect(resposta.headers.get('cache-control')).toContain('no-store');
    expect(consultas()).toEqual([
      {
        p_request_id: expect.any(String),
        p_rota: 'GET /api/pacientes/~/orientacoes',
        p_aceitar_familiar: true,
      },
    ]);
    expect(rpcs('orientacao_privada')).toEqual([
      expect.objectContaining({
        atestado: expect.objectContaining({ operacao: 'api.ler_orientacoes' }),
      }),
    ]);
  },
);

it('família dedicada lê a relação de documentos: aceita a família e a RPC decide', async () => {
  const { cookie, consultas, rpcs } = prepararRede({ dedicada: true, perfil: 'familia' });
  const resposta = await documentos().atender(ler('documentos', cookie));
  expect(resposta.status).toBe(200);
  expect(consultas().map(({ p_aceitar_familiar }) => p_aceitar_familiar)).toEqual([true]);
  expect(rpcs('documento_operacao_privada')).toHaveLength(1);
});

it('família dedicada pede o arquivo: a sessão passa e a leitura por documento vai à RPC', async () => {
  // A RPC não devolve o documento (interno, de outro caso ou removido): 403, sem bytes.
  const { cookie, consultas, rpcs } = prepararRede({ dedicada: true, perfil: 'familia' });
  const resposta = await documentos().atender(ler(`documentos/${documentoId}/arquivo`, cookie));
  expect(resposta.status).toBe(403);
  expect(resposta.headers.get('content-disposition')).toBeNull();
  expect(consultas().map(({ p_aceitar_familiar }) => p_aceitar_familiar)).toEqual([true]);
  expect(rpcs('documento_operacao_privada')).toEqual([
    expect.objectContaining({
      documento_id: documentoId,
      atestado: expect.objectContaining({ operacao: 'api.ler_documentos' }),
    }),
  ]);
});

it.each([
  ['orientacoes', orientacoes],
  ['documentos', documentos],
  [`documentos/${documentoId}/arquivo`, documentos],
] as const)(
  'sessão que o banco não resolve (encerrada, revogada, sem vínculo) para em 401 antes da RPC (%s)',
  async (caminho, entrada) => {
    const { cookie, rpcs } = prepararRede({
      dedicada: true,
      perfil: 'familia',
      sessaoVigente: false,
    });
    const resposta = await entrada().atender(ler(caminho, cookie));
    expect(resposta.status).toBe(401);
    expect([...rpcs('orientacao_privada'), ...rpcs('documento_operacao_privada')]).toHaveLength(0);
  },
);

it.each([
  ['orientacoes', orientacoes],
  ['documentos', documentos],
] as const)(
  'recusa da RPC (outro caso, vínculo revogado) vira 403 sem dados (%s)',
  async (caminho, entrada) => {
    const { cookie } = prepararRede({ dedicada: true, perfil: 'familia', recusa: true });
    const resposta = await entrada().atender(ler(caminho, cookie));
    expect(resposta.status).toBe(403);
    expect(await resposta.json()).not.toHaveProperty('dados');
  },
);

it('a escrita da família em orientações não aceita a sessão familiar: 401 antes da RPC', async () => {
  const { cookie, consultas, rpcs } = prepararRede({ dedicada: true, perfil: 'familia' });
  const pedido = new Request(`${origem}/api/pacientes/${pacienteId}/orientacoes`, {
    method: 'POST',
    headers: { cookie, 'x-sessao': sessaoId, origin: origem },
  });
  const resultado = await comporOrientacaoNativa(
    pedido,
    { operacao: 'gravar', paciente_id: pacienteId } as Parameters<typeof comporOrientacaoNativa>[1],
    dependencias,
  );
  expect(resultado).toMatchObject({ ok: false, erro: { codigo: 'nao_autenticado' } });
  expect(consultas().map(({ p_aceitar_familiar }) => p_aceitar_familiar)).toEqual([false]);
  expect(rpcs('orientacao_privada')).toHaveLength(0);
});

it('a escrita da família em documentos não aceita a sessão familiar: 401 antes da RPC', async () => {
  const { cookie, consultas, rpcs } = prepararRede({ dedicada: true, perfil: 'familia' });
  const pedido = new Request(`${origem}/api/pacientes/${pacienteId}/documentos`, {
    method: 'POST',
    headers: { cookie, 'x-sessao': sessaoId, origin: origem },
  });
  const resultado = await comporDocumentoCasoNativo(
    pedido,
    { operacao: 'gravar', paciente_id: pacienteId } as Parameters<
      typeof comporDocumentoCasoNativo
    >[1],
    dependencias,
  );
  expect(resultado).toMatchObject({ ok: false, erro: { codigo: 'nao_autenticado' } });
  expect(consultas().map(({ p_aceitar_familiar }) => p_aceitar_familiar)).toEqual([false]);
  expect(rpcs('documento_operacao_privada')).toHaveLength(0);
});

it.each([
  ['orientacoes', orientacoes],
  ['documentos', documentos],
] as const)(
  'a leitura com seletor de exportação não aceita a sessão familiar (%s)',
  async (caminho, entrada) => {
    // O seletor só existe na composição da exportação; a entrada HTTP nem o aceita.
    const { cookie, consultas } = prepararRede({ dedicada: true, perfil: 'familia' });
    const pedido = ler(caminho, cookie);
    const comando = {
      operacao: 'ler',
      paciente_id: pacienteId,
      registro_id_exportacao: documentoId,
      versao_exportacao: 1,
    } as never;
    const resultado =
      entrada === orientacoes
        ? await comporOrientacaoNativa(pedido, comando, dependencias)
        : await comporDocumentoCasoNativo(pedido, comando, dependencias);
    expect(resultado).toMatchObject({ ok: false, erro: { codigo: 'nao_autenticado' } });
    expect(consultas().map(({ p_aceitar_familiar }) => p_aceitar_familiar)).toEqual([false]);
  },
);

it.each([
  ['orientacoes', orientacoes],
  ['documentos', documentos],
] as const)('a equipe segue pelo mesmo caminho até a RPC (%s)', async (caminho, entrada) => {
  const { cookie, consultas } = prepararRede({ perfil: 'profissional' });
  const resposta = await entrada().atender(ler(caminho, cookie));
  expect(resposta.status).toBe(200);
  expect(consultas()).toHaveLength(1);
});

it.each([
  ['dedicada', true],
  ['gerenciada', false],
] as const)(
  'família (%s) recebe a relação sem identificador do Drive, autor nem compartilhamento',
  async (_tipo, dedicada) => {
    const { cookie } = prepararRede({ dedicada, perfil: 'familia', comDocumento: true });
    const resposta = await documentos().atender(ler('documentos', cookie));
    expect(resposta.status).toBe(200);
    const { dados } = await resposta.json();
    expect(dados.documentos).toHaveLength(1);
    const [documento] = dados.documentos;
    expect(documento).toMatchObject({
      documento_id: documentoId,
      nome_visivel: 'Anexo [TESTE].pdf',
      audiencia: 'equipe_e_familia',
    });
    expect(documento).not.toHaveProperty('drive_file_id');
    expect(documento).not.toHaveProperty('criado_por_usuario_id');
    expect(documento).not.toHaveProperty('compartilhamento');
    // Nem a configuração do Drive nem a credencial: a lista da família não alcança o Google.
    expect(consultasBanco.some((sql) => sql.includes('ler_segredo_integracao_vault'))).toBe(false);
    expect(consultasBanco.some((sql) => sql.includes('ler_configuracao_sistema_publica'))).toBe(
      false,
    );
  },
);

it('a equipe continua recebendo identificador do Drive, autor e compartilhamento', async () => {
  const { cookie } = prepararRede({ perfil: 'profissional', comDocumento: true });
  const resposta = await documentos().atender(ler('documentos', cookie));
  expect(resposta.status).toBe(200);
  const [documento] = (await resposta.json()).dados.documentos;
  expect(documento).toMatchObject({
    drive_file_id: 'arquivo-ficticio',
    criado_por_usuario_id: autorId,
    compartilhamento: expect.any(String),
  });
  expect(consultasBanco.some((sql) => sql.includes('ler_segredo_integracao_vault'))).toBe(true);
});
