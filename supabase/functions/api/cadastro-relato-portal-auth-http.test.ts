import { afterEach, expect, it, vi } from 'vitest';
import {
  cookiesDaSessao,
  nomeCookieSessao,
} from '../../../netlify/functions/_shared/auth-nativo/sessao-cookie.ts';
import {
  funcaoPublicada,
  tabelaEncaminhamentoApi,
} from '../../../netlify/functions/_shared/encaminhamento-api.ts';
import {
  andamentoCadastroRelatoPortalSchema,
  caminhoCadastroRelatoPortal,
  type ComandoCadastroRelatoPortal,
} from '../../../packages/contracts/src/cadastro-relato-portal.ts';
import { uuidSchema } from '../../../packages/contracts/src/comum.ts';
import { mensagensErro } from '../../../packages/contracts/src/erros.ts';
import { jws } from '../../../scripts/paridade-edge/sessao-ficticia.ts';
import { cabecalhoAssinaturaProxy } from '../_shared/edge/assinatura-proxy.ts';
import {
  assinarComoNetlify,
  fonteComSegredoProxy,
  origemFicticia,
} from '../_shared/edge/assinatura-proxy.teste-apoio.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';
import { criarRotaCadastroRelatoPortal } from './cadastro-relato-portal.ts';

const abrirCofre = vi.fn();
vi.mock('../_shared/edge/conexao-supavisor.ts', () => ({
  criarConexaoSupavisor: () => ({
    options: { connectionTimeoutMillis: 5_000, query_timeout: 15_000 },
    connect: abrirCofre,
  }),
}));

const supabase = 'https://supabase.example.test';
const paciente = '11000000-0000-4000-8000-000000000001';
const ator = '11000000-0000-4000-8000-000000000002';
const sessao = '11000000-0000-4000-8000-000000000003';
const outraSessao = '11000000-0000-4000-8000-000000000004';
const vinculo = '11000000-0000-4000-8000-000000000005';
const novoVinculo = '11000000-0000-4000-8000-000000000006';
const padrao = caminhoCadastroRelatoPortal;
const rota = tabelaEncaminhamentoApi.find((linha) => linha.padrao === padrao);
if (!rota) throw new Error('[TESTE] Rewrite do Portal ausente.');
const funcao = funcaoPublicada(rota);
const fonte = {
  ...fonteComSegredoProxy,
  FFCM_CADASTRO_RELATO_PORTAL_ATIVADO: 'true',
  FFCM_TOKEN_LOCAL: 'false',
  FFCM_SERVER_TIMING: 'cabecalho',
  FFCM_SUPABASE_URL: supabase,
  FFCM_SUPABASE_ANON_KEY: 'chave-anon-ficticia',
  FFCM_VAULT_CIFRA_KEY_ID: 'teste',
  FFCM_VAULT_ATESTADO_KEY_ID: 'teste',
  FFCM_VAULT_CIFRA_REFERENCIAS: 'teste=ffcmapp.cifra.teste',
  FFCM_VAULT_HMAC_REFERENCIA: 'ffcmapp.cifra.hmac-teste',
  FFCM_VAULT_DB_HOST: '127.0.0.1',
  FFCM_VAULT_DB_PORT: '55425',
  FFCM_VAULT_DB_NAME: 'postgres',
  FFCM_VAULT_DB_USER: 'ffcmapp_vault_login',
  FFCM_VAULT_DB_PASSWORD: 'senha-ficticia',
};

