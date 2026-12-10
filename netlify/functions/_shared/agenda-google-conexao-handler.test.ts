import { generateKeyPair, SignJWT } from 'jose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  escopoImportacaoAgenda,
  escoposEspelhoGoogle,
} from '../../../supabase/functions/_shared/agenda-google-oauth.ts';
import { criarStateAgenda } from '../../../supabase/functions/_shared/agenda-google-state.ts';
import { processarConexaoAgenda } from './agenda-google-conexao-handler.ts';
import { criarCookieAgenda } from './agenda-google-cookie.ts';

const origem = 'https://agenda.exemplo.test';
const dominio = 'workspace.exemplo.test';
const emissor = 'https://accounts.google.com';
const escopo = 'https://www.googleapis.com/auth/calendar.events';
const oauth = {
  clientId: 'cliente-ficticio.apps.googleusercontent.com',
  clientSecret: 'segredo-ficticio',
  redirectUri: `${origem}/api/agenda/google/callback`,
};
const identidade = {
  usuarioId: '00000000-0000-4000-8000-000000000001',
  sessaoId: '00000000-0000-4000-8000-000000000002',
  subjectGoogle: 'profissional-ficticio',
};
const state = 's'.repeat(43);
const nonce = 'n'.repeat(43);
const verificador = 'v'.repeat(43);
const chaves = await generateKeyPair('RS256');

afterEach(() => vi.unstubAllGlobals());

async function chamarCallback(
  extras: Readonly<Record<string, string>> = {},
  dominioAssinado = dominio,
  institucional?: { email: string; escopos?: readonly string[]; perdeSessao?: boolean },
) {
  const cookie = criarCookieAgenda(new Uint8Array(32).fill(1), Boolean(institucional));
  const escopos = institucional?.escopos ?? (institucional ? escoposEspelhoGoogle : [escopo]);
  const autorizar = vi.fn(async (pedido: Request) =>
    pedido.headers.get('x-sessao') === identidade.sessaoId
      ? institucional
        ? { usuarioId: identidade.usuarioId, sessaoId: identidade.sessaoId }
        : identidade
      : null,
  );
  if (institucional?.perdeSessao)
    autorizar.mockResolvedValueOnce(identidade).mockResolvedValueOnce(null);
  const stateDoFluxo = institucional ? `espelho_${state}` : state;
  const cookieEmitido = await cookie.emitir(stateDoFluxo, identidade.sessaoId, null);
  const credenciais: string[] = [];
  const desafios = new Map<string, string>();
  const desafio = criarStateAgenda(new Uint8Array(32).fill(2), {
    async registrar(dados) {
      desafios.set(dados.hash, dados.selado);
    },
    async consumir({ hash }) {
      const selado = desafios.get(hash);
      desafios.delete(hash);
      return selado ? { selado, geracao: '1' } : null;
    },
  });
  await desafio.registrar({ ...identidade, state: stateDoFluxo, verificador, nonce });

  const idToken = await new SignJWT({
    email: institucional?.email ?? `profissional@${dominio}`,
    email_verified: true,
    hd: dominioAssinado,
    nonce,
  })
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer(emissor)
    .setAudience(oauth.clientId)
    .setSubject(identidade.subjectGoogle)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(chaves.privateKey);
  const trocar = vi.fn(async () =>
    Response.json({
      access_token: 'acesso-ficticio',
      refresh_token: 'refresh-ficticio',
      id_token: idToken,
      scope: escopos.join(' '),
    }),
  );
  vi.stubGlobal('fetch', trocar);

  const url = new URL(oauth.redirectUri);
  url.search = new URLSearchParams({
    state: stateDoFluxo,
    iss: emissor,
    code: 'codigo-ficticio',
    scope: escopo,
    authuser: '0',
    hd: dominio,
    prompt: 'consent',
    ...extras,
  }).toString();
  const resposta = await processarConexaoAgenda(
    new Request(url, { headers: { Cookie: cookieEmitido.split(';', 1)[0] ?? '' } }),
    {
      origem,
      retorno: '/?agenda=conectada',
      oauth: institucional ? { ...oauth, escopos: escoposEspelhoGoogle } : oauth,
      emailInstitucional: institucional ? `agenda@${dominio}` : undefined,
      state: desafio,
      cookie,
      autorizar,
      validacao: (nonceEsperado) => ({
        audienciaEsperada: oauth.clientId,
        dominioWorkspace: dominio,
        nonceEsperado,
        chaveDeVerificacao: chaves.publicKey,
      }),
      async salvar(refresh) {
        credenciais.push(refresh);
      },
    },
  );
  return { resposta, credenciais, trocar };
}

