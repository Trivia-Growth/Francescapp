import { SessaoImportacaoAgendaEncerrada } from '../../../supabase/functions/_shared/agenda-espelho/postgres.ts';
import type { criarCookieAgenda } from './agenda-google-cookie.ts';
import {
  ErroRefreshGoogleAusente,
  iniciarConsentimentoAgenda,
  trocarCodigoAgenda,
  type ConfiguracaoOAuthAgenda,
} from '../../../supabase/functions/_shared/agenda-google-oauth.ts';
import type {
  ConfiguracaoIdTokenAgendaPessoal,
  ConfiguracaoValidacaoIdTokenGoogle,
} from '../../../supabase/functions/_shared/identidade/google-id-token.ts';
import type { criarStateAgenda } from '../../../supabase/functions/_shared/agenda-google-state.ts';

type Identidade = Readonly<{ usuarioId: string; sessaoId: string; subjectGoogle?: string }>;
type State = ReturnType<typeof criarStateAgenda>;
type Portas = Readonly<{
  autorizar(request: Request): Promise<Identidade | null>;
  state: State;
  conferirAposState?(request: Request, identidade: Identidade): Promise<boolean>;
  cookie: ReturnType<typeof criarCookieAgenda>;
  oauth: ConfiguracaoOAuthAgenda;
  validacao(nonce: string): ConfiguracaoValidacaoIdTokenGoogle | ConfiguracaoIdTokenAgendaPessoal;
  emailInstitucional?: string;
  salvar(refresh: string, geracao: string, identidade: Identidade, subject: string): Promise<void>;
  origem: string;
  retorno: string;
}>;

/** Composição server-only. Salvar exige executor confiável e verificação transacional da geração. */
export async function processarConexaoAgenda(request: Request, portas: Portas): Promise<Response> {
  const headers = {
    'Cache-Control': 'private, no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  };
  const indisponivel = () => new Response(null, { status: 503, headers });
  const importacao = portas.oauth.prefixoState === 'importar_';
  let stateConsumido = false;
  const redirecionar = (resultado?: 'conectada' | 'cancelada' | 'autorizar-novamente') => {
    const retorno = new URL(portas.retorno, portas.origem);
    if (retorno.origin !== portas.origem || retorno.username || retorno.password)
      return indisponivel();
    if (importacao && resultado) retorno.searchParams.set('agenda-importacao', resultado);
    else if (resultado === 'autorizar-novamente') retorno.searchParams.set('agenda', resultado);
    return new Response(null, {
      status: 303,
      headers: { ...headers, Location: retorno.toString(), 'Set-Cookie': portas.cookie.limpar() },
    });
  };
  try {
    const url = new URL(request.url);
    if (url.origin !== portas.origem) return indisponivel();
    let pedidoAutorizado = request;
    if (url.pathname === '/api/agenda/google/callback' && request.method === 'GET') {
      if (url.searchParams.getAll('state').length !== 1) return indisponivel();
      const state = url.searchParams.get('state');
      if (!state) return indisponivel();
      const vinculo = await portas.cookie.abrir(request.headers.get('cookie') ?? '', state);
      const novosHeaders = new Headers(request.headers);
      novosHeaders.set('x-sessao', vinculo.sessaoId);
      if (vinculo.fluxo) novosHeaders.set('x-fluxo', vinculo.fluxo);
      else novosHeaders.delete('x-fluxo');
      pedidoAutorizado = new Request(request, { headers: novosHeaders });
    }
    const identidade = await portas.autorizar(pedidoAutorizado);
    if (!identidade) return new Response(null, { status: 401, headers });
    if (
      url.pathname === '/api/agenda/google/conectar' &&
      request.method === 'POST' &&
      !url.search &&
      request.headers.get('origin') === portas.origem
    ) {
      const consentimento = await iniciarConsentimentoAgenda(portas.oauth);
      await portas.state.registrar({
        ...consentimento,
        usuarioId: identidade.usuarioId,
        sessaoId: identidade.sessaoId,
      });
      const cookie = await portas.cookie.emitir(
        consentimento.state,
        identidade.sessaoId,
        request.headers.get('x-fluxo'),
      );
      return Response.json(
        { url: consentimento.url },
        { headers: { ...headers, 'Set-Cookie': cookie } },
      );
    }
    if (url.pathname !== '/api/agenda/google/callback' || request.method !== 'GET')
      return indisponivel();
    const emissores = url.searchParams.getAll('iss');
    const dominios = url.searchParams.getAll('hd');
    const erros = url.searchParams.getAll('error');
    const codigos = url.searchParams.getAll('code');
    const erroDeConsentimento = importacao && erros.length === 1 && codigos.length === 0;
    const campos = erroDeConsentimento
      ? ['state', 'iss', 'error', 'error_description', 'error_uri']
      : ['state', 'iss', 'code', 'scope', 'authuser', 'hd', 'prompt'];
    if (
      [...url.searchParams.keys()].some((chave) => !campos.includes(chave)) ||
      (!erroDeConsentimento && (codigos.length !== 1 || !codigos[0])) ||
      emissores.length > 1 ||
      (emissores[0] !== undefined && emissores[0] !== 'https://accounts.google.com') ||
      dominios.length > 1
    )
      return indisponivel();
    const state = url.searchParams.get('state');
    if (!state) return indisponivel();
    const desafio = await portas.state.consumir({
      state,
      usuarioId: identidade.usuarioId,
      sessaoId: identidade.sessaoId,
    });
    if (portas.conferirAposState && !(await portas.conferirAposState(pedidoAutorizado, identidade)))
      return indisponivel();
    stateConsumido = true;
    if (erroDeConsentimento)
      return redirecionar(erros[0] === 'access_denied' ? 'cancelada' : 'autorizar-novamente');
    const codigo = codigos[0];
    if (!codigo) return indisponivel();
    const validacao = portas.validacao(desafio.nonce);
    // A troca também exige este domínio na claim hd do ID token assinado.
    if (
      validacao.dominioWorkspace !== null &&
      dominios[0] !== undefined &&
      dominios[0] !== validacao.dominioWorkspace
    )
      return indisponivel();
    const conta =
      validacao.dominioWorkspace === null
        ? { consentimentoPessoal: true as const }
        : portas.emailInstitucional
          ? { email: portas.emailInstitucional }
          : identidade.subjectGoogle;
    if (!conta) return indisponivel();
    const tokens = await trocarCodigoAgenda(
      portas.oauth,
      codigo,
      desafio.verificador,
      validacao,
      conta,
    );
    const atual = await portas.autorizar(pedidoAutorizado);
    if (
      !atual ||
      atual.usuarioId !== identidade.usuarioId ||
      atual.sessaoId !== identidade.sessaoId ||
      atual.subjectGoogle !== identidade.subjectGoogle
    )
      return indisponivel();
    await portas.salvar(tokens.refreshToken, desafio.geracao, atual, tokens.subject);
    return redirecionar(importacao ? 'conectada' : undefined);
  } catch (erro) {
    if (portas.conferirAposState && erro instanceof SessaoImportacaoAgendaEncerrada) throw erro;
    if (erro instanceof ErroRefreshGoogleAusente || (importacao && stateConsumido))
      return redirecionar('autorizar-novamente');
    return indisponivel();
  }
}
