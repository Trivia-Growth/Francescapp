import type { Pool } from 'pg';
import { afterEach, expect, it, vi } from 'vitest';
import { criarEntradaDiarioNativa } from './entrada-diario-nativa.ts';

// Pré-checagem de sessão do Diário (item 106): a sessão familiar dedicada precisa chegar à
// RPC, que é quem autoriza. Rede simulada: prova só o que a Edge faz com a resposta; vínculo,
// audiência e revogação são provados no banco (`diario_operacoes_local.sql`) e na prova
// conectada.

const origem = 'https://app.example.test';
const usuarioId = '11111111-1111-4111-8111-111111111111';
const pacienteId = '22222222-2222-4222-8222-222222222222';
const sessaoId = '33333333-3333-4333-8333-333333333333';
const chave = '44444444-4444-4444-8444-444444444444';
const fonte = {
  FFCM_SUPABASE_URL: 'https://projeto-ficticio.supabase.co',
  FFCM_SUPABASE_ANON_KEY: 'chave-publica',
  FFCM_APP_ORIGIN: origem,
};
const query = async (sql: string, args?: string[]) => {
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

/** `recusa`: a RPC devolve `{ok:false, sem_permissao}` (sem vínculo com o paciente, vínculo
 * revogado). `excecao`: a RPC lança `22023 ENTRADA_INVALIDA`, como faz para o que o papel não
 * pode gravar (tipo, audiência, `tarefa_id`, `responde_registro_id`). `falha`: outra exceção do
 * banco (rede, tempo), que continua incerta. */
type Banco = 'aceita' | 'recusa' | 'excecao' | 'falha';

/** `dedicada`: a sessão só se resolve com `p_aceitar_familiar` (família, senha, conta não
 * gerenciada). `sessaoVigente: false`: o banco não resolve a sessão de jeito nenhum (sessão
 * encerrada ou revogada, ou sem vínculo vigente). `banco`: decisão da RPC do Diário. */
function prepararRede(
  opcoes: {
    dedicada?: boolean;
    perfil?: 'familia' | 'profissional' | 'financeiro';
    sessaoVigente?: boolean;
    banco?: Banco;
  } = {},
) {
  const {
    dedicada = false,
    perfil = 'profissional',
    sessaoVigente = true,
    banco = 'aceita',
  } = opcoes;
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
    if (caminho === '/rest/v1/rpc/diario_privado') {
      const { p_transporte } = JSON.parse(String(init?.body));
      const e = p_transporte.entrada;
      if (banco === 'excecao')
        return Response.json(
          { code: '22023', message: 'ENTRADA_INVALIDA', details: null, hint: null },
          { status: 400 },
        );
      if (banco === 'falha')
        return Response.json(
          { code: '57014', message: 'canceling statement', details: null, hint: null },
          { status: 500 },
        );
      if (banco === 'recusa')
        return Response.json({
          ok: false,
          erro: { codigo: 'sem_permissao' },
          request_id: e.request_id,
        });
      if (e.atestado.operacao === 'api.ler_diario')
        return Response.json({ ok: true, repeticao: false, dados: [], request_id: e.request_id });
      // Gravação: devolve o que entrou, como o banco faz com a versão criada.
      return Response.json({
        ok: true,
        repeticao: false,
        request_id: e.request_id,
        dados: {
          registro_id: e.registro_id,
          diario_registro_id: e.diario_registro_id,
          paciente_id: e.paciente_id,
          tipo: e.tipo,
          autor_usuario_id: usuarioId,
          versao: 1,
          estado: e.estado,
          audiencia: e.audiencia,
          atencao: e.atencao,
          retorno_solicitado: e.retorno_solicitado,
          origem_conteudo: e.origem_conteudo,
          responde_registro_id: null,
          tarefa_id: null,
          conteudo: e.conteudo,
          justificativa: null,
          criado_em: new Date().toISOString(),
          consultas: 0,
        },
      });
    }
    throw new Error('Rota inesperada');
  });
  vi.stubGlobal('fetch', rede);
  const consultas = () =>
    rede.mock.calls
      .filter(([url]) => String(url).endsWith('/consultar_sessao_pedido_nativa'))
      .map(([, init]) => JSON.parse(String(init?.body)));
  const operacoesDiario = () =>
    rede.mock.calls
      .filter(([url]) => String(url).endsWith('/rpc/diario_privado'))
      .map(([, init]) => JSON.parse(String(init?.body)).p_transporte.entrada);
  return { cookie, rede, consultas, operacoesDiario };
}
afterEach(() => vi.unstubAllGlobals());

const caminho = `${origem}/api/pacientes/${pacienteId}/diario`;
const relato = {
  versao_esperada: 0,
  tipo: 'relato_familiar',
  estado: 'publicado',
  audiencia: 'equipe',
  atencao: false,
  retorno_solicitado: false,
  origem_conteudo: 'texto',
  conteudo: { dataAcontecimento: '2026-12-01', descricao: 'Relato fictício [TESTE]' },
};
const ler = (cookie: string) => new Request(caminho, { headers: { cookie, 'x-sessao': sessaoId } });
const gravar = (cookie: string, origin: string | null = origem) => {
  const headers = new Headers({
    cookie,
    'x-sessao': sessaoId,
    'x-chave-idempotencia': chave,
    'content-type': 'application/json',
  });
  if (origin) headers.set('origin', origin);
  return new Request(caminho, { method: 'POST', headers, body: JSON.stringify(relato) });
};

