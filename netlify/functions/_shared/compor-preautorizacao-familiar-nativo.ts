import { uuidSchema } from '../../../packages/contracts/src/comum.ts';
import type { ConexaoCofrePostgres } from '../../../supabase/functions/_shared/cofre-vault-postgres.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import type { ReferenciasCifraCofre } from '../../../supabase/functions/_shared/cofre-vault.ts';
import { criarIdempotenciaNativa } from './idempotencia-nativa.ts';
import { operarPreautorizacaoFamiliarNativa } from './preautorizacao-familiar-nativa.ts';
import { criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import { umaAutenticacaoPorLeitura } from './auth-nativo/pedido.ts';
import { carregarCofreNativo } from './cofre-nativo.ts';
import { metadadosAtestadoNativo } from './compor-pacientes-nativo.ts';
import { autenticarSessaoPedido } from './auth-nativo/autenticacao-pedido.ts';

/** O motivo chega em texto e é cifrado aqui, no servidor, com a AAD do registro de
 * acesso — o navegador nunca monta envelope. */
type Comando =
  | { operacao: 'listar'; paciente_id: string }
  | { operacao: 'cancelar'; convite_id: string; acesso_id: string; motivo: string };
type Resultado = Awaited<ReturnType<typeof operarPreautorizacaoFamiliarNativa>>;

/** Composição server-only. Administrador-only aqui é defesa em profundidade: a
 * autorização que vale é a do banco, conferida dentro das próprias RPCs. */
export async function comporPreautorizacaoFamiliarNativo(
  request: Request,
  comando: Comando,
  dependencias: {
    fonte: FonteDeConfiguracao;
    pool: ConexaoCofrePostgres;
    referencias: ReferenciasCifraCofre;
    keyIdAtestado: string;
  },
): Promise<Resultado> {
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
    // Na mutação, a rota já leu o corpo e entregou o comando validado.
    const pedido = new Request(request.url, {
      method: request.method,
      headers: request.headers,
      signal: controle.signal,
    });
    const contexto = criarContextoAuthNativo(pedido, dependencias.fonte);
    if (comando.operacao === 'cancelar' && request.headers.get('origin') !== contexto.origem)
      return {
        ok: false,
        erro: { codigo: 'entrada_invalida' as const },
        request_id: crypto.randomUUID(),
      };
    const autorizar = umaAutenticacaoPorLeitura(request, async () => {
      const alvo = request.headers.get('x-sessao');
      if (!alvo) return { estado: 'nao_autenticado' as const };
      const autenticacao = await autenticarSessaoPedido(request, contexto, {
        alvo,
        verificarCancelamento,
      });
      if (autenticacao.estado !== 'autorizado') return { estado: autenticacao.estado };
      const sessao = autenticacao.sessao;
      if (sessao.usuario.perfil !== 'administrador') return { estado: 'sem_permissao' as const };
      return {
        estado: 'autorizado' as const,
        identidade: { usuario_id: sessao.usuario.id, session_id: sessao.session_id },
      };
    });
    const inicial = await noPrazo(autorizar);
    if (inicial.estado !== 'autorizado')
      return { ok: false, erro: { codigo: inicial.estado }, request_id: crypto.randomUUID() };
    let acessoConfirmado: string | undefined;
    if (comando.operacao === 'cancelar') {
      const contextoConvite = await noPrazo(async () =>
        contexto.cliente.schema('api').rpc('contexto_cancelamento_convite_familiar', {
          p_convite_id: comando.convite_id,
          p_request_id: crypto.randomUUID(),
        }),
      );
      if (contextoConvite.error) throw new Error();
      const acesso = uuidSchema.safeParse(contextoConvite.data);
      if (!acesso.success || acesso.data !== comando.acesso_id.toLowerCase())
        return {
          ok: false,
          erro: { codigo: 'sem_permissao' as const },
          request_id: crypto.randomUUID(),
        };
      acessoConfirmado = acesso.data;
    }
    const cofre = await noPrazo(() =>
      carregarCofreNativo(
        dependencias.pool,
        dependencias.referencias,
        dependencias.keyIdAtestado,
        controle.signal,
      ),
    );
    const operacao =
      comando.operacao === 'listar'
        ? comando
        : {
            operacao: 'cancelar' as const,
            convite_id: comando.convite_id.toLowerCase(),
            acesso_id: uuidSchema.parse(acessoConfirmado),
            motivo: comando.motivo,
            motivo_cifrado: await noPrazo(() =>
              cofre.cifra.cifrar(comando.motivo, {
                tabela: 'cadastro.acesso_paciente',
                registro_id: uuidSchema.parse(acessoConfirmado),
                campo: 'motivo_revogacao',
                formato: 1,
              }),
            ),
          };
    return await noPrazo(() =>
      operarPreautorizacaoFamiliarNativa(pedido, operacao, {
        autorizar: async () => inicial,
        revalidar: autorizar,
        metadados: (requestId) =>
          metadadosAtestadoNativo(dependencias.keyIdAtestado, requestId, Date.now()),
        idempotencia: criarIdempotenciaNativa(cofre.cifra),
        atestador: cofre.atestador,
        listar: async (_request, entrada) => {
          verificarCancelamento();
          const resultado = await contexto.cliente
            .schema('api')
            .rpc('listar_preautorizacoes_familiares_privado', entrada);
          if (resultado.error) throw new Error();
          return resultado.data;
        },
        cancelar: async (_request, transporte) => {
          verificarCancelamento();
          mutacaoIniciada = true;
          const resultado = await contexto.cliente
            .schema('api')
            .rpc('cancelar_preautorizacao_familiar_privado', transporte);
          if (resultado.error) throw new Error();
          return resultado.data;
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