async function simular(authAceita: boolean, consultaConfirmacaoDisponivel = true) {
  const expiraEm = Math.floor(Date.now() / 1_000) + 600;
  const token = jws({ sub: ator, session_id: sessao, exp: expiraEm }, 'chave-ficticia');
  const cookie = cookiesDaSessao(
    nomeCookieSessao(new URL(supabase), null),
    {
      access_token: token,
      refresh_token: 'refresh-ficticio',
      expires_at: expiraEm,
    },
    [],
  )
    .map(({ name, value }) => `${name}=${value}`)
    .join('; ');
  abrirCofre.mockResolvedValue({
    query: async (_consulta: string, [referencia]: string[] = []) => {
      if (!referencia) return { rows: [] };
      const chave = Uint8Array.from({ length: 32 }, (_, i) =>
        referencia.charCodeAt(i % referencia.length),
      );
      return {
        rows: [
          {
            chave: referencia.startsWith('ffcmapp.atestado.')
              ? chave
              : btoa(String.fromCharCode(...chave)),
          },
        ],
      };
    },
    release: async () => {},
  });
  const chamadas: string[] = [];
  const sessoesAtestadas: string[] = [];
  const gravacoes: string[] = [];
  let vinculoAtual: string | null = vinculo;
  let relogio = 0;
  const rascunhos = new Map<
    string,
    {
      comandoId: string;
      revisao: { id: string; versao: number };
      conteudo: unknown;
      usadoEm: number;
    }
  >();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
      const pedido = new Request(entrada, init);
      const url = new URL(pedido.url);
      expect(url.origin).toBe(supabase);
      expect(pedido.headers.get('authorization') === `Bearer ${token}`).toBe(true);
      if (url.pathname === '/auth/v1/user') {
        chamadas.push('auth');
        return authAceita
          ? Response.json({ id: ator, aud: 'authenticated', role: 'authenticated' })
          : Response.json(
              { code: 'user_not_found', msg: 'Usuário fictício ausente na instância padrão.' },
              { status: 403 },
            );
      }
      expect(url.pathname).toBe('/rest/v1/rpc/cadastro_relato_portal');
      chamadas.push('rpc');
      const { p_transporte: transporte } = await pedido.json();
      const atestado = transporte.entrada.atestado;
      expect(atestado.usuario_id).toBe(ator);
      sessoesAtestadas.push(atestado.session_id);
      // Dublê da RPC para observar as gravações. O SQL real tem a prova conectada própria.
      const { acao, id, versao_esperada, comando_id, vinculo_id, conteudo } = transporte.entrada;
      if (atestado.session_id !== sessao || !vinculoAtual)
        return Response.json({ erro: { codigo: 'sem_permissao' } });
      if (acao === 'consultar_confirmacao' && !consultaConfirmacaoDisponivel)
        return Response.json({ erro: { codigo: 'sem_permissao' } });
      const anterior = rascunhos.get(vinculoAtual);
      if (acao === 'salvar') {
        gravacoes.push(vinculo_id);
        expect(atestado.operacao).toBe('cadastro_relato_portal.salvar');
        expect(transporte.entrada).not.toHaveProperty('prova_conferencia');
        if (vinculo_id !== vinculoAtual)
          return Response.json({ erro: { codigo: 'sem_permissao' } });
        if (versao_esperada > 0 && anterior?.revisao.id !== id)
          return Response.json({ erro: { codigo: 'conflito_versao' } });
        if (anterior && anterior.comandoId === comando_id) {
          if (anterior.revisao.versao !== versao_esperada + 1)
            return Response.json({ erro: { codigo: 'conflito_idempotencia' } });
        } else {
          if ((anterior?.revisao.versao ?? 0) !== versao_esperada)
            return Response.json({ erro: { codigo: 'conflito_versao' } });
          rascunhos.set(vinculoAtual, {
            comandoId: comando_id,
            revisao: { id, versao: versao_esperada + 1 },
            conteudo,
            usadoEm: ++relogio,
          });
        }
      } else {
        expect(['consultar', 'consultar_confirmacao']).toContain(acao);
        expect(atestado.operacao).toBe(`cadastro_relato_portal.${acao}`);
        // A RPC de consulta comum conta como uso quando já existe rascunho.
        if (acao === 'consultar' && anterior) anterior.usadoEm = ++relogio;
      }
      const atual = rascunhos.get(vinculoAtual);
      const escopo = { paciente_id: paciente, vinculo_id: vinculoAtual };
      return Response.json(
        atual
          ? { estado: 'rascunho', ...escopo, revisao: atual.revisao, conteudo: atual.conteudo }
          : { estado: 'inicial', ...escopo },
      );
    }),
  );
  const borda = criarFuncaoEdge(
    {
      nome: funcao,
      caminhos: [padrao],
      atender: criarRotaCadastroRelatoPortal(fonte),
    },
    fonte,
  );
  const assinatura = await assinarComoNetlify({}, { regra: { funcao, padrao } });
  return {
    chamadas,
    sessoesAtestadas,
    gravacoes,
    capturarRascunho: (id: string) => structuredClone(rascunhos.get(id)),
    definirVinculo: (id: string | null) => {
      vinculoAtual = id;
    },
    pedir: (sid: string, comando?: ComandoCadastroRelatoPortal) =>
      borda(
        new Request(`${origemFicticia}/${funcao}${padrao.replace(':paciente_id', paciente)}`, {
          headers: {
            [cabecalhoAssinaturaProxy]: assinatura,
            Cookie: cookie,
            'X-Sessao': sid,
            ...(comando ? { Origin: origemFicticia, 'Content-Type': 'application/json' } : {}),
          },
          method: comando ? 'POST' : 'GET',
          ...(comando ? { body: JSON.stringify(comando) } : {}),
        }),
      ),
  };
}

