import { z } from 'zod';
import {
  caminhoAvisosAparelho,
  estadoAvisosAparelhoSchema,
  pedidoAvisosAparelhoSchema,
} from '../../../packages/contracts/src/avisos-aparelho.ts';
import { uuidSchema } from '../../../packages/contracts/src/comum.ts';
import {
  criarErroPublicoSemCampos,
  statusErroHttp,
  type CodigoErro,
} from '../../../packages/contracts/src/erros.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import { casarCaminho } from '../../../supabase/functions/_shared/edge/caminho-edge.ts';
import { endpointDePushAceito } from '../../../supabase/functions/_shared/push/web-push.ts';
import { criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import { verificarTokenAcesso } from './auth-nativo/autenticacao-pedido.ts';
import { lerJsonLimitado } from './ler-json-ate-8-kib.ts';

const erroRpcSchema = z
  .object({
    erro: z
      .object({
        codigo: z.enum(['entrada_invalida', 'nao_autenticado', 'sem_permissao', 'nao_encontrado']),
      })
      .strict(),
  })
  .strict();
const respostaRpcSchema = estadoAvisosAparelhoSchema.omit({ chave_publica: true });

const headers = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

/** Item 36: inscrição deste aparelho nos avisos por Web Push. Só a fronteira HTTP: sessão,
 * perfil, interruptor e dono da inscrição são decididos no banco (`api.avisos_aparelho`).
 * A chave pública VAPID vem do ambiente da função; sem ela, o aparelho não é convidado. */
export function criarRotaAvisosAparelho(
  fonte: FonteDeConfiguracao,
  criarContexto = criarContextoAuthNativo,
) {
  const chavePublica = /^[A-Za-z0-9_-]{87}$/.test(fonte.FFCM_PUSH_VAPID_PUBLICA ?? '')
    ? (fonte.FFCM_PUSH_VAPID_PUBLICA as string)
    : null;
  return async (request: Request): Promise<Response> => {
    const requestId = crypto.randomUUID();
    const erro = (codigo: CodigoErro) =>
      Response.json(criarErroPublicoSemCampos(codigo, requestId), {
        status: statusErroHttp[codigo],
        headers,
      });
    const url = new URL(request.url);
    if (!casarCaminho([caminhoAvisosAparelho], url.pathname) || request.method !== 'POST')
      return erro('nao_encontrado');
    if (url.hash || url.search) return erro('entrada_invalida');
    const sessao = uuidSchema.safeParse(request.headers.get('x-sessao'));
    if (!sessao.success) return erro('nao_autenticado');

    try {
      const contexto = criarContexto(request, fonte);
      if (request.headers.get('origin') !== contexto.origem) return erro('sem_permissao');
      const token = await verificarTokenAcesso(contexto, {
        verificarCancelamento: () => request.signal.throwIfAborted(),
      });
      if (token.estado !== 'autenticado') return erro(token.estado);
      const pedido = pedidoAvisosAparelhoSchema.safeParse(
        await lerJsonLimitado(request, 2048).catch(() => null),
      );
      if (!pedido.success) return erro('entrada_invalida');
      if (pedido.data.acao === 'inscrever') {
        // Sem chave no servidor não há como entregar: nem grava a inscrição.
        if (!chavePublica) return erro('nao_encontrado');
        if (!endpointDePushAceito(pedido.data.inscricao.endpoint)) return erro('entrada_invalida');
      }
      const inscricao =
        pedido.data.acao === 'inscrever'
          ? pedido.data.inscricao
          : pedido.data.endpoint !== undefined
            ? { endpoint: pedido.data.endpoint }
            : undefined;
      request.signal.throwIfAborted();
      const resposta = await contexto.cliente.schema('api').rpc('avisos_aparelho', {
        p_sessao_id: sessao.data.toLowerCase(),
        p_request_id: requestId,
        p_acao: pedido.data.acao,
        ...(inscricao && { p_inscricao: inscricao }),
      });
      request.signal.throwIfAborted();
      if (contexto.cookiesAlterados || resposta.status === 401) return erro('nao_autenticado');
      if (resposta.error) return erro('servico_indisponivel');
      const negativa = erroRpcSchema.safeParse(resposta.data);
      if (negativa.success) return erro(negativa.data.erro.codigo);
      const estado = respostaRpcSchema.parse(resposta.data);
      return Response.json(
        {
          dados: estadoAvisosAparelhoSchema.parse({
            ...estado,
            ativo: estado.ativo && chavePublica !== null,
            chave_publica: estado.ativo ? chavePublica : null,
          }),
          request_id: requestId,
        },
        { headers },
      );
    } catch {
      return erro('servico_indisponivel');
    }
  };
}
