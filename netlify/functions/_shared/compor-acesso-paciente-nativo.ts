import {
  executarAcessoPacientePrivado,
  prepararAcessoPacientePrivado,
} from '../../../packages/cadastro/src/acesso-paciente-privado.ts';
import { sessaoNativaSchema } from '../../../packages/contracts/src/identidade.ts';
import { credencialAuthRejeitada, criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import { rotaDoPedido, umaAutenticacaoPorLeitura } from './auth-nativo/pedido.ts';
import { carregarCofreNativo } from './cofre-nativo.ts';
import { metadadosAtestadoNativo } from './compor-pacientes-nativo.ts';
import type { DependenciasNativas } from './configurar-dependencias-nativas.ts';
import { causaDaFalha, registrarFalhaOperacional } from './falha-operacional.ts';
import { criarIdempotenciaNativa } from './idempotencia-nativa.ts';
import { executarRpcAcessoPaciente } from './acesso-paciente-rpc.ts';

/** Preparação server-only: sem rota, grant ou ativação das RPCs futuras. */
export async function comporAcessoPacienteNativo(
  request: Request,
  solicitacao: {
    acao: 'conceder' | 'revogar';
    pacienteId: unknown;
    acessoId: unknown;
    reservaId?: unknown;
    geracaoReserva?: unknown;
    corpo: unknown;
    cabecalhos: unknown;
  },
  dependencias: DependenciasNativas,
) {
  const controle = new AbortController();
  const cancelar = () => controle.abort();
  if (request.signal.aborted) cancelar();
  else request.signal.addEventListener('abort', cancelar, { once: true });
  const temporizador = setTimeout(cancelar, 15_000);
  const requestId = crypto.randomUUID();
  let mutacaoIniciada = false;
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
      const usuario = await contexto.cliente.auth.getUser();
      verificarCancelamento();
      if (contexto.cookiesAlterados) return { estado: 'nao_autenticado' as const };
      if (usuario.error)
        return {
          estado: credencialAuthRejeitada(usuario.error)
            ? ('nao_autenticado' as const)
            : ('servico_indisponivel' as const),
        };
      if (!usuario.data.user) return { estado: 'nao_autenticado' as const };
      const resultado = await contexto.cliente.schema('api').rpc('consultar_sessao_pedido_nativa', {
        p_request_id: requestId,
        p_rota: rotaDoPedido(request),
      });
      verificarCancelamento();
      if (contexto.cookiesAlterados) return { estado: 'nao_autenticado' as const };
      if (resultado.error) return { estado: 'servico_indisponivel' as const };
      const sessao = sessaoNativaSchema.safeParse(resultado.data);
      if (
        !sessao.success ||
        !sessao.data.usuario.ativo ||
        sessao.data.usuario.id !== usuario.data.user.id ||
        sessao.data.session_id.toLowerCase() !== alvo.toLowerCase()
      )
        return { estado: 'nao_autenticado' as const };
      // J4b: o CM responsável (perfil profissional) também chega ao banco, que confere a
      // alçada no caso (`cadastro.gere_caso`) e audita a recusa. Família não passa daqui.
      if (
        sessao.data.usuario.perfil !== 'administrador' &&
        sessao.data.usuario.perfil !== 'profissional'
      )
        return { estado: 'sem_permissao' as const };
      return {
        estado: 'autorizado' as const,
        usuario_id: sessao.data.usuario.id,
        session_id: sessao.data.session_id,
      };
    });
    const inicial = await noPrazo(autorizar);
    if (inicial.estado !== 'autorizado')
      return { ok: false as const, erro: { codigo: inicial.estado }, request_id: requestId };
    const cofre = await noPrazo(() =>
      carregarCofreNativo(
        dependencias.pool,
        dependencias.referencias,
        dependencias.keyIdAtestado,
        controle.signal,
      ),
    );
    const transporte = await noPrazo(() =>
      prepararAcessoPacientePrivado(
        {
          ...solicitacao,
          contexto: {
            ...metadadosAtestadoNativo(dependencias.keyIdAtestado, requestId, Date.now()),
            usuario_id: inicial.usuario_id,
            session_id: inicial.session_id,
            request_id: requestId,
          },
        },
        {
          cifra: cofre.cifra,
          atestador: cofre.atestador,
          idempotencia: criarIdempotenciaNativa(cofre.cifra),
        },
      ),
    );
    const resultado = await noPrazo(() =>
      executarAcessoPacientePrivado(transporte, async (rota, entrada) => {
        verificarCancelamento();
        mutacaoIniciada = true;
        return executarRpcAcessoPaciente(contexto.cliente.schema('api'), rota, entrada);
      }),
    );
    const atual = await noPrazo(autorizar);
    if (
      atual.estado !== 'autorizado' ||
      atual.usuario_id.toLowerCase() !== inicial.usuario_id.toLowerCase() ||
      atual.session_id.toLowerCase() !== inicial.session_id.toLowerCase()
    )
      return {
        ok: false as const,
        erro: { codigo: 'pendencia_externa' as const },
        request_id: requestId,
      };
    return resultado;
  } catch (falha) {
    // Este `catch` cobria a operação inteira sem deixar rastro, e a resposta opaca
    // `pendencia_externa` era tudo o que sobrava. Mesmo defeito já corrigido na fatia de
    // credenciais em 24/11/2026.
    registrarFalhaOperacional({
      rota: 'acesso-paciente',
      etapa: 'operacao',
      request_id: requestId,
      causa: causaDaFalha(falha),
    });
    return {
      ok: false as const,
      erro: {
        codigo: mutacaoIniciada
          ? ('pendencia_externa' as const)
          : ('servico_indisponivel' as const),
      },
      request_id: requestId,
    };
  } finally {
    clearTimeout(temporizador);
    request.signal.removeEventListener('abort', cancelar);
  }
}