function privada(resposta: Response, etapas: string[]) {
  expect(resposta.headers.get('cache-control')).toBe('private, no-store');
  expect(resposta.headers.get('x-content-type-options')).toBe('nosniff');
  expect(resposta.headers.get('referrer-policy')).toBe('no-referrer');
  expect(resposta.headers.has('set-cookie')).toBe(false);
  expect(
    resposta.headers
      .get('server-timing')
      ?.split(', ')
      .map((metrica) => metrica.split(';')[0]),
  ).toEqual(etapas);
}

afterEach(() => {
  abrirCofre.mockReset();
  vi.unstubAllGlobals();
});

it('traduz user_not_found do GoTrue em 401 antes de abrir o cofre ou chamar a RPC', async () => {
  const prova = await simular(false);
  for (const sid of [sessao, outraSessao]) {
    const resposta = await prova.pedir(sid);
    expect(resposta.status).toBe(401);
    privada(resposta, ['borda', 'auth', 'total']);
    const json = await resposta.json();
    expect(json).toEqual({
      erro: { codigo: 'nao_autenticado', mensagem: mensagensErro.nao_autenticado },
      request_id: expect.any(String),
    });
    expect(uuidSchema.safeParse(json.request_id).success).toBe(true);
  }
  expect(prova.chamadas).toEqual(['auth', 'auth']);
  expect(abrirCofre).not.toHaveBeenCalled();
});

it('encaminha a sessão divergente ao atestado em getUser e traduz sem_permissao da RPC em 403', async () => {
  const prova = await simular(true);
  const etapas = ['borda', 'auth', 'cofre', 'rpc', 'total'];
  const controle = await prova.pedir(sessao);
  expect(controle.status).toBe(200);
  privada(controle, etapas);
  const inicial = await controle.json();
  expect(inicial).toEqual({
    dados: {
      estado: 'inicial',
      paciente_id: paciente,
      conferencia: {
        comando_id: expect.any(String),
        prova: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      },
    },
    request_id: expect.any(String),
  });
  expect(uuidSchema.safeParse(inicial.request_id).success).toBe(true);

  const resposta = await prova.pedir(outraSessao);
  expect(resposta.status).toBe(403);
  privada(resposta, etapas);
  const json = await resposta.json();
  expect(json).toEqual({
    erro: { codigo: 'sem_permissao', mensagem: mensagensErro.sem_permissao },
    request_id: expect.any(String),
  });
  expect(uuidSchema.safeParse(json.request_id).success).toBe(true);
  expect(prova.chamadas).toEqual(['auth', 'rpc', 'auth', 'rpc']);
  expect(prova.sessoesAtestadas).toEqual([sessao, outraSessao]);
});

