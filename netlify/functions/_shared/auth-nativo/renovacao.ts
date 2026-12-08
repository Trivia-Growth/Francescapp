import { serializeCookieHeader } from '@supabase/ssr';
import { criarErroPublicoSemCampos } from '../../../../packages/contracts/src/erros.ts';
import { sessaoNativaSchema } from '../../../../packages/contracts/src/identidade.ts';
import type { FonteDeConfiguracao } from '../../../../supabase/functions/_shared/configuracao.ts';
import {
  type VerificadorTokenAcesso,
  verificadorTokenAcessoDoIsolate,
} from '../../../../supabase/functions/_shared/sessao/verificador-token-acesso.ts';
import { lerJsonLimitado } from '../ler-json-ate-8-kib.ts';
import { credencialAuthRejeitada, criarContextoAuthNativo } from './cliente.ts';
import { criarClienteOtpNativo } from './cliente-otp.ts';
import { rotaDoPedido } from './pedido.ts';
import { nomeCookieSessao } from './sessao-cookie.ts';
import { tokenLocalLigado } from './token-acesso-local.ts';

/** Gira o refresh só quando faltam menos que isto para o acesso vencer. Com folga, responde
 * o `exp` atual sem ir ao Auth nem ao banco, e a aba agenda a próxima tentativa. */
export const LIMIAR_RENOVACAO_SEGUNDOS = 180;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const cabecalhosBase = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
} as const;

/**
 * `POST /api/auth/renovar` (item 32): renovação em segundo plano do token de acesso.
 *
 * - O refresh token só existe no cookie HttpOnly/Secure/SameSite=Lax; nunca sai em resposta.
 * - CSRF: exige `Origin` igual à origem do app, `Content-Type: application/json`, corpo
 *   `{}` e `x-sessao` igual ao `session_id` do token (outro site não lê o id da aba).
 * - Uma única rotação por chamada, num cliente sem estado, com o refresh lido do cookie; o
 *   par novo é gravado no formato do SDK antes de qualquer chamada `auth` do contexto.
 * - Depois de girar, a sessão é admitida no banco (`consultar_sessao_pedido_nativa`, com
 *   auditoria): sessão encerrada, conta revogada (#252) ou inativa → 401 e cookies apagados.
 * - Se o Auth girou mas a autorização não respondeu, o par novo é gravado (503) quando cabe.
 *   Se a poda não puder ser decidida, o navegador conserva os cookies. O Auth admite o token
 *   pai do refresh ativo no próximo pedido.
 */
