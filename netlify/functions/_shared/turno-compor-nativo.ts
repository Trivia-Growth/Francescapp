import type { ConexaoCofrePostgres } from '../../../supabase/functions/_shared/cofre-vault-postgres.ts';
import { sessaoNativaSchema } from '../../../packages/contracts/src/identidade.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import type { ReferenciasCifraCofre } from '../../../supabase/functions/_shared/cofre-vault.ts';
import { operarTurnoNativo } from './turno-nativo.ts';
import { credencialAuthRejeitada, criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import { rotaDoPedido, umaAutenticacaoPorLeitura } from './auth-nativo/pedido.ts';
import { carregarCofreNativo } from './cofre-nativo.ts';
import { metadadosAtestadoNativo } from './compor-pacientes-nativo.ts';
import { executarTurnoNativo } from './turno-executor-nativo.ts';
import { criarIdempotenciaNativa } from './idempotencia-nativa.ts';

type Comando = Parameters<typeof operarTurnoNativo>[1];
type Resultado = Awaited<ReturnType<typeof operarTurnoNativo>>;

/** Composição server-only, sem rota pública ou concessão de privilégio à RPC. */
export async function comporTurnoNativo(
  request: Request,
  comando: Comando,
  dependencias: {
    fonte: FonteDeConfiguracao;
    pool: ConexaoCofrePostgres;
    referencias: ReferenciasCifraCofre;
    keyIdAtestado: string;
  },
): Promise<Resultado> {
  const requestIdNegacao = crypto.randomUUID();
  const controle = new AbortController();
  const cancelar = () => controle.abort();
  if (request.signal.aborted) cancelar();
  else request.signal.addEventListener('abort', cancelar, { once: true });
  const temporizador = setTimeout(cancelar, 15_000);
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
    verificarCancelamento();
    // O corpo já pode ter sido lido pelo handler; a composição usa apenas os
    // cabeçalhos e a URL para autenticação e autorização.
    const pedido = new Request(request.url, {
      method: request.method,
      headers: request.headers,
      signal: controle.signal,
    });
    const contexto = criarContextoAuthNativo(pedido, dependencias.fonte);
    const autorizar = umaAutenticacaoPorLeitura(request, async () => {
      const alvo = request.headers.get('x-sessao');
      if (
        !alvo ||
        (!['consultar', 'consultar_atual', 'consultar_ultimo'].includes(comando.operacao) &&
          request.headers.get('origin') !== contexto.origem)
      )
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
        p_request_id: crypto.randomUUID(),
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
      // Recusa auditada antes do Vault; esta RPC só registra resultado negado.
      if (sessao.data.usuario.perfil !== 'profissional') {
        const acoes = {
          abrir: 'api.abrir_turno',
          encerrar: 'api.encerrar_turno',
          consultar: 'api.consultar_turno',
          consultar_atual: 'api.consultar_turno',
          consultar_ultimo: 'api.consultar_turno',
        } as const;
        const parametros = {
          p_request_id: requestIdNegacao,
          p_acao: acoes[comando.operacao],
          p_paciente_id: comando.paciente_id,
          p_turno_id:
            comando.operacao === 'consultar_atual' || comando.operacao === 'consultar_ultimo'
              ? null
              : comando.turno_id,
        };
        const negacao = await contexto.cliente
          .schema('api')
          .rpc('registrar_negacao_turno', parametros);
        verificarCancelamento();
        if (negacao.error || negacao.data !== true)
          return { estado: 'servico_indisponivel' as const };
        return { estado: 'sem_permissao' as const };
      }
      return {
        estado: 'autorizado' as const,
        identidade: { usuario_id: sessao.data.usuario.id, session_id: sessao.data.session_id },
      };
    });
    const inicial = await noPrazo(autorizar);
    if (inicial.estado !== 'autorizado')
      return { ok: false, erro: { codigo: inicial.estado }, request_id: requestIdNegacao };
    const cofre = await noPrazo(() =>
      carregarCofreNativo(
        dependencias.pool,
        dependencias.referencias,
        dependencias.keyIdAtestado,
        controle.signal,
      ),
    );
    return await noPrazo(() =>
      operarTurnoNativo(pedido, comando, {
        autorizar: async () => inicial,
        revalidar: autorizar,
        metadados: (requestId) =>
          metadadosAtestadoNativo(dependencias.keyIdAtestado, requestId, Date.now()),
        idempotencia: criarIdempotenciaNativa(cofre.cifra),
        atestador: cofre.atestador,
        executar: (_request, transporte) => {
          verificarCancelamento();
          mutacaoIniciada = !['consultar', 'consultar_atual', 'consultar_ultimo'].includes(
            comando.operacao,
          );
          return executarTurnoNativo(contexto.cliente, transporte);
        },
      }),
    );
  } catch {
    return {
      ok: false,
      erro: { codigo: mutacaoIniciada ? 'pendencia_externa' : 'servico_indisponivel' },
      request_id: crypto.randomUUID(),
    };
  } finally {
    clearTimeout(temporizador);
    request.signal.removeEventListener('abort', cancelar);
  }
}
