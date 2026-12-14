import { aceitarConviteNaEntrada } from './ativar-convite-familiar.ts';
import type { DependenciasNativas } from '../configurar-dependencias-nativas.ts';
import { provaConviteFamiliarSchema } from '../../../../packages/contracts/src/identidade.ts';
import { entrarInternoSchema } from '../../../../packages/contracts/src/acessos.ts';
import { criarErroPublicoSemCampos } from '../../../../packages/contracts/src/erros.ts';
import { sessaoNativaSchema } from '../../../../packages/contracts/src/identidade.ts';
import type { FonteDeConfiguracao } from '../../../../supabase/functions/_shared/configuracao.ts';
import { caixaConviteFamiliarLocal } from './caixa-convite-familiar-local.ts';
import { credencialAuthRejeitada, criarContextoAuthNativo } from './cliente.ts';
import { cabecalhosAuthInterno, lerEntradaInterna } from './entrada-interna.ts';

/** Password é método próprio; admissão SQL não usa exceção técnica ou identidade Google. */
export async function entrarInternoNativo(
  request: Request,
  fonte: FonteDeConfiguracao,
  obterDependencias?: () => DependenciasNativas,
) {
  const requestId = crypto.randomUUID();
  const erro = (
    codigo: 'entrada_invalida' | 'nao_autenticado' | 'servico_indisponivel',
    status: number,
  ) =>
    Response.json(criarErroPublicoSemCampos(codigo, requestId), {
      status,
      headers: cabecalhosAuthInterno,
    });
  let entrada: unknown;
  try {
    entrada = await lerEntradaInterna(request, '/api/auth/interno');
  } catch {
    return erro('entrada_invalida', 422);
  }
  const credenciais = entrarInternoSchema
    .extend({ convite: provaConviteFamiliarSchema.optional() })
    .safeParse(entrada);
  if (!credenciais.success) return erro('entrada_invalida', 422);
  const ticket = credenciais.data.convite;
  if (
    ticket &&
    (!obterDependencias ||
      !caixaConviteFamiliarLocal(fonte) ||
      fonte.FFCM_AUTH_FAMILIAR_ATIVADO !== 'true')
  )
    return erro('entrada_invalida', 422);
  try {
    const contexto = criarContextoAuthNativo(request, fonte);
    if (request.headers.get('origin') !== contexto.origem) return erro('entrada_invalida', 422);
    const login = await contexto.cliente.auth.signInWithPassword({
      email: credenciais.data.email.toLowerCase(),
      password: credenciais.data.senha,
    });
    if (login.error)
      return credencialAuthRejeitada(login.error)
        ? erro('nao_autenticado', 401)
        : erro('servico_indisponivel', 503);
    if (!login.data.session || !login.data.user) return erro('servico_indisponivel', 503);
    const identidade = await contexto.cliente.auth.getUser();
    if (
      identidade.error ||
      !identidade.data.user ||
      identidade.data.user.id !== login.data.user.id ||
      !identidade.data.user.email_confirmed_at
    )
      return erro('nao_autenticado', 401);
    let destino: string | null = null;
    if (ticket && obterDependencias) {
      destino = await aceitarConviteNaEntrada(
        ticket,
        'interno',
        contexto,
        identidade.data.user,
        login.data.session.access_token,
        obterDependencias(),
        request.signal,
      );
      if (!destino) return erro('nao_autenticado', 401);
    }
    if (!(await contexto.prepararCookiesDaSessao(identidade.data.user.id)))
      return erro('servico_indisponivel', 503);
    const admissao = await contexto.admitirSessao('interna', requestId);
    if (admissao.error) return erro('servico_indisponivel', 503);
    const sessao = sessaoNativaSchema.safeParse(admissao.data);
    if (
      !sessao.success ||
      !sessao.data.usuario.ativo ||
      sessao.data.usuario.id !== identidade.data.user.id ||
      request.signal.aborted
    )
      return erro('nao_autenticado', 401);
    if (
      fonte.FFCM_AUTH_FAMILIAR_ATIVADO === 'true' &&
      caixaConviteFamiliarLocal(fonte) &&
      sessao.data.usuario.perfil === 'familia'
    ) {
      const vinculo = await contexto.cliente
        .schema('api')
        .rpc('materializar_acesso_familiar_nativa', { p_request_id: requestId });
      if (vinculo.error) return erro('servico_indisponivel', 503);
    }
    return await contexto.responderSessaoNova(
      Response.json(
        { dados: sessao.data, request_id: requestId },
        {
          headers: {
            ...cabecalhosAuthInterno,
            ...(destino ? { 'X-FFCM-Caso-Convite': destino } : {}),
          },
        },
      ),
      sessao.data,
      requestId,
    );
  } catch {
    return erro('servico_indisponivel', 503);
  }
}
