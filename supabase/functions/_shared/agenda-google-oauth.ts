import {
  type ConfiguracaoValidacaoIdTokenGoogle,
  type ConfiguracaoIdTokenAgendaPessoal,
  validarIdTokenAgendaPessoal,
  validarIdTokenGoogle,
} from './identidade/google-id-token.ts';
import { resolverUrlIntegracao } from './integracao-url.ts';

/** Operações OAuth somente para runtime de servidor. State e verificador devem ser
 * guardados com sessão, prazo e consumo único antes de usar a troca de código. */
export type ConfiguracaoOAuthAgenda = Readonly<{
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  escopos?: readonly string[];
  prefixoState?: 'espelho_' | 'importar_';
}>;

export class ErroRefreshGoogleAusente extends Error {
  constructor() {
    super('Google não forneceu credencial de renovação.');
    this.name = 'ErroRefreshGoogleAusente';
  }
}

export const escopoImportacaoAgenda =
  'https://www.googleapis.com/auth/calendar.events.owned.readonly';
const escopo = 'https://www.googleapis.com/auth/calendar.events';
export const escoposEspelhoGoogle = [
  'https://www.googleapis.com/auth/calendar.app.created',
  'https://www.googleapis.com/auth/calendar.acls',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
] as const;

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');

function validarConfiguracao(config: ConfiguracaoOAuthAgenda): void {
  const url = new URL(config.redirectUri);
  if (
    !config.clientId ||
    !config.clientSecret ||
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new Error('Configuração OAuth indisponível.');
}

export async function iniciarConsentimentoAgenda(config: ConfiguracaoOAuthAgenda) {
  validarConfiguracao(config);
  const state = (config.prefixoState ?? '') + base64url(crypto.getRandomValues(new Uint8Array(32)));
  const verificador = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const nonce = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verificador));
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: 'code',
    scope: ['openid', 'email', ...(config.escopos ?? [escopo])].join(' '),
    access_type: 'offline',
    // Reconexões precisam de novo refresh token; ausência continua falha fechada.
    prompt: config.prefixoState === 'importar_' ? 'consent select_account' : 'consent',
    state,
    nonce,
    code_challenge: base64url(new Uint8Array(digest)),
    code_challenge_method: 'S256',
  }).toString();
  return { url: resolverUrlIntegracao(url).toString(), state, verificador, nonce };
}

/** Nunca retorna detalhes da resposta de erro do provedor. */
export async function trocarCodigoAgenda(
  config: ConfiguracaoOAuthAgenda,
  codigo: string,
  verificador: string,
  validacao: ConfiguracaoValidacaoIdTokenGoogle | ConfiguracaoIdTokenAgendaPessoal,
  contaEsperada: string | Readonly<{ email: string }> | { consentimentoPessoal: true },
): Promise<Readonly<{ accessToken: string; refreshToken: string; subject: string }>> {
  validarConfiguracao(config);
  if (!codigo || codigo.length > 4096 || !/^[A-Za-z0-9_-]{43}$/.test(verificador))
    throw new Error('Consentimento indisponível.');
  const controle = new AbortController();
  const prazo = setTimeout(() => controle.abort(), 15_000);
  try {
    const resposta = await fetch(resolverUrlIntegracao('https://oauth2.googleapis.com/token'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: config.redirectUri,
        grant_type: 'authorization_code',
        code: codigo,
        code_verifier: verificador,
      }),
      redirect: 'error',
      signal: controle.signal,
    });
    if (!resposta.ok) throw new Error();
    const dados: unknown = await resposta.json();
    if (
      typeof dados !== 'object' ||
      dados === null ||
      !('access_token' in dados) ||
      typeof dados.access_token !== 'string' ||
      !dados.access_token ||
      !('id_token' in dados) ||
      typeof dados.id_token !== 'string' ||
      !dados.id_token ||
      !('scope' in dados) ||
      typeof dados.scope !== 'string'
    )
      throw new Error();
    const recebidos = new Set(dados.scope.split(' '));
    if (
      !(config.escopos ?? [escopo]).every((item) => recebidos.has(item)) ||
      validacao.audienciaEsperada !== config.clientId ||
      !contaEsperada
    )
      throw new Error();
    const pessoal = config.prefixoState === 'importar_';
    if (pessoal !== (validacao.dominioWorkspace === null)) throw new Error();
    if (pessoal && !escopoExclusivoDeImportacao(dados.scope)) throw new Error();
    const identidade =
      validacao.dominioWorkspace === null
        ? await validarIdTokenAgendaPessoal(dados.id_token, validacao)
        : await validarIdTokenGoogle(dados.id_token, validacao);
    if (
      typeof contaEsperada === 'string'
        ? identidade.subject !== contaEsperada
        : 'email' in contaEsperada
          ? identidade.email !== contaEsperada.email
          : !pessoal
    )
      throw new Error();
    if (
      !('refresh_token' in dados) ||
      typeof dados.refresh_token !== 'string' ||
      !dados.refresh_token
    )
      throw new ErroRefreshGoogleAusente();
    return {
      accessToken: dados.access_token,
      refreshToken: dados.refresh_token,
      subject: identidade.subject,
    };
  } catch (erro) {
    if (erro instanceof ErroRefreshGoogleAusente) throw erro;
    throw new Error('Consentimento indisponível.');
  } finally {
    clearTimeout(prazo);
  }
}

/** Renova somente em servidor; credencial de longa duração nunca vai ao navegador. */
export async function renovarAcessoAgenda(
  config: ConfiguracaoOAuthAgenda,
  refreshToken: string,
): Promise<string> {
  validarConfiguracao(config);
  if (!refreshToken || refreshToken.length > 4096) throw new Error('Conexão indisponível.');
  const controle = new AbortController();
  const prazo = setTimeout(() => controle.abort(), 15_000);
  try {
    const resposta = await fetch(resolverUrlIntegracao('https://oauth2.googleapis.com/token'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      }),
      redirect: 'error',
      signal: controle.signal,
    });
    if (!resposta.ok) throw new Error();
    const dados: unknown = await resposta.json();
    if (
      typeof dados !== 'object' ||
      dados === null ||
      !('access_token' in dados) ||
      typeof dados.access_token !== 'string' ||
      !dados.access_token
    )
      throw new Error();
    if (
      config.prefixoState === 'importar_' &&
      'scope' in dados &&
      (typeof dados.scope !== 'string' || !escopoExclusivoDeImportacao(dados.scope))
    )
      throw new Error();
    return dados.access_token;
  } catch {
    throw new Error('Conexão indisponível.');
  } finally {
    clearTimeout(prazo);
  }
}

function escopoExclusivoDeImportacao(escopos: string): boolean {
  const recebidos = escopos.split(/\s+/).filter(Boolean);
  return (
    recebidos.includes(escopoImportacaoAgenda) &&
    recebidos.every((item) =>
      [
        escopoImportacaoAgenda,
        'openid',
        'email',
        'https://www.googleapis.com/auth/userinfo.email',
      ].includes(item),
    )
  );
}
