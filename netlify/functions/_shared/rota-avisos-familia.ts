import { z } from 'zod';
import {
  caminhoAvisosFamilia,
  cursorAvisosFamiliaSchema,
  listaAvisosFamiliaSchema,
  marcarAvisoFamiliaSchema,
} from '../../../packages/contracts/src/aviso-familia.ts';
import { uuidSchema } from '../../../packages/contracts/src/comum.ts';
import {
  criarErroPublicoSemCampos,
  statusErroHttp,
  type CodigoErro,
} from '../../../packages/contracts/src/erros.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import { casarCaminho } from '../../../supabase/functions/_shared/edge/caminho-edge.ts';
import { criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import { lerJsonLimitado } from './ler-json-ate-8-kib.ts';
import { verificarTokenAcesso } from './auth-nativo/autenticacao-pedido.ts';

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

export function criarRotaAvisosFamilia(
  fonte: FonteDeConfiguracao,
  criarContexto = criarContextoAuthNativo,
) {
  return async (request: Request): Promise<Response> => {
    const requestId = crypto.randomUUID();
    const erro = (codigo: CodigoErro) =>
      Response.json(criarErroPublicoSemCampos(codigo, requestId), {
        status: statusErroHttp[codigo],
        headers,
      });
    const url = new URL(request.url);
    const rota = casarCaminho([caminhoAvisosFamilia], url.pathname);
    const gravar = request.method === 'POST';
    if (!rota || (!gravar && request.method !== 'GET')) return erro('nao_encontrado');
    const caso = uuidSchema.safeParse(rota.parametros.paciente_id);
    const parametros = [...url.searchParams];
    if (!caso.success || url.hash || parametros.length > 1) return erro('entrada_invalida');
    let cursor: z.output<typeof cursorAvisosFamiliaSchema> | undefined;
    if (parametros[0]) {
      const [chave, valor] = parametros[0];
      if (chave !== 'cursor' || valor.length > 200) return erro('entrada_invalida');
      try {
        cursor = cursorAvisosFamiliaSchema.parse(JSON.parse(valor));
      } catch {
        return erro('entrada_invalida');
      }
    }
    const sessao = uuidSchema.safeParse(request.headers.get('x-sessao'));
    if (!sessao.success) return erro('nao_autenticado');

    try {
      const contexto = criarContexto(request, fonte);
      if (gravar && request.headers.get('origin') !== contexto.origem) return erro('sem_permissao');
      const token = await verificarTokenAcesso(contexto, {
        verificarCancelamento: () => request.signal.throwIfAborted(),
      });
      if (token.estado !== 'autenticado') return erro(token.estado);

      const marca = gravar
        ? marcarAvisoFamiliaSchema.safeParse(await lerJsonLimitado(request, 2048).catch(() => null))
        : undefined;
      if (marca && !marca.success) return erro('entrada_invalida');
      request.signal.throwIfAborted();
      const incluirPlano = request.headers.get('x-ffcm-avisos-plano') === '1';
      const resposta = await contexto.cliente.schema('api').rpc('avisos_familia', {
        p_sessao_id: sessao.data.toLowerCase(),
        p_request_id: requestId,
        p_paciente_id: caso.data.toLowerCase(),
        ...(cursor && {
          p_antes_instante: cursor.instante,
          p_antes_tipo: cursor.tipo,
          p_antes_origem_id: cursor.origem_id.toLowerCase(),
        }),
        ...(marca?.success && {
          p_tipo: marca.data.tipo,
          p_origem_id: marca.data.origem_id.toLowerCase(),
          p_versao: marca.data.versao,
        }),
        ...(incluirPlano && {
          p_incluir_plano: true,
          p_tipo: marca?.data?.tipo ?? null,
          p_origem_id: marca?.data?.origem_id.toLowerCase() ?? null,
          p_versao: marca?.data?.versao ?? null,
          p_antes_instante: cursor?.instante ?? null,
          p_antes_tipo: cursor?.tipo ?? null,
          p_antes_origem_id: cursor?.origem_id.toLowerCase() ?? null,
        }),
      });
      request.signal.throwIfAborted();
      if (contexto.cookiesAlterados || resposta.status === 401) return erro('nao_autenticado');
      if (resposta.error) return erro('servico_indisponivel');
      const negativa = erroRpcSchema.safeParse(resposta.data);
      if (negativa.success) return erro(negativa.data.erro.codigo);
      return Response.json(
        { dados: listaAvisosFamiliaSchema.parse(resposta.data), request_id: requestId },
        { headers },
      );
    } catch {
      return erro('servico_indisponivel');
    }
  };
}