it('aceita retry da conferência no mesmo vínculo e exige outra conferência após reconcessão', async () => {
  const prova = await simular(true);
  const lerAndamento = async (resposta: Response) => {
    expect(resposta.status).toBe(200);
    expect(resposta.headers.get('cache-control')).toBe('private, no-store');
    return andamentoCadastroRelatoPortalSchema.parse((await resposta.json()).dados);
  };
  const confirmar = async () => {
    const estado = await lerAndamento(await prova.pedir(sessao));
    if (estado.estado !== 'inicial') throw new Error('[TESTE] Esperava nova conferência.');
    return {
      acao: 'salvar',
      revisao: null,
      texto: '',
      comando_id: estado.conferencia.comando_id,
      prova_conferencia: estado.conferencia.prova,
    } as const;
  };
  const confirmacao = await confirmar();
  const primeira = await prova.pedir(sessao, confirmacao);
  expect(primeira.status).toBe(200); // O cliente perde essa resposta.
  const retry = await lerAndamento(await prova.pedir(sessao, confirmacao));
  expect(retry).toEqual(await lerAndamento(primeira));
  if (retry.estado !== 'rascunho') throw new Error('[TESTE] Esperava a revisão salva.');
  expect(prova.gravacoes).toEqual([vinculo, vinculo]);

  prova.definirVinculo(null);
  expect((await prova.pedir(sessao, confirmacao)).status).toBe(403);
  prova.definirVinculo(novoVinculo);
  const recusado = await prova.pedir(sessao, confirmacao);
  expect(recusado.status).toBe(409);
  expect((await recusado.json()).erro.codigo).toBe('conflito_versao');
  expect(prova.gravacoes).toEqual([vinculo, vinculo]);
  const novaConfirmacao = await confirmar();
  expect(novaConfirmacao.comando_id).not.toBe(confirmacao.comando_id);
  const idAlterado = await prova.pedir(sessao, {
    ...novaConfirmacao,
    comando_id: confirmacao.comando_id,
  });
  expect(idAlterado.status).toBe(409);
  expect(prova.gravacoes).toEqual([vinculo, vinculo]);
  const salvo = await lerAndamento(await prova.pedir(sessao, novaConfirmacao));
  expect(salvo).toMatchObject({ estado: 'rascunho', texto: '', revisao: { versao: 1 } });
  expect(salvo).not.toMatchObject({ revisao: { id: retry.revisao.id } });
  expect(prova.gravacoes).toEqual([vinculo, vinculo, novoVinculo]);
});

it('recusa a conferência, a gravação e o envio antigos sem renovar o uso no vínculo novo', async () => {
  const ambiente = await simular(true);
  const ler = async (resposta: Response) => {
    expect(resposta.status).toBe(200);
    return andamentoCadastroRelatoPortalSchema.parse((await resposta.json()).dados);
  };
  const confirmar = async () => {
    const inicial = await ler(await ambiente.pedir(sessao));
    if (inicial.estado !== 'inicial') throw new Error('[TESTE] Esperava a conferência inicial.');
    return {
      acao: 'salvar',
      revisao: null,
      texto: '[TESTE] Mesmo relato nos dois vínculos.',
      comando_id: inicial.conferencia.comando_id,
      prova_conferencia: inicial.conferencia.prova,
    } as const;
  };
  const comandoAntigo = await confirmar();
  const antigo = await ler(await ambiente.pedir(sessao, comandoAntigo));
  if (antigo.estado !== 'rascunho' || !antigo.orientacao)
    throw new Error('[TESTE] Esperava rascunho orientado no vínculo anterior.');
  ambiente.definirVinculo(novoVinculo);
  const nova = await confirmar();
  const salvo = await ler(await ambiente.pedir(sessao, nova));
  expect(salvo.estado).toBe('rascunho');
  expect(salvo).not.toMatchObject({ revisao: ambiente.capturarRascunho(vinculo)?.revisao });
  const antes = ambiente.capturarRascunho(novoVinculo);
  expect(antes).toBeDefined();
  const comandosAntigos: ComandoCadastroRelatoPortal[] = [
    comandoAntigo,
    {
      acao: 'salvar',
      comando_id: crypto.randomUUID(),
      revisao: antigo.revisao,
      texto: antigo.texto,
      respostas: { ...antigo.orientacao.escolhas, versao: antigo.orientacao.definicao.versao },
    },
    { acao: 'enviar', revisao: antigo.revisao },
  ];
  for (const comando of comandosAntigos) {
    const resposta = await ambiente.pedir(sessao, comando);
    expect(resposta.status).toBe(409);
    expect(await resposta.json()).toEqual({
      erro: { codigo: 'conflito_versao', mensagem: mensagensErro.conflito_versao },
      request_id: expect.any(String),
    });
    // Captura direta da linha simulada, sem GET entre as observações.
    expect(ambiente.capturarRascunho(novoVinculo)).toEqual(antes);
  }
  expect(ambiente.gravacoes).toEqual([vinculo, novoVinculo]);
  expect(salvo).toMatchObject({
    estado: 'rascunho',
    texto: comandoAntigo.texto,
    revisao: antes?.revisao,
  });
  expect(salvo).not.toHaveProperty('recibo');
  expect(antigo).toMatchObject({ texto: comandoAntigo.texto });
  expect(await ler(await ambiente.pedir(sessao))).toEqual(salvo);
  expect(ambiente.capturarRascunho(novoVinculo)?.usadoEm).toBeGreaterThan(antes?.usadoEm ?? 0);
});

