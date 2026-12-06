import { sessaoNativaSchema } from '../../../../packages/contracts/src/identidade.ts';
import type { z } from 'zod';
import { credencialAuthRejeitada, type criarContextoAuthNativo } from './cliente.ts';
import { rotaDoPedido } from './pedido.ts';
import { verificarTokenAcessoLocal } from './token-acesso-local.ts';

/** Ponto único da autenticação por pedido (item 32 do plano de arquitetura de 06/12/2026).
 *
 * Toda rota que precisa saber QUEM chama passa por aqui, em vez de repetir a conferência do
 * token. Duas camadas:
 *
 * - `verificarTokenAcesso`: o token de acesso do cookie `HttpOnly`. Hoje é o `getUser` do
 *   GoTrue (uma ida à rede); é o único lugar a trocar quando a verificação local com chave
 *   assimétrica entrar. Não autoriza nada: só diz de quem é o token.
 * - `autenticarSessaoPedido`: o padrão das rotas antigas, que além do token consulta a sessão
 *   no banco (`api.consultar_sessao_pedido_nativa`) e a compara com o `x-sessao` do pedido.
 *
 * Autorização continua no banco: a RPC de negócio reconfere sessão, concessão e revogação na
 * própria transação. Perfil, capacidade e origem seguem em cada rota, porque variam.
 *
 * Ficam fora, de propósito, os `getUser` que não validam um pedido comum: as entradas
 * (`callback`, `tecnica`, `interno`, `familiar`, `confirmar-email-interno`,
 * `verificar-convite-familiar`), que conferem e-mail e identidades logo depois do login, e a
 * agenda Google (`compor-agenda-google`), que lê o `sub` Google das identidades do usuário.
 * O registro de turno (`supabase/functions/_shared/registro-turno-edge.ts`) já verifica o token
 * localmente com `getClaims` e confere o `session_id` ali mesmo: fica como está até a troca da
 * verificação, que deve trazê-lo para este módulo. */

export type ContextoAuthNativo = Pick<
  ReturnType<typeof criarContextoAuthNativo>,
  'cliente' | 'cookiesAlterados'
> &
  Partial<
    Pick<
      ReturnType<typeof criarContextoAuthNativo>,
      'tokenLocal' | 'lerTokensDoPedido' | 'supabaseUrl'
    >
  >;

export type SessaoNativa = z.infer<typeof sessaoNativaSchema>;

export type ResultadoToken =
  | Readonly<{
      estado: 'autenticado';
      usuarioId: string;
      /** `session_id` do token quando a verificação o expõe; `null` com o `getUser`. */
      sessionId: string | null;
    }>
  | Readonly<{ estado: 'nao_autenticado' }>
  /** `erro` só serve para registrar a causa (`causaDaFalha`); nunca vai à resposta. */
  | Readonly<{ estado: 'servico_indisponivel'; erro: unknown }>;

export type OpcoesToken = Readonly<{
  /** Chamado logo depois da ida ao Auth; pode lançar para abortar o pedido. */
  verificarCancelamento?: () => void;
  /** Cookie renovado pelo SDK durante o pedido (o pedido não devolve cookies novos):
   * - `recusar` (padrão): `nao_autenticado`, antes de olhar o erro;
   * - `recusar_apos_erro`: `nao_autenticado`, depois de classificar o erro (leituras da sessão);
   * - `ignorar`: segue (saída, que encerra a sessão mesmo depois de uma renovação). */
  cookiesAlterados?: 'recusar' | 'recusar_apos_erro' | 'ignorar';
  /** Classificação do erro do Auth como credencial recusada (401) em vez de falha (503). */
  credencialRecusada?: (erro: { name: string; status?: number }) => boolean;
}>;

