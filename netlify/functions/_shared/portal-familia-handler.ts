import { uuidSchema } from '../../../packages/contracts/src/comum.ts';
import {
  type CodigoErro,
  criarErroPublicoSemCampos,
  statusErroHttp,
} from '../../../packages/contracts/src/erros.ts';
import {
  caminhoPortalFamilia,
  cursorPortalFamiliaSchema,
  erroPortalFamiliaRpcSchema,
  feedPortalFamiliaRpcSchema,
  instantePortalFamiliaSchema,
  marcaPortalFamiliaSchema,
} from '../../../packages/contracts/src/portal-familia.ts';
import { casarCaminho } from '../../../supabase/functions/_shared/edge/caminho-edge.ts';
import type { criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import { verificarTokenAcesso } from './auth-nativo/autenticacao-pedido.ts';

// Indicação de interface, nunca autorização. A RPC de pedidos revalida
// sessão, vínculo e chaves. Uma leitura lenta não pode consumir o prazo do feed.
async function anunciarPedidos(consultar: () => Promise<boolean>) {
  let limite: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      consultar(),
      new Promise<false>((resolver) => {
        limite = setTimeout(() => resolver(false), 500);
      }),
    ]);
  } finally {
    clearTimeout(limite);
  }
}

export async function atenderPortalFamilia(
  request: Request,
  contexto: ReturnType<typeof criarContextoAuthNativo>,
  pedidosDisponiveis?: () => Promise<boolean>,
): Promise<Response> {
  const requestId = crypto.randomUUID();
  const headers = {
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  };
  const erro = (codigo: CodigoErro) =>
    Response.json(criarErroPublicoSemCampos(codigo, requestId), {
      status: statusErroHttp[codigo],
      headers,
    });
  const url = new URL(request.url);
  const rota = casarCaminho([caminhoPortalFamilia], url.pathname);
  const marcar = request.method === 'POST';
  if (!rota || (!marcar && request.method !== 'GET')) return erro('nao_encontrado');
  if (marcar && request.headers.get('origin') !== contexto.origem) return erro('entrada_invalida');

  const caso = uuidSchema.safeParse(rota.parametros.paciente_id);
  const sessao = uuidSchema.safeParse(request.headers.get('x-sessao'));
  if (!caso.success || !sessao.success || url.searchParams.size > 1)
    return erro('entrada_invalida');
  const pacienteId = caso.data.toLowerCase();
  const cursor = marcar ? null : decodificarCursor(url.searchParams.get('cursor'));
  const corte = marcar
    ? instantePortalFamiliaSchema.safeParse(url.searchParams.get('corte'))
    : null;
  if (marcar ? !corte?.success : url.searchParams.size !== 0 && cursor === null)
    return erro('entrada_invalida');

  // Pedido cancelado: o `noPrazo` de quem chama já descartou esta resposta.
  const token = await verificarTokenAcesso(contexto, {
    verificarCancelamento: () => request.signal.throwIfAborted(),
  });
  if (token.estado !== 'autenticado') return erro(token.estado);

  const resultado = await contexto.cliente.schema('api').rpc('portal_familia', {
    p_sessao_id: sessao.data.toLowerCase(),
    p_request_id: requestId,
    p_paciente_id: pacienteId,
    p_marcar: marcar,
    p_corte: corte?.data ?? cursor?.corte ?? null,
    p_cursor_instante: cursor?.instante ?? null,
    p_cursor_tipo: cursor?.tipo ?? null,
    p_cursor_id: cursor?.id ?? null,
    p_cursor_mac: cursor?.mac ?? null,
  });
  if (request.signal.aborted) return erro('servico_indisponivel');
  if (contexto.cookiesAlterados) return erro('nao_autenticado');
  if (resultado.error) {
    return erro(resultado.status === 401 ? 'nao_autenticado' : 'servico_indisponivel');
  }
  const negativa = erroPortalFamiliaRpcSchema.safeParse(resultado.data);
  if (negativa.success) return erro(negativa.data.erro.codigo);
  const resposta = marcar
    ? marcaPortalFamiliaSchema.safeParse(resultado.data)
    : feedPortalFamiliaRpcSchema.safeParse(resultado.data);
  if (!resposta.success || resposta.data.paciente_id !== pacienteId)
    return erro('servico_indisponivel');
  const dados =
    'proximo_cursor' in resposta.data
      ? {
          ...resposta.data,
          ...(!cursor && pedidosDisponiveis && (await anunciarPedidos(pedidosDisponiveis))
            ? { pedidos_acesso_disponiveis: true }
            : {}),
          proximo_cursor: resposta.data.proximo_cursor
            ? btoa(JSON.stringify(resposta.data.proximo_cursor))
            : null,
        }
      : resposta.data;
  return Response.json({ dados, request_id: requestId }, { headers });
}

function decodificarCursor(cursor: string | null) {
  if (!cursor || cursor.length > 400) return null;
  try {
    return cursorPortalFamiliaSchema.safeParse(JSON.parse(atob(cursor))).data ?? null;
  } catch {
    return null;
  }
}