it('família com sessão dedicada lê o Diário: a pré-checagem aceita e a RPC decide', async () => {
  const { cookie, rede, consultas, operacoesDiario } = prepararRede({
    dedicada: true,
    perfil: 'familia',
  });
  const resposta = await criarEntradaDiarioNativa(dependencias).atender(ler(cookie));
  expect(resposta.status).toBe(200);
  expect(resposta.headers.get('cache-control')).toBe('private, no-store');
  expect(await resposta.json()).toMatchObject({ dados: [] });
  // Uma autenticação por leitura: um Auth, uma consulta de sessão, uma RPC.
  expect(rede.mock.calls.filter(([url]) => String(url).endsWith('/auth/v1/user'))).toHaveLength(1);
  expect(consultas()).toEqual([
    {
      p_request_id: expect.any(String),
      p_rota: 'GET /api/pacientes/~/diario',
      p_aceitar_familiar: true,
    },
  ]);
  expect(operacoesDiario()).toEqual([
    expect.objectContaining({
      paciente_id: pacienteId,
      atestado: expect.objectContaining({ operacao: 'api.ler_diario' }),
    }),
  ]);
});

it('família grava o próprio relato pela mesma RPC, com a sessão reconferida depois', async () => {
  const { cookie, consultas, operacoesDiario } = prepararRede({
    dedicada: true,
    perfil: 'familia',
  });
  const resposta = await criarEntradaDiarioNativa(dependencias).atender(gravar(cookie));
  expect(resposta.status).toBe(200);
  expect(await resposta.json()).toMatchObject({
    dados: { tipo: 'relato_familiar', audiencia: 'equipe', conteudo: relato.conteudo },
  });
  // Escrita não reaproveita a primeira autenticação: revalida depois da RPC.
  expect(consultas().map(({ p_aceitar_familiar }) => p_aceitar_familiar)).toEqual([true, true]);
  expect(operacoesDiario()).toEqual([
    expect.objectContaining({
      tipo: 'relato_familiar',
      audiencia: 'equipe',
      atestado: expect.objectContaining({ operacao: 'api.gravar_diario' }),
    }),
  ]);
});

it.each([
  ['GET', ler],
  ['POST', (cookie: string) => gravar(cookie)],
] as const)(
  'sessão que o banco não resolve (encerrada, revogada ou sem vínculo) para em 401 antes da RPC (%s)',
  async (_metodo, montar) => {
    const { cookie, operacoesDiario } = prepararRede({
      dedicada: true,
      perfil: 'familia',
      sessaoVigente: false,
    });
    const resposta = await criarEntradaDiarioNativa(dependencias).atender(montar(cookie));
    expect(resposta.status).toBe(401);
    expect(resposta.headers.get('cache-control')).toBe('private, no-store');
    expect(operacoesDiario()).toHaveLength(0);
  },
);

it.each([
  ['GET', ler],
  ['POST', (cookie: string) => gravar(cookie)],
] as const)(
  'recusa da RPC por vínculo (outro paciente, vínculo revogado) vira 403 sem dados (%s)',
  async (_metodo, montar) => {
    const { cookie, operacoesDiario } = prepararRede({
      dedicada: true,
      perfil: 'familia',
      banco: 'recusa',
    });
    const resposta = await criarEntradaDiarioNativa(dependencias).atender(montar(cookie));
    expect(resposta.status).toBe(403);
    const corpo = await resposta.json();
    expect(corpo).not.toHaveProperty('dados');
    expect(corpo).toMatchObject({ erro: { codigo: 'sem_permissao' } });
    expect(operacoesDiario()).toHaveLength(1);
  },
);

it.each([
  ['GET', ler],
  ['POST', (cookie: string) => gravar(cookie)],
] as const)(
  'exceção 22023 da RPC é recusa definitiva: 422 entrada_invalida, sem reenvio nem perda de acesso (%s)',
  async (_metodo, montar) => {
    const { cookie, operacoesDiario } = prepararRede({
      dedicada: true,
      perfil: 'familia',
      banco: 'excecao',
    });
    const resposta = await criarEntradaDiarioNativa(dependencias).atender(montar(cookie));
    // 422 e não 401/403: a tela não trata como perda de acesso e mantém o texto digitado.
    expect(resposta.status).toBe(422);
    expect(resposta.headers.get('cache-control')).toBe('private, no-store');
    const corpo = await resposta.json();
    expect(corpo).not.toHaveProperty('dados');
    expect(corpo).toMatchObject({ erro: { codigo: 'entrada_invalida' } });
    expect(operacoesDiario()).toHaveLength(1);
  },
);

it.each([
  ['GET', ler, 'servico_indisponivel'],
  ['POST', (cookie: string) => gravar(cookie), 'pendencia_externa'],
] as const)(
  'outra exceção do banco continua incerta (%s → %s)',
  async (_metodo, montar, codigo) => {
    const { cookie } = prepararRede({ dedicada: true, perfil: 'familia', banco: 'falha' });
    const resposta = await criarEntradaDiarioNativa(dependencias).atender(montar(cookie));
    expect(resposta.status).toBe(503);
    expect(await resposta.json()).toMatchObject({ erro: { codigo } });
  },
);

it('escrita da família sem a origem do aplicativo para antes de qualquer ida à rede', async () => {
  const { cookie, rede } = prepararRede({ dedicada: true, perfil: 'familia' });
  const resposta = await criarEntradaDiarioNativa(dependencias).atender(gravar(cookie, null));
  expect(resposta.status).toBe(401);
  expect(rede).not.toHaveBeenCalled();
});

it.each(['profissional', 'financeiro'] as const)(
  'sessão de equipe (%s) segue pelo mesmo caminho: chega à RPC, que decide',
  async (perfil) => {
    const { cookie, consultas, operacoesDiario } = prepararRede({ perfil });
    const resposta = await criarEntradaDiarioNativa(dependencias).atender(ler(cookie));
    expect(resposta.status).toBe(200);
    expect(consultas()).toHaveLength(1);
    expect(operacoesDiario()).toHaveLength(1);
  },
);
