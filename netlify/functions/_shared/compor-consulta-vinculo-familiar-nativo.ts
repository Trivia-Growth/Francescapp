import { entradaVinculoFamiliarPrivadoSchema } from '../../../packages/contracts/src/identidade.ts';
import { criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import { umaAutenticacaoPorLeitura } from './auth-nativo/pedido.ts';
import type { configurarDependenciasNativas } from './configurar-dependencias-nativas.ts';
import { autenticarSessaoPedido } from './auth-nativo/autenticacao-pedido.ts';

/** Consulta server-only desativada: ausência não autoriza repetir a concessão. */
export async function comporConsultaVinculoFamiliarNativo(
  request: Request,
  entrada: unknown,
  dependencias: ReturnType<typeof configurarDependenciasNativas>,
) {
  const controle = new AbortController();
  const cancelar = () => controle.abort();
  if (request.signal.aborted) cancelar();
  else request.signal.addEventListener('abort', cancelar, { once: true });
  const temporizador = setTimeout(cancelar, 15_000);

  const verificarCancelamento = () => {
    if (controle.signal.aborted) throw new Error('Pedido cancelado.');
  };
  const noPrazo = async <T>(operacao: () => Promise<T>): Promise<T> => {
    verificarCancelamento();
    let abortar!: () => void;
    const cancelamento = new Promise<never>((_, rejeitar) => {
      abortar = () => rejeitar(new Error('Pedido cancelado.'));
      controle.signal.addEventListener('abort', abortar, { once: true });
    });
    try {
      const resultado = await Promise.race([operacao(), cancelamento]);
      verificarCancelamento();
      return resultado;
    } finally {
      controle.signal.removeEventListener('abort', abortar);
    }
  };
  const requestId = crypto.randomUUID();
  try {
    const pedido = new Request(request.url, {
      method: request.method,
      headers: request.headers,
      signal: controle.signal,
    });
    const contexto = criarContextoAuthNativo(pedido, dependencias.fonte);
    const autorizar = umaAutenticacaoPorLeitura(request, async () => {
      const alvo = request.headers.get('x-sessao');
      if (!alvo || request.headers.get('origin') !== contexto.origem)
        return { estado: 'nao_autenticado' as const };
      const autenticacao = await autenticarSessaoPedido(request, contexto, {
        alvo,
        requestId: requestId,
        verificarCancelamento,
      });
      if (autenticacao.estado !== 'autorizado') return { estado: autenticacao.estado };
      const sessao = autenticacao.sessao;
      if (sessao.usuario.perfil !== 'administrador') return { estado: 'sem_permissao' as const };
      return {
        estado: 'autorizado' as const,
        usuarioId: sessao.usuario.id,
        sessionId: sessao.session_id,
      };
    });
    const inicial = await noPrazo(autorizar);
    if (inicial.estado !== 'autorizado')
      return { ok: false as const, erro: { codigo: inicial.estado }, request_id: requestId };
    const dados = entradaVinculoFamiliarPrivadoSchema
      .omit({ request_id: true, motivo: true })
      .parse(entrada);
    const resultado = await noPrazo(async () => {
      const resposta = await contexto.cliente
        .schema('api')
        .rpc('consultar_vinculo_familiar_privado', {
          p_operacao_id: dados.operacao_id,
          p_request_id: requestId,
          p_paciente_id: dados.paciente_id,
          p_familiar_id: dados.familiar_id,
        });
      if (resposta.error) throw new Error('Consulta indisponível.');
      return resposta.data;
    });
    const atual = await noPrazo(autorizar);
    if (
      atual.estado !== 'autorizado' ||
      atual.usuarioId !== inicial.usuarioId ||
      atual.sessionId !== inicial.sessionId
    )
      return {
        ok: false as const,
        erro: { codigo: 'pendencia_externa' as const },
        request_id: requestId,
      };
    if (!resultado || typeof resultado !== 'object' || Array.isArray(resultado))
      return {
        ok: false as const,
        erro: { codigo: 'pendencia_externa' as const },
        request_id: requestId,
      };
    const resposta = resultado as Record<string, unknown>;
    if (
      resposta.ok === true &&
      (resposta.estado === 'pendente' ||
        resposta.estado === 'confirmada' ||
        resposta.estado === 'revogada') &&
      Object.keys(resposta).length === 2
    )
      return { ok: true as const, estado: resposta.estado, request_id: requestId };
    if (
      resposta.ok === false &&
      resposta.codigo === 'sem_permissao' &&
      Object.keys(resposta).length === 2
    )
      return {
        ok: false as const,
        erro: { codigo: 'sem_permissao' as const },
        request_id: requestId,
      };
    return {
      ok: false as const,
      erro: { codigo: 'servico_indisponivel' as const },
      request_id: requestId,
    };
  } catch {
    return {
      ok: false as const,
      erro: { codigo: 'servico_indisponivel' as const },
      request_id: requestId,
    };
  } finally {
    clearTimeout(temporizador);
    request.signal.removeEventListener('abort', cancelar);
  }
}
