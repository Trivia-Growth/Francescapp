import { SignJWT, generateKeyPair } from 'jose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  escopoImportacaoAgenda,
  iniciarConsentimentoAgenda,
  renovarAcessoAgenda,
  trocarCodigoAgenda,
} from './agenda-google-oauth.ts';

const oauth = {
  clientId: 'cliente-ficticio',
  clientSecret: 'segredo-ficticio',
  redirectUri: 'https://agenda.example.test/api/agenda/google/callback',
  escopos: [escopoImportacaoAgenda],
  prefixoState: 'importar_' as const,
};
const nonce = 'n'.repeat(43);
const verificador = 'v'.repeat(43);
const escopoEscrita = 'https://www.googleapis.com/auth/calendar.events';
afterEach(() => vi.unstubAllGlobals());

describe('OAuth separado da importação da agenda pessoal', () => {
  it('inicia PKCE com finalidade própria e somente escopo de calendário de leitura', async () => {
    const consentimento = await iniciarConsentimentoAgenda(oauth);
    const parametros = new URL(consentimento.url).searchParams;
    expect(consentimento.state).toMatch(/^importar_[A-Za-z0-9_-]{43}$/);
    expect(parametros.get('code_challenge_method')).toBe('S256');
    expect(parametros.get('scope')?.split(' ')).toEqual([
      'openid',
      'email',
      escopoImportacaoAgenda,
    ]);
  });

  it('aceita ID token pessoal sem domínio e rejeita autorização que inclua escrita', async () => {
    const { privateKey, publicKey } = await generateKeyPair('RS256');
    const token = await new SignJWT({
      nonce,
      email: 'profissional@example.test',
      email_verified: true,
    })
      .setProtectedHeader({ alg: 'RS256' })
      .setAudience(oauth.clientId)
      .setSubject('titular-ficticio')
      .setIssuer('https://accounts.google.com')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(privateKey);
    const tokens = {
      id_token: token,
      access_token: 'acesso-ficticio',
      refresh_token: 'refresh-ficticio',
    };
    const buscar = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({ ...tokens, scope: `openid ${escopoImportacaoAgenda}` }),
      )
      .mockResolvedValueOnce(
        Response.json({ ...tokens, scope: `${escopoImportacaoAgenda} ${escopoEscrita}` }),
      );
    vi.stubGlobal('fetch', buscar);
    const trocar = () =>
      trocarCodigoAgenda(
        oauth,
        'codigo-ficticio',
        verificador,
        {
          audienciaEsperada: oauth.clientId,
          dominioWorkspace: null,
          nonceEsperado: nonce,
          chaveDeVerificacao: publicKey,
        },
        { consentimentoPessoal: true },
      );
    await expect(trocar()).resolves.toMatchObject({ subject: 'titular-ficticio' });
    await expect(trocar()).rejects.toThrow('Consentimento indisponível');
  });

  it('renova a autorização estrita e recusa expansão expressa do escopo', async () => {
    const buscar = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ access_token: 'acesso-ficticio' }))
      .mockResolvedValueOnce(
        Response.json({
          access_token: 'acesso-ficticio',
          scope: `${escopoImportacaoAgenda} ${escopoEscrita}`,
        }),
      );
    vi.stubGlobal('fetch', buscar);
    await expect(renovarAcessoAgenda(oauth, 'refresh-ficticio')).resolves.toBe('acesso-ficticio');
    await expect(renovarAcessoAgenda(oauth, 'refresh-ficticio')).rejects.toThrow(
      'Conexão indisponível',
    );
  });
});
