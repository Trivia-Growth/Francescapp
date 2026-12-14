import type { ConexaoCofrePostgres } from '../../../supabase/functions/_shared/cofre-vault-postgres.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import type { ReferenciasCifraCofre } from '../../../supabase/functions/_shared/cofre-vault.ts';
import { criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import { umaAutenticacaoPorLeitura } from './auth-nativo/pedido.ts';
import { carregarCofreNativo } from './cofre-nativo.ts';
import { metadadosAtestadoNativo } from './compor-pacientes-nativo.ts';
import { operarDiarioNativo } from './diario-nativo.ts';
import { executarDiarioNativo } from './executor-diario-nativo.ts';
import { criarIdempotenciaNativa } from './idempotencia-nativa.ts';
import { autenticarSessaoPedido } from './auth-nativo/autenticacao-pedido.ts';

type Comando = Parameters<typeof operarDiarioNativo>[1];
type Resultado = Awaited<ReturnType<typeof operarDiarioNativo>>;

/** Composição server-only, sem rota pública ou concessão de privilégio à RPC. */
export async function comporDiarioNativo(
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
    const pedido = new Request(request, { signal: controle.signal });
    const contexto = criarContextoAuthNativo(pedido, dependencias.fonte);
    const autorizar = umaAutenticacaoPorLeitura(request, async () => {
      const alvo = request.headers.get('x-sessao');
      if (
        !alvo ||
        (comando.operacao === 'gravar' && request.headers.get('origin') !== contexto.origem)
      )
        return { estado: 'nao_autenticado' as const };
      // A família lê o compartilhado e grava o próprio relato pelo Diário (FR-008, FR-013).
      // Sem `aceitarFamiliar`, a sessão familiar dedicada (senha, conta não gerenciada) não se
      // resolvia aqui e o pedido parava em 401 antes da RPC. Isto só reconhece a sessão; quem
      // autoriza é `api.diario_operacao_privada`: vínculo vigente com este paciente, sessão
      // `familia` não revogada nem encerrada, leitura restrita pela RLS de
      // `diario_registro_versao` a `equipe_e_familia` e ao próprio relato, e escrita só de
      // `relato_familiar` com audiência `equipe`. Para a equipe, nada muda: sem sessão
      // familiar, a resolução segue o caminho de antes.
      const autenticacao = await autenticarSessaoPedido(request, contexto, {
        alvo,
        aceitarFamiliar: true,
        verificarCancelamento,
      });
      if (autenticacao.estado !== 'autorizado') return { estado: autenticacao.estado };
      const sessao = autenticacao.sessao;
      return {
        estado: 'autorizado' as const,
        identidade: { usuario_id: sessao.usuario.id, session_id: sessao.session_id },
      };
    });
    const inicial = await noPrazo(autorizar);
    if (inicial.estado !== 'autorizado')
      return { ok: false, erro: { codigo: inicial.estado }, request_id: crypto.randomUUID() };
    const cofre = await noPrazo(() =>
      carregarCofreNativo(
        dependencias.pool,
        dependencias.referencias,
        dependencias.keyIdAtestado,
        controle.signal,
      ),
    );
    return await noPrazo(() =>
      operarDiarioNativo(pedido, comando, {
        autorizar: async () => inicial,
        revalidar: autorizar,
        metadados: (requestId) =>
          metadadosAtestadoNativo(dependencias.keyIdAtestado, requestId, Date.now()),
        cifra: cofre.cifra,
        atestador: cofre.atestador,
        idempotencia: criarIdempotenciaNativa(cofre.cifra),
        executar: (_request, transporte) => {
          verificarCancelamento();
          mutacaoIniciada = comando.operacao === 'gravar';
          return executarDiarioNativo(contexto.cliente, transporte);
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
