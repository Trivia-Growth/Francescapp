import {
  createServerClient,
  DEFAULT_COOKIE_OPTIONS,
  isChunkLike,
  parseCookieHeader,
  serializeCookieHeader,
} from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { criarErroPublicoSemCampos } from '../../../../packages/contracts/src/erros.ts';
import { fetchMedido } from '../../../../supabase/functions/_shared/cronometro-pedido.ts';
import {
  carregarConfiguracao,
  ErroConfiguracaoIndisponivel,
  type FonteDeConfiguracao,
} from '../../../../supabase/functions/_shared/configuracao.ts';
import {
  cookiesDaSessao,
  lerTokensDoCookie,
  nomeCookieSessao,
  resumoDaSessaoNoCookie,
  sessaoVencendoNoCookie,
} from './sessao-cookie.ts';
import { tokenLocalLigado } from './token-acesso-local.ts';

/**
 * Teto, em bytes (`nome=valor; `), das sessões que um navegador guarda ao mesmo tempo, somando a
 * da aba que acabou de entrar. Com sessões de ~4,7 KB cabem duas abas entradas; com sessões
 * menores, mais. Fica bem abaixo dos ~14 KB que ainda funcionavam em 22/11/2026 (três sessões) e
 * dos 18.920 bytes que derrubaram a origem: a aba entrando enquanto outra está no meio de uma
 * entrada ainda acrescenta o verificador PKCE, e o perfil Google pode crescer.
 */
export const ORCAMENTO_SESSOES_NAVEGADOR_BYTES = 10_240;

/** Só rejeições de credenciais são 401; falhas desconhecidas permanecem indisponíveis. */
export function credencialAuthRejeitada(erro: { name: string; status?: number }): boolean {
  return (
    erro.name === 'AuthSessionMissingError' ||
    (erro.name === 'AuthApiError' && [400, 401, 403].includes(erro.status ?? 0))
  );
}

export function carregarConfiguracaoAuthNativo(fonte: FonteDeConfiguracao) {
  const cadastro = carregarConfiguracao('cadastro', fonte);
  let origem: URL;
  try {
    origem = new URL(fonte.FFCM_APP_ORIGIN ?? '');
  } catch {
    throw new ErroConfiguracaoIndisponivel();
  }
  const local = origem.hostname === 'localhost' || origem.hostname === '127.0.0.1';
  if (
    (origem.protocol !== 'https:' && !(local && origem.protocol === 'http:')) ||
    origem.username ||
    origem.password ||
    origem.pathname !== '/' ||
    origem.search ||
    origem.hash
  )
    throw new ErroConfiguracaoIndisponivel();
  return Object.freeze({ ...cadastro, origem: origem.origin, https: origem.protocol === 'https:' });
}

export function fluxoValido(fluxo: string | null): fluxo is string {
  return fluxo !== null && /^[A-Za-z0-9_-]{22}$/.test(fluxo);
}

/** Expira somente os verificadores PKCE da própria tentativa encerrada, para que
 * uma tentativa abandonada não ocupe o cabeçalho até o prazo de dez minutos.
 *
 * Alcance deliberadamente estreito: o cookie de sessão também se chama
 * `ffcm-auth-<fluxo>`, então apagar por prefixo permitiria encerrar a sessão de
 * alguém com um GET forjado ao callback usando um fluxo já conhecido. Só nomes
 * com sufixo de verificador são expirados; sessão, seus pedaços e outros fluxos
 * nunca são tocados. Chamar apenas com `fluxo` já validado desta requisição. */
export function cookiesDeLimpezaDaTentativa(
  request: Request,
  fonte: FonteDeConfiguracao,
  fluxo: string,
): string[] {
  if (!fluxoValido(fluxo)) return [];
  let https: boolean;
  try {
    https = carregarConfiguracaoAuthNativo(fonte).https;
  } catch {
    return [];
  }
  const verificador = new RegExp(`^ffcm-auth-${fluxo}(?:-.*)?-code-verifier(?:\\.\\d+)?$`);
  const nomes = new Set<string>();
  for (const { name } of parseCookieHeader(request.headers.get('cookie') ?? '')) {
    if (verificador.test(name)) nomes.add(name);
  }
  return Array.from(nomes, (name) =>
    serializeCookieHeader(name, '', {
      maxAge: 0,
      httpOnly: true,
      secure: https,
      sameSite: 'lax',
      path: '/',
      domain: undefined,
    }),
  );
}