it('preserva a revisão vigente em conflitos do mesmo vínculo e aceita a repetição legítima', async () => {
  const ambiente = await simular(true);
  const ler = async (resposta: Response) => {
    expect(resposta.status).toBe(200);
    return andamentoCadastroRelatoPortalSchema.parse((await resposta.json()).dados);
  };
  const inicial = await ler(await ambiente.pedir(sessao));
  if (inicial.estado !== 'inicial') throw new Error('[TESTE] Esperava a conferência inicial.');
  const primeira = await ler(
    await ambiente.pedir(sessao, {
      acao: 'salvar',
      revisao: null,
      texto: '[TESTE] Primeira revisão.',
      comando_id: inicial.conferencia.comando_id,
      prova_conferencia: inicial.conferencia.prova,
    }),
  );
  if (primeira.estado !== 'rascunho' || !primeira.orientacao)
    throw new Error('[TESTE] Esperava o rascunho confirmado.');
  const gravar: ComandoCadastroRelatoPortal = {
    acao: 'salvar',
    revisao: primeira.revisao,
    texto: '[TESTE] Segunda revisão.',
    comando_id: crypto.randomUUID(),
    respostas: { ...primeira.orientacao.escolhas, versao: primeira.orientacao.definicao.versao },
  };
  const atual = await ler(await ambiente.pedir(sessao, gravar));
  expect(atual).toMatchObject({
    estado: 'rascunho',
    revisao: { id: primeira.revisao.id, versao: 2 },
    texto: gravar.texto,
  });
  const antes = ambiente.capturarRascunho(vinculo);
  expect(antes).toBeDefined();
  expect(await ler(await ambiente.pedir(sessao, gravar))).toEqual(atual);
  expect(ambiente.capturarRascunho(vinculo)).toEqual(antes);

  const conflitos: ComandoCadastroRelatoPortal[] = [
    { ...gravar, comando_id: crypto.randomUUID() },
    { acao: 'enviar', revisao: primeira.revisao },
  ];
  for (const comando of conflitos) {
    const resposta = await ambiente.pedir(sessao, comando);
    expect(resposta.status).toBe(409);
    expect(await resposta.json()).toMatchObject({ erro: { codigo: 'conflito_versao' } });
    expect(ambiente.capturarRascunho(vinculo)).toEqual(antes);
  }
  expect(await ler(await ambiente.pedir(sessao))).toEqual(atual);
  expect(ambiente.capturarRascunho(vinculo)?.usadoEm).toBeGreaterThan(antes?.usadoEm ?? 0);
});

it('recusa a primeira confirmação sem cair na consulta comum quando a RPC é anterior', async () => {
  const prova = await simular(true, false);
  const controle = await prova.pedir(sessao);
  expect(controle.status).toBe(200);
  const inicial = andamentoCadastroRelatoPortalSchema.parse((await controle.json()).dados);
  if (inicial.estado !== 'inicial') throw new Error('[TESTE] Esperava a conferência inicial.');
  const resposta = await prova.pedir(sessao, {
    acao: 'salvar',
    revisao: null,
    texto: '',
    comando_id: inicial.conferencia.comando_id,
    prova_conferencia: inicial.conferencia.prova,
  });
  expect(resposta.status).toBe(403);
  expect((await resposta.json()).erro.codigo).toBe('sem_permissao');
  expect(prova.chamadas).toEqual(['auth', 'rpc', 'auth', 'rpc']);
  expect(prova.gravacoes).toEqual([]);
  expect(prova.capturarRascunho(vinculo)).toBeUndefined();
});
