import type { ConexaoCofrePostgres } from '../../../supabase/functions/_shared/cofre-vault-postgres.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import type { ReferenciasCifraCofre } from '../../../supabase/functions/_shared/cofre-vault.ts';
import { operarDocumentoCasoNativo, type ComandoDocumento } from './documento-caso-nativo.ts';
import { criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import { umaAutenticacaoPorLeitura } from './auth-nativo/pedido.ts';
import { carregarCofreNativo } from './cofre-nativo.ts';
import { metadadosAtestadoNativo } from './compor-pacientes-nativo.ts';
import { executarDocumentoCasoNativo } from './executor-documento-caso-nativo.ts';
import { criarIdempotenciaNativa } from './idempotencia-nativa.ts';
import { carregarConfiguracaoServidor } from './configuracao-servidor.ts';
import { lerSegredoIntegracao } from './segredo-integracao.ts';
import { criarPortaDrive } from './google-drive.ts';
import { entregarDocumentoCaso } from './documento-caso-entrega.ts';
import { autenticarSessaoPedido } from './auth-nativo/autenticacao-pedido.ts';

type Resultado =
  | Awaited<ReturnType<typeof operarDocumentoCasoNativo>>
  | Awaited<ReturnType<typeof entregarDocumentoCaso>>;

/** Referência do segredo no Supabase Vault. Cadastrar a referência (migration
 * `20261120100000`) não é cadastrar o valor: o JSON da conta de serviço é colocado no Vault
 * pelo solicitante, nunca pelo repositório. */
export const REFERENCIA_DRIVE = 'ffcmapp.integracao.google_drive';

/** Composição server-only da fatia de documentos (FR-029 a FR-031); sem rota pública própria. */
export async function comporDocumentoCasoNativo(
  request: Request,
  comando: ComandoDocumento,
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
  const temporizador = setTimeout(cancelar, 25_000);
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
    // Origem conferida fora de `autorizar`, como em `concessoes-equipe.ts`: pedido de outra
    // origem é entrada inválida, não falta de autenticação.
    if (comando.operacao === 'gravar' && request.headers.get('origin') !== contexto.origem)
      return {
        ok: false,
        erro: { codigo: 'entrada_invalida' as const },
        request_id: crypto.randomUUID(),
      };
    const autorizar = umaAutenticacaoPorLeitura(request, async () => {
      const alvo = request.headers.get('x-sessao');
      if (!alvo) return { estado: 'nao_autenticado' as const };
      // A família só LÊ documentos do caso: a relação e a entrega do arquivo (`/arquivo`), por
      // GET, sem seletor de exportação, como no Plano (#184). Enviar continua da equipe: o POST
      // da família segue parando aqui (401). Quem autoriza é a RPC: trilha familiar só em
      // `api.ler_documentos`, com vínculo vigente com este paciente, sessão `familia` vigente e
      // só documentos cuja versão vigente é `equipe_e_familia`. A entrega lê duas vezes pela
      // mesma RPC (auditadas por documento) e devolve os bytes nesta resposta, sem link.
      const autenticacao = await autenticarSessaoPedido(request, contexto, {
        alvo,
        aceitarFamiliar:
          request.method === 'GET' &&
          (comando.operacao === 'entregar' ||
            (comando.operacao === 'ler' &&
              comando.registro_id_exportacao === undefined &&
              comando.versao_exportacao === undefined)),
        verificarCancelamento,
      });
      if (autenticacao.estado !== 'autorizado') return { estado: autenticacao.estado };
      const sessao = autenticacao.sessao;
      return {
        estado: 'autorizado' as const,
        identidade: { usuario_id: sessao.usuario.id, session_id: sessao.session_id },
        perfil: sessao.usuario.perfil,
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
    // Família (dedicada ou gerenciada): a relação que ela recebe não leva identificador do
    // Drive, autor nem estado de compartilhamento (`projetarParaFamilia`), então a lista dela
    // não carrega a credencial nem consulta o Google. O arquivo continua saindo por `/arquivo`.
    const familia = inicial.perfil === 'familia';
    // A pasta raiz e a credencial só são buscadas quando há arquivo a enviar: uma consulta de
    // relação de anexos não precisa alcançar o cofre nem o Google.
    let drive: Parameters<typeof operarDocumentoCasoNativo>[2]['drive'];
    if (!(familia && comando.operacao === 'ler')) {
      try {
        const configuracao = await noPrazo(() => carregarConfiguracaoServidor(dependencias.pool));
        const raiz = configuracao.get('ffcm.documentos.drive_pasta_raiz')?.valor;
        if (typeof raiz !== 'string' || raiz.trim().length === 0) throw new Error();
        const segredo = await noPrazo(() =>
          lerSegredoIntegracao(dependencias.pool, REFERENCIA_DRIVE),
        );
        drive = { porta: criarPortaDrive(segredo, controle.signal), pastaRaiz: raiz.trim() };
      } catch {
        // Relação cifrada continua consultável sem Google; conferência mostra pendência.
        // Envio exige porta configurada e falha fechado em operarDocumentoCasoNativo.
      }
    }
    const portas: Parameters<typeof operarDocumentoCasoNativo>[2] = {
      autorizar: async () => inicial,
      revalidar: autorizar,
      metadados: (requestId) =>
        metadadosAtestadoNativo(dependencias.keyIdAtestado, requestId, Date.now()),
      cifra: cofre.cifra,
      idempotencia: criarIdempotenciaNativa(cofre.cifra),
      atestador: cofre.atestador,
      ...(drive ? { drive } : {}),
      reservarPasta: async (_request, entrada) => {
        verificarCancelamento();
        const resultado = await contexto.cliente
          .schema('api')
          .rpc('documento_pasta_reservar_privada', entrada);
        verificarCancelamento();
        if (resultado.error || contexto.cookiesAlterados)
          throw new Error('Reserva de pasta indisponível.');
        return resultado.data;
      },
      marcarEfeitoExterno: () => {
        mutacaoIniciada = true;
      },
      preautorizar: async (_request, transporte) => {
        verificarCancelamento();
        const resultado = await contexto.cliente
          .schema('api')
          .rpc('documento_preautorizar_privada', transporte);
        verificarCancelamento();
        if (resultado.error || contexto.cookiesAlterados)
          throw new Error('Pré-autorização indisponível.');
        return resultado.data;
      },
      executar: (_request, transporte) => {
        verificarCancelamento();
        mutacaoIniciada = comando.operacao === 'gravar';
        return executarDocumentoCasoNativo(contexto.cliente, transporte);
      },
    };
    const resultado = await noPrazo<Resultado>(() =>
      comando.operacao === 'entregar'
        ? entregarDocumentoCaso(pedido, comando, portas)
        : operarDocumentoCasoNativo(pedido, comando, portas),
    );
    return familia ? projetarParaFamilia(resultado) : resultado;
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

/** O `drive_file_id` é uma capacidade (abre o arquivo direto no Drive, fora desta
 * autorização) e não vai para a família, nem o autor interno nem o estado de compartilhamento,
 * que é pendência da equipe. A tela da família não usa nenhum dos três; o download é por
 * `/arquivo`, com o identificador interno do documento. Projeção no servidor, não na tela. */
export function projetarParaFamilia(resultado: Resultado): Resultado {
  if (!resultado.ok || !('documentos' in resultado.dados)) return resultado;
  return {
    ...resultado,
    dados: {
      documentos: resultado.dados.documentos.map(
        ({ drive_file_id: _d, criado_por_usuario_id: _c, compartilhamento: _s, ...visivel }) =>
          visivel,
      ),
    },
  };
}
