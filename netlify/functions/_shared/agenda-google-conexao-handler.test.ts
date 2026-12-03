import { generateKeyPair, SignJWT } from 'jose';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
) {
  const cookie = criarCookieAgenda(new Uint8Array(32).fill(1));
  const cookieEmitido = await cookie.emitir(state, identidade.sessaoId, null);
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
  await desafio.registrar({ ...identidade, state, verificador, nonce });

  const idToken = await new SignJWT({
    email: `profissional@${dominio}`,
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
      scope: escopo,
    }),
  );
  vi.stubGlobal('fetch', trocar);

  const url = new URL(oauth.redirectUri);
  url.search = new URLSearchParams({
    state,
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
      oauth,
      state: desafio,
      cookie,
      async autorizar(pedido) {
        return pedido.headers.get('x-sessao') === identidade.sessaoId ? identidade : null;
      },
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
