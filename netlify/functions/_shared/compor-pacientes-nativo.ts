import type { ConexaoCofrePostgres } from '../../../supabase/functions/_shared/cofre-vault-postgres.ts';
import {
  criarErroPublicoSemCampos,
  statusErroHttp,
} from '../../../packages/contracts/src/erros.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import type { ReferenciasCifraCofre } from '../../../supabase/functions/_shared/cofre-vault.ts';
import { criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import { umaAutenticacaoPorLeitura } from './auth-nativo/pedido.ts';
import { processarBarreiraNativa } from './barreira-handler-nativo.ts';
import { criarPacienteNativo } from './cadastro-handler-nativo.ts';
import { consultarCarteiraNativa } from './carteira-handler-nativo.ts';
import { consultarCarteiraFamiliar } from './carteira-familiar-handler.ts';
import { consultarPacienteFamiliar } from './paciente-familiar-handler.ts';
import { carregarCofreNativo } from './cofre-nativo.ts';
import { executarBarreiraNativa } from './executor-barreira-nativo.ts';
import { executarCarteiraNativa } from './executor-carteira-nativo.ts';
import { executarPacienteNativo } from './executor-paciente-nativo.ts';
import { criarIdempotenciaNativa } from './idempotencia-nativa.ts';
import { comporAgendaGoogle } from './compor-agenda-google.ts';
import { uuidSchema } from '../../../packages/contracts/src/comum.ts';
import { consultarListaCasos, consultarTelaLista, leituraEtapasDoRpc } from './lista-casos.ts';
import { verificarTokenAcesso } from './auth-nativo/autenticacao-pedido.ts';
import { atenderAcompanhamentoFamilia } from './acompanhamento-familia.ts';
import { atenderFichaEquipe } from './ficha-equipe-leitura.ts';
import { atenderPortalFamilia } from './portal-familia-handler.ts';
import { consultarLeiturasCarteira } from './leituras-carteira.ts';
import { autenticarSessaoPedido } from './auth-nativo/autenticacao-pedido.ts';

type OperacaoBarreira = Parameters<typeof processarBarreiraNativa>[1];

export function metadadosAtestadoNativo(keyId: string, requestId: string, agora: number) {
  return {
    key_id: keyId,
    emitido_em: new Date(agora).toISOString(),
    expira_em: new Date(agora + 30_000).toISOString(),
    request_id: requestId,
  };
}

/** Composição interna não publicada: S-02 e provas transacionais continuam pendentes.
 * Pool e referências do Vault são dependências server-only. */
export async function comporPacientesNativo(
  request: Request,
  rota:
    | 'cadastro'
    | 'carteira'
    | 'carteira-familiar'
    | 'paciente-familiar'
    | 'leituras-carteira'
    | 'lista-casos'
    | 'tela-lista'
    | 'portal-familia'
    | 'acompanhamento-familia'
    | 'ficha-equipe'
    | OperacaoBarreira,
  dependencias: {
    fonte: FonteDeConfiguracao;
    pool: ConexaoCofrePostgres;
    referencias: ReferenciasCifraCofre;
    keyIdAtestado: string;
    pedidosDisponiveis?: (() => Promise<boolean>) | undefined;
  },
): Promise<Response> {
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
    const pedidoContexto = new Request(request.url, {
      method: request.method,
      headers: request.headers,
      signal: controle.signal,
    });
    const contexto = criarContextoAuthNativo(pedidoContexto, dependencias.fonte);
    if (rota === 'portal-familia')
      return await noPrazo(() =>
        atenderPortalFamilia(pedidoContexto, contexto, dependencias.pedidosDisponiveis),
      );
    // Tela da Lista (tela-lista-uma-admissao): só o token na Edge, como a tela da ficha. A RPC
    // da tela admite a sessão uma vez, na transação da leitura, e devolve o perfil.
    if (rota === 'tela-lista') {
      const sessao = uuidSchema.safeParse(request.headers.get('x-sessao'));
      if (!sessao.success || request.headers.get('origin') !== contexto.origem) {
        const codigo = sessao.success ? 'entrada_invalida' : 'nao_autenticado';
        return Response.json(criarErroPublicoSemCampos(codigo, crypto.randomUUID()), {
          status: statusErroHttp[codigo],
          headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
        });
      }
      const token = await noPrazo(() => verificarTokenAcesso(contexto, { verificarCancelamento }));
      if (token.estado !== 'autenticado')
        return Response.json(criarErroPublicoSemCampos(token.estado, crypto.randomUUID()), {
          status: statusErroHttp[token.estado],
          headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
        });
      const cofreTela = await noPrazo(() =>
        carregarCofreNativo(
          dependencias.pool,
          dependencias.referencias,
          dependencias.keyIdAtestado,
          controle.signal,
        ),
      );
      return await noPrazo(() =>
        consultarTelaLista(new Request(request, { signal: controle.signal }), {
          identidade: { usuario_id: token.usuarioId, session_id: sessao.data.toLowerCase() },
          cofre: cofreTela,
          metadados: (requestId: string) =>
            metadadosAtestadoNativo(dependencias.keyIdAtestado, requestId, Date.now()),
          async executarTela(argumentos) {
            verificarCancelamento();
            const resultado = await contexto.cliente
              .schema('api')
              .rpc('tela_lista', argumentos)
              .abortSignal(controle.signal);
            if (resultado.status === 401 || contexto.cookiesAlterados)
              return { erro: { codigo: 'nao_autenticado' } };
            if (resultado.error) throw new Error();
            return resultado.data;
          },
        }),
      );
    }
    if (rota === 'ficha-equipe' || rota === 'acompanhamento-familia') {
      const carregarCofre = () =>
        carregarCofreNativo(
          dependencias.pool,
          dependencias.referencias,
          dependencias.keyIdAtestado,
          controle.signal,
        );
      if (rota === 'ficha-equipe')
        return await noPrazo(() =>
          atenderFichaEquipe(pedidoContexto, contexto, carregarCofre, dependencias.keyIdAtestado),
        );
      return await noPrazo(() =>
        atenderAcompanhamentoFamilia(
          new Request(request, { signal: controle.signal }),
          contexto,
          carregarCofre,
          dependencias.keyIdAtestado,
        ),
      );
    }
    if (rota === 'leituras-carteira')
      return await noPrazo(() => consultarLeiturasCarteira(pedidoContexto, contexto));
    const autorizar = umaAutenticacaoPorLeitura(request, async () => {
      const alvo = request.headers.get('x-sessao');
      if (!alvo) return { estado: 'entrada_invalida' as const };
      if (request.method !== 'GET' && request.headers.get('origin') !== contexto.origem)
        return { estado: 'entrada_invalida' as const };
      const rotaFamiliar = rota === 'carteira-familiar' || rota === 'paciente-familiar';
      const autenticacao = await autenticarSessaoPedido(request, contexto, {
        alvo,
        aceitarFamiliar: rotaFamiliar,
        verificarCancelamento,
      });
      if (autenticacao.estado !== 'autorizado') return { estado: autenticacao.estado };
      const sessao = autenticacao.sessao;
      if (rotaFamiliar && sessao.usuario.perfil !== 'familia')
        return { estado: 'nao_autenticado' as const };
      return {
        estado: 'autorizado' as const,
        identidade: { usuario_id: sessao.usuario.id, session_id: sessao.session_id },
        perfil: sessao.usuario.perfil,
      };
    });
    const inicial = await noPrazo(autorizar);
    if (inicial.estado !== 'autorizado')
      return Response.json(criarErroPublicoSemCampos(inicial.estado, crypto.randomUUID()), {
        status: statusErroHttp[inicial.estado],
        headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
      });
    const cofre = await noPrazo(() =>
      carregarCofreNativo(
        dependencias.pool,
        dependencias.referencias,
        dependencias.keyIdAtestado,
        controle.signal,
      ),
    );
    const pedidoHandler = new Request(request, { signal: controle.signal });
    const metadados = (requestId: string) =>
      metadadosAtestadoNativo(dependencias.keyIdAtestado, requestId, Date.now());
    const comum = {
      autorizar: async () => inicial,
      revalidar: autorizar,
      metadados,
      atestador: cofre.atestador,
    };
    if (rota === 'paciente-familiar')
      return await noPrazo(() =>
        consultarPacienteFamiliar(pedidoHandler, {
          autorizar,
          cifra: cofre.cifra,
          consultar: async (entrada) => {
            verificarCancelamento();
            const resultado = await contexto.cliente
              .schema('api')
              .rpc('consultar_paciente_familiar_privado', {
                p_request_id: entrada.request_id,
                p_paciente_id: entrada.paciente_id,
              });
            if (resultado.error || contexto.cookiesAlterados) throw new Error();
            return resultado.data;
          },
        }),
      );
    if (rota === 'carteira-familiar')
      return await noPrazo(() =>
        consultarCarteiraFamiliar(pedidoHandler, {
          autorizar,
          cifra: cofre.cifra,
          cursor: cofre.cursor,
          consultar: async (entrada) => {
            verificarCancelamento();
            const resultado = await contexto.cliente
              .schema('api')
              .rpc('listar_pacientes_familiar_privado', {
                p_request_id: entrada.request_id,
                p_limite: entrada.limite,
                p_cursor: entrada.cursor ?? null,
              });
            if (resultado.error || contexto.cookiesAlterados) throw new Error();
            return resultado.data;
          },
        }),
      );
    if (rota === 'cadastro')
      return await noPrazo(() =>
        criarPacienteNativo(pedidoHandler, {
          ...comum,
          cifra: cofre.cifra,
          idempotencia: criarIdempotenciaNativa(cofre.cifra),
          executar: (_request, transporte) => {
            verificarCancelamento();
            mutacaoIniciada = true;
            return executarPacienteNativo(contexto.cliente, transporte);
          },
        }),
      );
    if (rota === 'lista-casos')
      return await noPrazo(() =>
        consultarListaCasos(pedidoHandler, {
          identidade: { ...inicial.identidade, perfil: inicial.perfil },
          async revalidar() {
            const atual = await autorizar();
            return atual.estado === 'autorizado'
              ? { ...atual.identidade, perfil: atual.perfil }
              : null;
          },
          cofre,
          metadados,
          async executarPagina(entrada) {
            verificarCancelamento();
            const resultado = await executarCarteiraNativa(contexto.cliente, entrada);
            if (contexto.cookiesAlterados) throw new Error();
            return resultado;
          },
          async enriquecer(entrada) {
            verificarCancelamento();
            const resultado = await contexto.cliente
              .schema('api')
              .rpc('enriquecer_lista_casos', entrada);
            if (resultado.status === 401 || contexto.cookiesAlterados)
              return { erro: { codigo: 'nao_autenticado' } };
            if (resultado.error) throw new Error();
            return resultado.data;
          },
          async lerEtapas(pacientes, requestId) {
            verificarCancelamento();
            // A própria RPC de Etapas verifica a sua flag de catálogo.
            const resultado = await contexto.cliente
              .schema('api')
              .rpc('etapas_caso', {
                p_sessao_id: inicial.identidade.session_id,
                p_request_id: requestId,
                p_operacao: 'lote',
                p_entrada: { paciente_ids: pacientes },
              })
              .abortSignal(controle.signal);
            return leituraEtapasDoRpc(resultado, contexto.cookiesAlterados);
          },
          async lerAgenda(inicio, fim, sinal) {
            const url = new URL('/api/agenda/google/compromissos', request.url);
            url.searchParams.set('inicio', inicio);
            url.searchParams.set('fim', fim);
            const leitura = new Request(url, { headers: request.headers, signal: sinal });
            const resposta = await comporAgendaGoogle(leitura, dependencias.fonte, dependencias);
            return resposta.ok ? await resposta.json() : null;
          },
        }),
      );
    if (rota === 'carteira')
      return await noPrazo(() =>
        consultarCarteiraNativa(pedidoHandler, {
          ...comum,
          cifra: cofre.cifra,
          cursor: cofre.cursor,
          executar: (_request, entrada) => {
            verificarCancelamento();
            return executarCarteiraNativa(contexto.cliente, entrada);
          },
        }),
      );
    return await noPrazo(() =>
      processarBarreiraNativa(pedidoHandler, rota, {
        ...comum,
        validarOrigem: async () => request.headers.get('origin') === contexto.origem,
        executar: (_request, transporte) => {
          verificarCancelamento();
          mutacaoIniciada = rota !== 'consultar';
          return executarBarreiraNativa(contexto.cliente, transporte);
        },
      }),
    );
  } catch {
    // O prazo pode vencer com a gravação de publicação já enviada ao banco. O cliente
    // reenvia o mesmo comando para receber o recibo, sem tratar a falha como recusa.
    const codigo =
      rota === 'acompanhamento-familia' && request.method === 'PUT'
        ? 'resultado_incerto'
        : mutacaoIniciada
          ? 'pendencia_externa'
          : 'servico_indisponivel';
    return Response.json(criarErroPublicoSemCampos(codigo, crypto.randomUUID()), {
      status: statusErroHttp[codigo],
      headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
    });
  } finally {
    clearTimeout(temporizador);
    request.signal.removeEventListener('abort', cancelar);
  }
}