/** Um contexto por requisição. Auth/refresh são do SDK; autorização continua no banco.
 * O navegador usa somente a API first-party, nunca este cliente nem seus tokens. */
export function criarContextoAuthNativo(
  request: Request,
  fonte: FonteDeConfiguracao,
  fluxoCallback?: string,
) {
  const fluxo = fluxoCallback ?? request.headers.get('x-fluxo');
  if (fluxo !== null && !fluxoValido(fluxo)) throw new ErroConfiguracaoIndisponivel();
  const config = carregarConfiguracaoAuthNativo(fonte);
  if (new URL(request.url).origin !== config.origem) throw new ErroConfiguracaoIndisponivel();
  const cookies = new Map(
    parseCookieHeader(request.headers.get('cookie') ?? '').map(({ name, value }) => [name, value]),
  );
  const alteracoes = new Map<string, string>();
  const tokenLocal = tokenLocalLigado(fonte);
  const cabecalhosSdk = new Headers();
  const cliente = createServerClient(config.supabaseUrl.href, config.chaveAnonSupabase, {
    auth: { autoRefreshToken: false, detectSessionInUrl: false },
    cookieOptions: {
      ...(fluxo ? { name: `ffcm-auth-${fluxo}` } : {}),
      httpOnly: true,
      secure: config.https,
      sameSite: 'lax',
      path: '/',
    },
    cookies: {
      getAll: async () => {
        const todos = Array.from(cookies, ([name, value]) => ({ name, value }));
        // Item 32: com a verificação local, só `/api/auth/renovar` gira o refresh. Sessão
        // vencendo fica invisível ao SDK, que de outro modo a giraria em segundo plano.
        if (!tokenLocal) return todos;
        const nome = nomeCookieSessao(config.supabaseUrl, fluxo);
        if (!(await sessaoVencendoNoCookie(cookies, nome))) return todos;
        return todos.filter(({ name }) => !isChunkLike(name, nome));
      },
      setAll(novos, headers) {
        for (const [nome, valor] of Object.entries(headers)) cabecalhosSdk.set(nome, valor);
        for (const { name, value, options } of novos) {
          cookies.set(name, value);
          // Tentativas abandonadas não devem ocupar cookies por 400 dias.
          // Exclusões e cookies de sessão conservam a política do SDK.
          const verifier =
            fluxo &&
            name.startsWith(`ffcm-auth-${fluxo}`) &&
            /-code-verifier(?:\.\d+)?$/.test(name);
          alteracoes.set(
            name,
            serializeCookieHeader(name, value, {
              ...options,
              ...(verifier && options.maxAge !== 0 ? { maxAge: 600 } : {}),
              httpOnly: true,
              secure: config.https,
              sameSite: 'lax',
              path: '/',
              domain: undefined,
            }),
          );
        }
      },
    },
    global: {
      // Medido por etapa (auth, sessão, RPC) quando o pedido tem cronômetro (cronometro-pedido.ts).
      fetch: (input, init) =>
        fetchMedido(fetch)(input, {
          ...init,
          signal: AbortSignal.any([
            request.signal,
            AbortSignal.timeout(10_000),
            ...(init?.signal ? [init.signal] : []),
          ]),
        }),
    },
  });
  const nomeAtual = nomeCookieSessao(config.supabaseUrl, fluxo);
  const clienteDaSessao = (accessToken: string, signal: AbortSignal) =>
    createClient(config.supabaseUrl.href, config.chaveAnonSupabase, {
      accessToken: async () => accessToken,
      global: { fetch: (input, init) => fetchMedido(fetch)(input, { ...init, signal }) },
    });
  const expirarCookie = (nome: string) =>
    serializeCookieHeader(nome, '', {
      maxAge: 0,
      httpOnly: true,
      secure: config.https,
      sameSite: 'lax',
      path: '/',
    });

  /**
   * Cookies de sessão de OUTRAS abas deste navegador que não cabem mais no orçamento.
   *
   * O nome do cookie carrega o fluxo (`ffcm-auth-<fluxo>`), e cada aba entra com o seu: uma
   * entrada nova nunca sobrescreve a sessão de outra aba. Sem limite, porém, eles ficam 400 dias
   * no navegador, somando cerca de 4,6 KB por entrada. Na quarta entrada o cabeçalho `Cookie`
   * passou do limite da plataforma e TODA requisição à origem — inclusive a página estática —
   * voltou `HTTP 400` antes de chegar a esta função. O navegador fica inutilizável para o
   * aplicativo e não há como se recuperar de dentro dele: a limpeza tem de ser manual, nas
   * configurações do Chrome. Observado em 22/11/2026 com oito cookies (18.920 bytes) em
   * `ffcmapp.netlify.app`.
   *
   * Até 07/12/2026 toda entrada expirava as sessões das outras abas (uma sessão por navegador).
   * Desde então (change `varias-sessoes`), as outras abas continuam enquanto o total das sessões
   * do navegador, com a nova, couber em `ORCAMENTO_SESSOES_NAVEGADOR_BYTES`. Ficam as que
   * renovaram por último; a mais antiga sai primeiro, e a ilegível sai sempre. Devolve os nomes
   * a expirar e as credenciais das sessões legíveis que saem, para encerrá-las no banco.
   *
   * O `-code-verifier` de outro fluxo é preservado: ele pertence a uma entrada ainda em
   * andamento, dura dez minutos e some sozinho. O cookie do próprio fluxo também fica de
   * fora, porque é o que está sendo gravado agora.
   */
  async function sessoesDeOutrosFluxosForaDoOrcamento(usuarioAtual: string) {
    // Cada par custa `nome=valor; `. Só o último não tem separador.
    const tamanho = (nomes: readonly string[]) =>
      nomes.reduce((total, nome) => total + nome.length + (cookies.get(nome)?.length ?? 0) + 3, 0);
    const cabe = (bytes: number) => bytes - 2 <= ORCAMENTO_SESSOES_NAVEGADOR_BYTES;
    const porFluxo = new Map<string, string[]>();
    const doAtual: string[] = [];
    const nomeAntigo = nomeCookieSessao(config.supabaseUrl, null);
    for (const [nome, valor] of cookies) {
      if (!valor) continue;
      if (isChunkLike(nome, nomeAtual)) {
        doAtual.push(nome);
        continue;
      }
      const parte = /^ffcm-auth-([A-Za-z0-9_-]{22})(\.\d+)?$/.exec(nome);
      const base = parte?.[1]
        ? `ffcm-auth-${parte[1]}`
        : isChunkLike(nome, nomeAntigo)
          ? nomeAntigo
          : null;
      if (base) porFluxo.set(base, [...(porFluxo.get(base) ?? []), nome]);
    }
    const bytesAtual = tamanho(doAtual);
    if (!cabe(bytesAtual)) return null;

    const outros = await Promise.all(
      Array.from(porFluxo, async ([base, nomes]) => ({
        nomes,
        tamanho: tamanho(nomes),
        ...(await resumoDaSessaoNoCookie(cookies, base)),
      })),
    );
    // Em empate ao segundo, cookies do mesmo caminho chegam na ordem de criação.
    outros.reverse().sort((a, b) => (b.expiraEm ?? 0) - (a.expiraEm ?? 0));
    // Só consulta o banco quando cookies antigos disputariam o orçamento.
    const consultarEncerramento = !cabe(
      bytesAtual + outros.reduce((total, outro) => total + outro.tamanho, 0),
    );
    type Credencial = NonNullable<(typeof outros)[number]['credencial']>;
    const chaveDaSessao = ({ usuarioId, sessionId }: Credencial) => `${usuarioId}:${sessionId}`;
    const encerradas = new Set<string>();
    const preservadasNaRecuperacao = new Set<string>();
    const grupos = new Map<string, Credencial[]>();
    const tokensAtuais = consultarEncerramento ? await lerTokensDoCookie(cookies, nomeAtual) : null;
    const novoSinal = () => AbortSignal.any([request.signal, AbortSignal.timeout(1_500)]);

    const registrarEncerradas = (grupo: Credencial[], dados: unknown) => {
      if (
        !Array.isArray(dados) ||
        dados.some((id) => !grupo.some(({ sessionId }) => sessionId === id))
      )
        return false;
      for (const credencial of grupo)
        if (dados.includes(credencial.sessionId)) encerradas.add(chaveDaSessao(credencial));
      return true;
    };

    if (consultarEncerramento) {
      if (outros.length > 20) return null;
      for (const { credencial } of outros) {
        if (!credencial) continue;
        const grupo = grupos.get(credencial.usuarioId) ?? [];
        grupo.push(credencial);
        grupos.set(credencial.usuarioId, grupo);
      }
      const sinal = novoSinal();
      const conferencias = await Promise.allSettled(
        Array.from(grupos, async ([usuarioId, grupo]) => {
          const maisRecente = grupo[0];
          if (!maisRecente) return false;
          const propria = usuarioId === usuarioAtual;
          const ids = grupo.map(({ sessionId }) => sessionId);
          const consulta = await clienteDaSessao(
            propria && tokensAtuais ? tokensAtuais.accessToken : maisRecente.accessToken,
            sinal,
          )
            .schema('api')
            .rpc('sessoes_cookie_encerradas', { p_sessoes: ids });
          if (!consulta.error) return registrarEncerradas(grupo, consulta.data);

          // JWT vencido de outra conta não pode consultar PostgREST. A chave de
          // servidor consulta só órfãs, sem girar nem encerrar sessões vizinhas.
          const segredo = fonte.FFCM_SUPABASE_AUTH_SECRET_KEY;
          if (
            propria ||
            consulta.status !== 401 ||
            maisRecente.accessTokenExpiraEm === null ||
            maisRecente.accessTokenExpiraEm > Date.now() / 1000 ||
            !segredo ||
            segredo !== segredo.trim()
          )
            return false;
          const servidor = createClient(config.supabaseUrl.href, segredo, {
            auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
            global: {
              fetch: (input, init) => fetchMedido(fetch)(input, { ...init, signal: novoSinal() }),
            },
          });
          const { data, error } = await servidor.schema('api').rpc('sessoes_cookie_orfas', {
            p_usuario: usuarioId,
            p_sessoes: ids,
          });
          if (error || !registrarEncerradas(grupo, data)) return false;
          for (const credencial of grupo) {
            const chave = chaveDaSessao(credencial);
            if (!encerradas.has(chave)) preservadasNaRecuperacao.add(chave);
          }
          return true;
        }),
      );
      if (conferencias.some((consulta) => consulta.status !== 'fulfilled' || !consulta.value))
        return null;
    }

    const selecionar = () => {
      let usado = bytesAtual;
      let lotado = false;
      const expirar: string[] = [];
      const descartadas = new Map<string, Credencial>();
      const mantidas = new Set<string>();
      for (const { nomes, tamanho: bytes, expiraEm, credencial } of outros) {
        const chave = credencial && chaveDaSessao(credencial);
        const encerrada = chave !== null && encerradas.has(chave);
        const legivel = expiraEm !== null && credencial !== null && !encerrada;
        if (legivel && !lotado && cabe(usado + bytes)) {
          usado += bytes;
          if (chave) mantidas.add(chave);
          continue;
        }
        if (chave && preservadasNaRecuperacao.has(chave)) return null;
        // Ao faltar espaço para uma sessão recente, todas as mais antigas saem (D1).
        if (legivel) lotado = true;
        expirar.push(...nomes);
        if (credencial && chave && !encerrada) descartadas.set(chave, credencial);
      }
      return {
        nomes: expirar,
        sessoes: Array.from(descartadas)
          .filter(([chave]) => !mantidas.has(chave))
          .map(([, credencial]) => credencial),
      };
    };

    const plano = selecionar();
    if (!plano) return null;
    const propriaConta = plano.sessoes.length ? (grupos.get(usuarioAtual) ?? []) : [];
    return {
      plano,
      candidatas: propriaConta.map(({ sessionId }) => sessionId),
      reconciliar: (dados: unknown) =>
        registrarEncerradas(propriaConta, dados) ? selecionar() : null,
    };
  }

  let planoDeCookies: Awaited<ReturnType<typeof sessoesDeOutrosFluxosForaDoOrcamento>> = null;

  return {
    cliente,
    origem: config.origem,
    supabaseUrl: config.supabaseUrl,
    /** `FFCM_TOKEN_LOCAL` lido deste pedido (item 32). */
    tokenLocal,
    /** Tokens da sessão vigentes neste contexto, sem renovar nem regravar cookie. Leitura
     * só do servidor (item 32): o acesso vai ao verificador local; o refresh, à renovação. */
    lerTokensDoPedido: () =>
      lerTokensDoCookie(cookies, nomeCookieSessao(config.supabaseUrl, fluxo)),
    /** Grava uma sessão obtida fora deste cliente (renovação), no formato do SDK, antes de
     * qualquer chamada `auth` deste contexto. O cliente passa a usá-la nas RPCs seguintes. */
    gravarSessaoNoCookie(sessao: unknown): void {
      const nome = nomeCookieSessao(config.supabaseUrl, fluxo);
      for (const { name, value } of cookiesDaSessao(nome, sessao, cookies.keys())) {
        if (value) cookies.set(name, value);
        else cookies.delete(name);
        alteracoes.set(
          name,
          serializeCookieHeader(name, value, {
            maxAge: value ? DEFAULT_COOKIE_OPTIONS.maxAge : 0,
            httpOnly: true,
            secure: config.https,
            sameSite: 'lax',
            path: '/',
          }),
        );
      }
    },
    get cookiesAlterados(): boolean {
      return alteracoes.size > 0;
    },
    responderSaida(resposta: Response): Response {
      // Clientes antigos mantêm a proteção anterior contra respostas fora de ordem.
      if (request.headers.get('x-ffcm-cookies-coordenados') !== '1') return resposta;
      for (const nome of cookies.keys())
        if (isChunkLike(nome, nomeAtual))
          resposta.headers.append('Set-Cookie', expirarCookie(nome));
      return resposta;
    },
    /** Calcula a gravação com os cookies do SDK retidos, antes de uma admissão que
     * acionaria o teto no banco. Falha ou incerteza preserva os fluxos do navegador. */
    async prepararCookiesDaSessao(usuarioId: string): Promise<boolean> {
      planoDeCookies = await sessoesDeOutrosFluxosForaDoOrcamento(usuarioId.toLowerCase());
      return planoDeCookies !== null;
    },
    async admitirSessao(tipo: 'equipe' | 'interna' | 'familiar', requestId: string) {
      if (!planoDeCookies) throw new Error('Orçamento da sessão não conferido.');
      const admissao = await cliente.schema('api').rpc('admitir_sessao_com_poda', {
        p_tipo: tipo,
        p_request_id: requestId,
        p_candidatas: planoDeCookies.candidatas,
      });
      if (admissao.error) return { data: null, error: admissao.error };
      const plano = planoDeCookies.reconciliar(admissao.data?.encerradas);
      if (!plano) throw new Error('Resposta de admissão inválida.');
      planoDeCookies.plano = plano;
      return { data: admissao.data.sessao, error: null };
    },
    async responderSessaoNova(
      resposta: Response,
      sessaoNova: { session_id: string; usuario: { id: string } },
      requestId: string,
    ): Promise<Response> {
      const plano = planoDeCookies?.plano;
      if (!plano) {
        return Response.json(criarErroPublicoSemCampos('servico_indisponivel', requestId), {
          status: 503,
          headers: { 'Cache-Control': 'private, no-store' },
        });
      }
      const { nomes, sessoes } = plano;
      const comCookies = this.responder(resposta);
      for (const nome of nomes) comCookies.headers.append('Set-Cookie', expirarCookie(nome));
      // Cada saída usa o JWT do cookie que saiu. O gateway verifica o token e a RPC
      // confere o session_id dele. Se a credencial venceu, o teto ainda limita o acúmulo.
      const sinalDaLimpeza = AbortSignal.any([request.signal, AbortSignal.timeout(1_500)]);
      await Promise.allSettled(
        sessoes
          .filter(
            ({ usuarioId, sessionId }) =>
              usuarioId === sessaoNova.usuario.id.toLowerCase() &&
              sessionId !== sessaoNova.session_id.toLowerCase(),
          )
          .slice(0, 5)
          .map(async ({ accessToken, sessionId }) => {
            await clienteDaSessao(accessToken, sinalDaLimpeza)
              .schema('api')
              .rpc('encerrar_sessao_nativa', {
                p_session_id: sessionId,
                p_request_id: requestId,
              });
          }),
      );
      return comCookies;
    },
    responder(resposta: Response): Response {
      const headers = new Headers(resposta.headers);
      cabecalhosSdk.forEach((valor, nome) => headers.set(nome, valor));
      for (const cookie of alteracoes.values()) headers.append('Set-Cookie', cookie);
      headers.set('Cache-Control', 'private, no-store');
      headers.set('X-Content-Type-Options', 'nosniff');
      headers.set('Referrer-Policy', 'no-referrer');
      return new Response(resposta.body, {
        status: resposta.status,
        statusText: resposta.statusText,
        headers,
      });
    },
  };
}
