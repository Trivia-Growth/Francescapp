import { afterEach, expect, it, vi } from 'vitest';
import {
  cookiesDaSessao,
  nomeCookieSessao,
} from '../../../netlify/functions/_shared/auth-nativo/sessao-cookie.ts';
import {
  funcaoPublicada,
  tabelaEncaminhamentoApi,
} from '../../../netlify/functions/_shared/encaminhamento-api.ts';
import { caminhoCadastroRelatoPortal } from '../../../packages/contracts/src/cadastro-relato-portal.ts';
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

async function simular(authAceita: boolean) {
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
      // Dublê do resultado da RPC. A igualdade entre atestado e claim é exercitada
      // no ensaio conectado com a RPC real, depois dos controles positivos.
      return Response.json(
        atestado.session_id === sessao
          ? { estado: 'inicial', paciente_id: paciente, vinculo_id: vinculo }
          : { erro: { codigo: 'sem_permissao' } },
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
    pedir: (sid: string) =>
      borda(
        new Request(`${origemFicticia}/${funcao}${padrao.replace(':paciente_id', paciente)}`, {
          headers: { [cabecalhoAssinaturaProxy]: assinatura, Cookie: cookie, 'X-Sessao': sid },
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
    dados: { estado: 'inicial', paciente_id: paciente },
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
