import { z } from 'zod';
import { uuidSchema } from '../../../packages/contracts/src/comum.ts';
import {
  criarErroPublicoSemCampos,
  statusErroHttp,
  type CodigoErro,
} from '../../../packages/contracts/src/erros.ts';
import { planoHttp } from '../../../packages/contracts/src/plano-http.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import { autenticarSessaoPedido } from './auth-nativo/autenticacao-pedido.ts';
import { criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import { lerJsonLimitado } from './ler-json-ate-8-kib.ts';

const negativa = z.object({
  erro: z.object({ codigo: z.enum(['nao_autenticado', 'sem_permissao', 'conflito']) }),
});
const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

export async function atenderPrimeiroCompartilhamentoPlano(
  request: Request,
  pacienteId: string,
  fonte: FonteDeConfiguracao,
): Promise<Response> {
  const requestId = crypto.randomUUID();
  const erro = (codigo: CodigoErro) =>
    Response.json(criarErroPublicoSemCampos(codigo, requestId), {
      status: statusErroHttp[codigo],
      headers,
    });
  const preparar = request.method === 'POST';
  if (!preparar && request.method !== 'GET') return erro('nao_encontrado');
  const paciente = uuidSchema.safeParse(pacienteId);
  if (!paciente.success || new URL(request.url).search) return erro('entrada_invalida');
  const sessao = uuidSchema.safeParse(request.headers.get('x-sessao'));
  if (!sessao.success) return erro('nao_autenticado');
  try {
    const contexto = criarContextoAuthNativo(request, fonte);
    if (preparar) {
      if (request.headers.get('origin') !== contexto.origem) return erro('sem_permissao');
      if (
        request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !==
          'application/json' ||
        !planoHttp.prepararPrimeiroCompartilhamento.entrada.safeParse(
          await lerJsonLimitado(request, 256).catch(() => null),
        ).success
      )
        return erro('entrada_invalida');
    }
    const autorizar = () =>
      autenticarSessaoPedido(request, contexto, { alvo: sessao.data.toLowerCase() });
    const inicial = await autorizar();
    if (inicial.estado !== 'autorizado') return erro(inicial.estado);
    request.signal.throwIfAborted();
    const resposta = await contexto.cliente.schema('api').rpc('primeiro_compartilhamento_plano', {
      p_paciente_id: paciente.data.toLowerCase(),
      p_sessao_id: sessao.data.toLowerCase(),
      p_request_id: requestId,
      p_preparar: preparar,
    });
    request.signal.throwIfAborted();
    if (contexto.cookiesAlterados || resposta.status === 401) return erro('nao_autenticado');
    if (resposta.error) return erro('servico_indisponivel');
    const recusado = negativa.safeParse(resposta.data);
    if (recusado.success) return erro(recusado.data.erro.codigo);
    return Response.json(
      {
        dados: planoHttp.consultarPrimeiroCompartilhamento.saida.parse(resposta.data),
        request_id: requestId,
      },
      { headers },
    );
  } catch {
    return erro('servico_indisponivel');
  }
}
