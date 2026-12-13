import { comporCampoExtraPlanoNativo } from './compor-campo-extra-plano-nativo.ts';
import { campoExtraCatalogoSchema } from '../../../packages/contracts/src/plano-cuidado.ts';
import type { ConexaoCofrePostgres } from '../../../supabase/functions/_shared/cofre-vault-postgres.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import type { ReferenciasCifraCofre } from '../../../supabase/functions/_shared/cofre-vault.ts';
import { criarIdempotenciaNativa } from './idempotencia-nativa.ts';
import { operarPlanoCuidadoNativo } from './plano-cuidado-nativo.ts';
import { criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import { umaAutenticacaoPorLeitura } from './auth-nativo/pedido.ts';
import { carregarCofreNativo } from './cofre-nativo.ts';
import { metadadosAtestadoNativo } from './compor-pacientes-nativo.ts';
import { executarPlanoCuidadoNativo } from './executor-plano-cuidado-nativo.ts';
import { autenticarSessaoPedido } from './auth-nativo/autenticacao-pedido.ts';

type Comando = Parameters<typeof operarPlanoCuidadoNativo>[1];
type Resultado = Awaited<ReturnType<typeof operarPlanoCuidadoNativo>>;
type Compartilhar = {
  operacao: 'compartilhar';
  paciente_id: string;
  objetivo_id: string;
  registro_aprovado_id: string;
  versao_esperada: number;
};

type Dependencias = {
  fonte: FonteDeConfiguracao;
  pool: ConexaoCofrePostgres;
  referencias: ReferenciasCifraCofre;
  keyIdAtestado: string;
};

export function comporPlanoCuidadoNativo(
  request: Request,
  comando: Comando | Compartilhar,
  dependencias: Dependencias,
): Promise<Resultado> {
  if (comando.operacao === 'compartilhar')
    return comporOperacaoPlanoNativa(
      request,
      dependencias,
      async (executar): Promise<Resultado> => {
        const lido = await executar({
          operacao: 'ler',
          paciente_id: comando.paciente_id,
          registro_id_exportacao: comando.registro_aprovado_id,
          versao_exportacao: comando.versao_esperada,
        });
        if (!lido.ok) return lido;
        const fonte = lido.dados && 'itens' in lido.dados ? lido.dados.itens[0] : undefined;
        if (
          !fonte ||
          fonte.objetivo_id.toLowerCase() !== comando.objetivo_id.toLowerCase() ||
          fonte.visibilidade !== 'interna' ||
          !fonte.aprovacoes?.length
        )
          return { ok: false, erro: { codigo: 'conflito_versao' }, request_id: lido.request_id };
        return executar({
          ...comando,
          operacao: 'gravar',
          objetivo: fonte.objetivo,
          visibilidade: 'publica',
          motivo: 'Primeiro compartilhamento com a família.',
        });
      },
      { mutacao: true },
    );
  return comporOperacaoPlanoNativa(request, dependencias, (executar) => executar(comando), {
    mutacao: comando.operacao === 'gravar',
    aceitarSessaoFamiliar:
      request.method === 'GET' &&
      comando.operacao === 'ler' &&
      comando.registro_id_exportacao === undefined &&
      comando.versao_exportacao === undefined,
  });
}

/** Reusa a mesma autorização, cofre e prazo para todas as páginas do plano. */
export function comporAndamentoPlanoNativo(
  request: Request,
  paciente_id: string,
  dependencias: Dependencias,
) {
  return comporOperacaoPlanoNativa(
    request,
    dependencias,
    async (executar) => {
      let cursor: string | undefined;
      let total = 0;
      let concluidos = 0;
      const objetivos = new Set<string>();
      do {
        const resultado = await executar({ operacao: 'ler', paciente_id, cursor });
        if (!resultado.ok) return resultado;
        const pagina = resultado.dados;
        if (!pagina || !('itens' in pagina)) throw new Error('Página de objetivos inválida.');
        for (const item of pagina.itens) {
          if (objetivos.has(item.objetivo_id)) throw new Error('Objetivo duplicado.');
          objetivos.add(item.objetivo_id);
          total += 1;
          if (item.objetivo.estado === 'atingido') concluidos += 1;
        }
        cursor = pagina.proximo_cursor ?? undefined;
      } while (cursor);
      return { ok: true as const, dados: { andamento: total ? { concluidos, total } : null } };
    },
    { mutacao: false },
  );
}

/** Composição server-only, sem rota pública ou concessão de privilégio à RPC. */
async function comporOperacaoPlanoNativa<T>(
  request: Request,
  dependencias: Dependencias,
  consumir: (executar: (comando: Comando) => Promise<Resultado>) => Promise<T>,
  { mutacao, aceitarSessaoFamiliar = false }: { mutacao: boolean; aceitarSessaoFamiliar?: boolean },
) {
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
      if (!alvo || (mutacao && request.headers.get('origin') !== contexto.origem))
        return { estado: 'nao_autenticado' as const };
      const autenticacao = await autenticarSessaoPedido(request, contexto, {
        alvo,
        aceitarFamiliar: aceitarSessaoFamiliar,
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
      return {
        ok: false as const,
        erro: { codigo: inicial.estado },
        request_id: crypto.randomUUID(),
      };
    const cofre = await noPrazo(() =>
      carregarCofreNativo(
        dependencias.pool,
        dependencias.referencias,
        dependencias.keyIdAtestado,
        controle.signal,
      ),
    );
    return await noPrazo(() =>
      consumir((comando) =>
        operarPlanoCuidadoNativo(pedido, comando, {
          autorizar: async () => inicial,
          revalidar: autorizar,
          metadados: (requestId) =>
            metadadosAtestadoNativo(dependencias.keyIdAtestado, requestId, Date.now()),
          consultarCatalogo: async () => {
            const resposta = await comporCampoExtraPlanoNativo(
              pedido,
              { operacao: 'listar' },
              dependencias,
            );
            if (!resposta.ok) throw new Error('Catálogo indisponível.');
            return campoExtraCatalogoSchema.array().parse(resposta.dados);
          },
          cifra: cofre.cifra,
          cursor: cofre.cursor,
          idempotencia: criarIdempotenciaNativa(cofre.cifra),
          atestador: cofre.atestador,
          executar: (_request, transporte) => {
            verificarCancelamento();
            mutacaoIniciada = comando.operacao === 'gravar';
            return executarPlanoCuidadoNativo(contexto.cliente, transporte);
          },
        }),
      ),
    );
  } catch {
    return {
      ok: false as const,
      erro: {
        codigo: mutacaoIniciada
          ? ('pendencia_externa' as const)
          : ('servico_indisponivel' as const),
      },
      request_id: crypto.randomUUID(),
    };
  } finally {
    clearTimeout(temporizador);
    request.signal.removeEventListener('abort', cancelar);
  }
}