export async function renovarAcessoNativo(
  request: Request,
  fonte: FonteDeConfiguracao,
  opcoes: Readonly<{ verificador?: VerificadorTokenAcesso; agora?: () => number }> = {},
): Promise<Response> {
  const requestId = crypto.randomUUID();
  const erro = (
    codigo: 'entrada_invalida' | 'nao_autenticado' | 'servico_indisponivel',
    status: number,
    extras: readonly string[] = [],
  ) => {
    const resposta = Response.json(criarErroPublicoSemCampos(codigo, requestId), {
      status,
      headers: cabecalhosBase,
    });
    for (const cookie of extras) resposta.headers.append('Set-Cookie', cookie);
    return resposta;
  };
  if (!tokenLocalLigado(fonte)) return erro('servico_indisponivel', 503);
  const url = new URL(request.url);
  const alvo = request.headers.get('x-sessao');
  if (
    request.method !== 'POST' ||
    url.pathname !== '/api/auth/renovar' ||
    url.search ||
    url.hash ||
    !alvo ||
    !UUID.test(alvo) ||
    request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
  )
    return erro('entrada_invalida', 422);
  try {
    const contexto = criarContextoAuthNativo(request, fonte);
    if (request.headers.get('origin') !== contexto.origem) return erro('entrada_invalida', 422);
    let corpo: unknown;
    try {
      corpo = await lerJsonLimitado(request, 64);
    } catch {
      return erro('entrada_invalida', 422);
    }
    if (
      typeof corpo !== 'object' ||
      corpo === null ||
      Array.isArray(corpo) ||
      Object.keys(corpo).length > 0
    )
      return erro('entrada_invalida', 422);

    const sessaoAlvo = alvo.toLowerCase();
    const apagar = () => cookiesDeEncerramento(request, contexto.supabaseUrl, fonte);
    const verificar = opcoes.verificador ?? verificadorTokenAcessoDoIsolate(contexto.supabaseUrl);
    const tokens = await contexto.lerTokensDoPedido();
    if (!tokens) return erro('nao_autenticado', 401);
    const atual = await verificar(tokens.accessToken);
    if (atual.estado === 'indisponivel') return erro('servico_indisponivel', 503);
    // Inválido (inclusive `kid` ainda não visto, na espera entre buscas) não apaga nada: o
    // cookie não abre acesso sem verificar, e a próxima entrada o substitui.
    if (atual.estado === 'invalido') return erro('nao_autenticado', 401);
    // Outra aba pode ter entrado com outra sessão: não gira nem apaga, só recusa.
    if (atual.sessionId !== sessaoAlvo) return erro('nao_autenticado', 401);

    /** Admissão no banco: a mesma RPC do pedido comum, com o evento de auditoria da rota.
     * `p_aceitar_familiar`: a sessão familiar dedicada tem admissão própria; sem ela, a RPC
     * só tenta as regras da equipe. Não abre nada a mais: só aceita a sessão do próprio token. */
    const admitir = async (usuarioId: string): Promise<'ok' | 'negada' | 'erro'> => {
      const resultado = await contexto.cliente.schema('api').rpc('consultar_sessao_pedido_nativa', {
        p_request_id: requestId,
        p_rota: rotaDoPedido(request),
        p_aceitar_familiar: true,
      });
      if (resultado.error) return 'erro';
      const sessao = sessaoNativaSchema.safeParse(resultado.data);
      return resultado.data !== null &&
        sessao.success &&
        sessao.data.usuario.ativo &&
        sessao.data.usuario.id.toLowerCase() === usuarioId &&
        sessao.data.session_id.toLowerCase() === sessaoAlvo
        ? 'ok'
        : 'negada';
    };

    if (atual.estado === 'valido') {
      const agora = opcoes.agora?.() ?? Math.floor(Date.now() / 1000);
      if (atual.expiraEm - agora > LIMIAR_RENOVACAO_SEGUNDOS) {
        // Com folga não gira, mas confere a sessão: saída ou revogação recusam SEMPRE, e o
        // cookie é apagado (cenário OpenSpec "saída ou conta revogada").
        const admissao = await admitir(atual.usuarioId);
        if (admissao === 'erro') return erro('servico_indisponivel', 503);
        if (admissao === 'negada') return erro('nao_autenticado', 401, apagar());
        return Response.json(
          { dados: { expira_em: atual.expiraEm, renovado: false }, request_id: requestId },
          { headers: cabecalhosBase },
        );
      }
    }

    // Um único giro, num cliente SEM estado: o cliente do pedido carregaria o par antigo do
    // cookie e, a menos de 90 s do `exp`, giraria por conta própria antes (duas rotações, e a
    // segunda falha perderia o par novo). Nenhuma chamada `auth` do contexto antes de gravar.
    const giro = await criarClienteOtpNativo(request, fonte).cliente.auth.refreshSession({
      refresh_token: tokens.refreshToken,
    });
    if (giro.error || !giro.data.session) {
      // Refresh revogado, reusado fora da janela ou conta banida: a sessão acabou.
      if (!giro.error || credencialAuthRejeitada(giro.error))
        return erro('nao_autenticado', 401, apagar());
      return erro('servico_indisponivel', 503);
    }
    // O refresh foi girado. Retenha o novo par no contexto até conferir o alvo e o orçamento.
    contexto.gravarSessaoNoCookie(giro.data.session);
    const novo = await verificar(giro.data.session.access_token);
    if (novo.estado === 'indisponivel') {
      if (!(await contexto.prepararCookiesDaSessao(atual.usuarioId)))
        return erro('servico_indisponivel', 503);
      return await contexto.responderSessaoNova(
        erro('servico_indisponivel', 503),
        { session_id: atual.sessionId, usuario: { id: atual.usuarioId } },
        requestId,
        'renovacao',
      );
    }
    if (novo.estado !== 'valido' || novo.sessionId !== sessaoAlvo)
      return erro('nao_autenticado', 401, apagar());

    const admissao = await admitir(novo.usuarioId);
    if (admissao === 'negada') return erro('nao_autenticado', 401, apagar());
    if (!(await contexto.prepararCookiesDaSessao(novo.usuarioId)))
      return erro('servico_indisponivel', 503);
    return await contexto.responderSessaoNova(
      admissao === 'erro'
        ? erro('servico_indisponivel', 503)
        : Response.json(
            { dados: { expira_em: novo.expiraEm, renovado: true }, request_id: requestId },
            { headers: cabecalhosBase },
          ),
      { session_id: novo.sessionId, usuario: { id: novo.usuarioId } },
      requestId,
      'renovacao',
    );
  } catch {
    return erro('servico_indisponivel', 503);
  }
}

/** Expira o cookie de sessão deste fluxo e seus pedaços, presentes ou recém-gravados. */
function cookiesDeEncerramento(
  request: Request,
  supabaseUrl: URL,
  fonte: FonteDeConfiguracao,
): string[] {
  const fluxo = request.headers.get('x-fluxo');
  const nome = nomeCookieSessao(supabaseUrl, fluxo);
  const https = new URL(fonte.FFCM_APP_ORIGIN ?? 'https://invalido.test').protocol === 'https:';
  const nomes = new Set([nome, ...Array.from({ length: 5 }, (_, i) => `${nome}.${i}`)]);
  return Array.from(nomes, (n) =>
    serializeCookieHeader(n, '', {
      maxAge: 0,
      httpOnly: true,
      secure: https,
      sameSite: 'lax',
      path: '/',
    }),
  );
}