describe('callback do consentimento Google Calendar', () => {
  it('conclui com os sete parâmetros do Google e uma credencial válida', async () => {
    const { resposta, credenciais } = await chamarCallback();
    expect(resposta.status).toBe(303);
    expect(resposta.headers.get('Location')).toBe(`${origem}/?agenda=conectada`);
    expect(credenciais).toEqual(['refresh-ficticio']);
  });

  it.each([
    ['emissor divergente', { iss: 'https://outro.exemplo.test' }],
    ['domínio da query divergente do domínio assinado', { hd: 'outro.exemplo.test' }],
    ['parâmetro desconhecido', { desconhecido: '1' }],
  ] as const)('recusa %s sem enviar o código ao Google', async (_caso, extras) => {
    const { resposta, credenciais, trocar } = await chamarCallback(extras);
    expect(resposta.status).toBe(503);
    expect(trocar).not.toHaveBeenCalled();
    expect(credenciais).toEqual([]);
  });

  it('recusa o domínio assinado divergente mesmo com a query correta', async () => {
    const { resposta, credenciais, trocar } = await chamarCallback({}, 'outro.exemplo.test');
    expect(resposta.status).toBe(503);
    expect(trocar).toHaveBeenCalledOnce();
    expect(credenciais).toEqual([]);
  });
});

describe('consentimento institucional', () => {
  it('aceita a conta institucional assinada sem exigir login Google da Administradora', async () => {
    const { resposta, credenciais } = await chamarCallback({}, dominio, {
      email: `agenda@${dominio}`,
    });
    expect(resposta.status).toBe(303);
    expect(credenciais).toEqual(['refresh-ficticio']);
  });

  it.each([
    { email: `outra@${dominio}` },
    { email: `agenda@${dominio}`, escopos: [escopo] },
    { email: `agenda@${dominio}`, perdeSessao: true },
  ])('recusa conta, escopo ou sessão divergente', async (conta) => {
    const { resposta, credenciais } = await chamarCallback({}, dominio, conta);
    expect(resposta.status).toBe(503);
    expect(credenciais).toEqual([]);
  });
});

it.each(['cancelada', 'autorizar-novamente'] as const)(
  'retorna a importação para a Agenda com estado %s e consome o desafio',
  async (resultado) => {
    const statePessoal = `importar_${state}`;
    const cookie = criarCookieAgenda(new Uint8Array(32).fill(1), 'importacao');
    const desafio = criarStateAgenda(new Uint8Array(32).fill(2), {
      async registrar(dados) {
        desafioSelado = dados.selado;
      },
      async consumir() {
        const atual = desafioSelado;
        desafioSelado = undefined;
        return atual ? { selado: atual, geracao: '1' } : null;
      },
    });
    let desafioSelado: string | undefined;
    await desafio.registrar({ ...identidade, state: statePessoal, verificador, nonce });
    const cabecalho = (await cookie.emitir(statePessoal, identidade.sessaoId, null)).split(';')[0];
    const idToken = await new SignJWT({ nonce, email: 'pessoa@example.test', email_verified: true })
      .setProtectedHeader({ alg: 'RS256' })
      .setAudience(oauth.clientId)
      .setSubject(identidade.subjectGoogle)
      .setIssuer(emissor)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(chaves.privateKey);
    const buscar = vi.fn(async () =>
      Response.json({
        access_token: 'acesso-ficticio',
        id_token: idToken,
        scope: escopoImportacaoAgenda,
      }),
    );
    vi.stubGlobal('fetch', buscar);
    const salvar = vi.fn();
    const portas: Parameters<typeof processarConexaoAgenda>[1] = {
      origem,
      retorno: '/#agenda',
      oauth: { ...oauth, prefixoState: 'importar_', escopos: [escopoImportacaoAgenda] },
      cookie,
      state: desafio,
      autorizar: async () => identidade,
      salvar,
      validacao: (nonceEsperado) => ({
        nonceEsperado,
        audienciaEsperada: oauth.clientId,
        dominioWorkspace: null,
        chaveDeVerificacao: chaves.publicKey,
      }),
    };
    const volta = new URL(oauth.redirectUri);
    volta.searchParams.set('state', statePessoal);
    if (resultado === 'cancelada') volta.searchParams.set('error', 'access_denied');
    else volta.searchParams.set('code', 'codigo-ficticio');
    const chamar = () =>
      processarConexaoAgenda(
        new Request(volta, {
          headers: { Cookie: cabecalho ?? '' },
        }),
        portas,
      );
    const resposta = await chamar();
    expect(resposta.status).toBe(303);
    expect(resposta.headers.get('Location')).toBe(
      `${origem}/?agenda-importacao=${resultado}#agenda`,
    );
    expect(resposta.headers.get('Set-Cookie')).toContain('Max-Age=0');
    expect(buscar).toHaveBeenCalledTimes(resultado === 'cancelada' ? 0 : 1);
    expect(salvar).not.toHaveBeenCalled();
    expect((await chamar()).status).toBe(503);
  },
);