export async function verificarTokenAcesso(
  contexto: ContextoAuthNativo,
  opcoes: OpcoesToken = {},
): Promise<ResultadoToken> {
  // Item 32, parte 2: com `FFCM_TOKEN_LOCAL`, assinatura conferida pelo JWKS em memória, sem
  // ida ao Auth. O SDK não vê sessão vencendo (`cliente.ts`), então nenhum cookie muda aqui.
  if (contexto.tokenLocal) {
    // Interruptor ligado nunca volta ao `getUser`: contexto incompleto falha fechado.
    if (!contexto.lerTokensDoPedido || !contexto.supabaseUrl)
      return { estado: 'servico_indisponivel', erro: new Error('Contexto sem leitura do token.') };
    const local = await verificarTokenAcessoLocal({
      lerTokensDoPedido: contexto.lerTokensDoPedido,
      supabaseUrl: contexto.supabaseUrl,
    });
    opcoes.verificarCancelamento?.();
    return local;
  }
  const cookies = opcoes.cookiesAlterados ?? 'recusar';
  const recusada = opcoes.credencialRecusada ?? credencialAuthRejeitada;
  const usuario = await contexto.cliente.auth.getUser();
  opcoes.verificarCancelamento?.();
  if (cookies === 'recusar' && contexto.cookiesAlterados) return { estado: 'nao_autenticado' };
  if (usuario.error)
    return recusada(usuario.error)
      ? { estado: 'nao_autenticado' }
      : { estado: 'servico_indisponivel', erro: usuario.error };
  if (cookies === 'recusar_apos_erro' && contexto.cookiesAlterados)
    return { estado: 'nao_autenticado' };
  if (!usuario.data.user) return { estado: 'nao_autenticado' };
  return { estado: 'autenticado', usuarioId: usuario.data.user.id, sessionId: null };
}

export type ResultadoSessaoPedido =
  | Readonly<{ estado: 'autorizado'; sessao: SessaoNativa }>
  | Readonly<{ estado: 'nao_autenticado' }>
  | Readonly<{ estado: 'servico_indisponivel'; erro: unknown }>;

export type OpcoesSessaoPedido = Readonly<{
  /** `x-sessao` do pedido, já presente: a sessão do banco precisa ser exatamente esta. */
  alvo: string;
  /** `p_request_id` da consulta de sessão; sem ele, um novo. */
  requestId?: string;
  /** `p_aceitar_familiar`, enviado só quando informado. */
  aceitarFamiliar?: boolean;
  /** Chamado depois do Auth e depois da consulta de sessão; pode lançar para abortar. */
  verificarCancelamento?: () => void;
}>;

/** Token + sessão do banco + `x-sessao`. Origem, perfil e capacidade ficam com a rota. */
export async function autenticarSessaoPedido(
  request: Request,
  contexto: ContextoAuthNativo,
  opcoes: OpcoesSessaoPedido,
): Promise<ResultadoSessaoPedido> {
  const { alvo, verificarCancelamento } = opcoes;
  const token = await verificarTokenAcesso(
    contexto,
    verificarCancelamento ? { verificarCancelamento } : {},
  );
  if (token.estado !== 'autenticado') return token;
  // Verificação local do token traz o `session_id`: recusa cedo a sessão trocada. A consulta
  // abaixo continua sendo a conferência que vale.
  if (token.sessionId !== null && token.sessionId.toLowerCase() !== alvo.toLowerCase())
    return { estado: 'nao_autenticado' };
  const resultado = await contexto.cliente.schema('api').rpc('consultar_sessao_pedido_nativa', {
    p_request_id: opcoes.requestId ?? crypto.randomUUID(),
    p_rota: rotaDoPedido(request),
    ...(opcoes.aceitarFamiliar === undefined ? {} : { p_aceitar_familiar: opcoes.aceitarFamiliar }),
  });
  verificarCancelamento?.();
  if (contexto.cookiesAlterados) return { estado: 'nao_autenticado' };
  if (resultado.error) return { estado: 'servico_indisponivel', erro: resultado.error };
  const sessao = sessaoNativaSchema.safeParse(resultado.data);
  if (
    !sessao.success ||
    !sessao.data.usuario.ativo ||
    sessao.data.usuario.id !== token.usuarioId ||
    sessao.data.session_id.toLowerCase() !== alvo.toLowerCase()
  )
    return { estado: 'nao_autenticado' };
  return { estado: 'autorizado', sessao: sessao.data };
}
