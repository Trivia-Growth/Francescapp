import { z } from 'zod';
import { uuidSchema } from '../../../packages/contracts/src/comum.ts';
import {
  criarErroPublicoSemCampos,
  statusErroHttp,
  type CodigoErro,
} from '../../../packages/contracts/src/erros.ts';
import {
  caminhoTour,
  estadoTourSchema,
  marcarTourSchema,
} from '../../../packages/contracts/src/tour.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import { casarCaminho } from '../../../supabase/functions/_shared/edge/caminho-edge.ts';
import { credencialAuthRejeitada, criarContextoAuthNativo } from './auth-nativo/cliente.ts';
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

const headers = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

/** J13 (FR-111): lê e grava a marca do tour de primeiro acesso da própria pessoa. A autorização
 * (sessão válida, conta ativa, escolha do tour) é do banco; aqui só a fronteira HTTP. */
export function criarRotaTour(fonte: FonteDeConfiguracao, criarContexto = criarContextoAuthNativo) {
  return async (request: Request): Promise<Response> => {
    const requestId = crypto.randomUUID();
    const erro = (codigo: CodigoErro) =>
      Response.json(criarErroPublicoSemCampos(codigo, requestId), {
        status: statusErroHttp[codigo],
        headers,
      });
    const url = new URL(request.url);
    const gravar = request.method === 'POST';
    if (!casarCaminho([caminhoTour], url.pathname) || (!gravar && request.method !== 'GET'))
      return erro('nao_encontrado');
    if (url.hash || url.search) return erro('entrada_invalida');
    const sessao = uuidSchema.safeParse(request.headers.get('x-sessao'));
    if (!sessao.success) return erro('nao_autenticado');

    try {
      const contexto = criarContexto(request, fonte);
      if (gravar && request.headers.get('origin') !== contexto.origem) return erro('sem_permissao');
      const identidade = await contexto.cliente.auth.getUser();
      request.signal.throwIfAborted();
      if (contexto.cookiesAlterados) return erro('nao_autenticado');
      if (identidade.error)
        return erro(
          credencialAuthRejeitada(identidade.error) ? 'nao_autenticado' : 'servico_indisponivel',
        );
      if (!identidade.data.user) return erro('nao_autenticado');

      const marca = gravar
        ? marcarTourSchema.safeParse(await lerJsonLimitado(request, 512).catch(() => null))
        : undefined;
      if (marca && !marca.success) return erro('entrada_invalida');
      request.signal.throwIfAborted();
      const resposta = await contexto.cliente.schema('api').rpc('tour_primeiro_acesso', {
        p_sessao_id: sessao.data.toLowerCase(),
        p_request_id: requestId,
        ...(marca?.success && { p_acao: marca.data.acao }),
      });
      request.signal.throwIfAborted();
      if (contexto.cookiesAlterados || resposta.status === 401) return erro('nao_autenticado');
      if (resposta.error) return erro('servico_indisponivel');
      const negativa = erroRpcSchema.safeParse(resposta.data);
      if (negativa.success) return erro(negativa.data.erro.codigo);
      return Response.json(
        { dados: estadoTourSchema.parse(resposta.data), request_id: requestId },
        { headers },
      );
    } catch {
      return erro('servico_indisponivel');
    }
  };
}
