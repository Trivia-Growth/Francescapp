import { chaveIdempotenciaSchema, uuidSchema } from '../../../packages/contracts/src/comum.ts';
import {
  criarErroPublicoSemCampos,
  statusErroHttp,
  type CodigoErro,
} from '../../../packages/contracts/src/erros.ts';
import {
  caminhoNotasFiscais,
  consultaNotasFiscaisSchema,
  notaRegistradaSchema,
  notasFiscaisSchema,
  registrarNotaFiscalSchema,
} from '../../../packages/contracts/src/financeiro-notas-fiscais.ts';
import { financeiroHttp } from '../../../packages/contracts/src/financeiro-http.ts';
import { TAMANHO_MAXIMO_COMPROVANTE_BYTES } from '../../../packages/contracts/src/financeiro.ts';
import { comporFinanceiroNativo } from './compor-financeiro-nativo.ts';
import {
  nomeObjetoComprovante,
  tipoDosBytesComprovante,
  type ComandoFinanceiro,
} from './financeiro-nativo.ts';
import { registrarFalhaDeResposta } from './falha-operacional.ts';

const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};
type Dependencias = Parameters<typeof comporFinanceiroNativo>[2];

/** Corpo com teto antes da decodificação. O teto do comprovante é o do balde mais a
 * sobrecarga do base64 e do envelope JSON; as demais rotas usam o teto curto, porque nenhuma
 * delas transporta arquivo. */
async function lerCorpo(request: Request, limite: number): Promise<unknown> {
  if (!request.body) throw new Error();
  const leitor = request.body.getReader();
  const partes: Uint8Array[] = [];
  let tamanho = 0;
  const controle = new AbortController();
  const cancelar = () => controle.abort();
  request.signal.addEventListener('abort', cancelar, { once: true });
  if (request.signal.aborted) cancelar();
  const prazo = setTimeout(cancelar, 15_000);
  try {
    while (true) {
      let abortar!: () => void;
      const interrupcao = new Promise<never>((_, rejeitar) => {
        abortar = () => rejeitar(new Error());
        if (controle.signal.aborted) abortar();
        else controle.signal.addEventListener('abort', abortar, { once: true });
      });
      let parte: ReadableStreamReadResult<Uint8Array>;
      try {
        parte = await Promise.race([leitor.read(), interrupcao]);
      } finally {
        controle.signal.removeEventListener('abort', abortar);
      }
      if (parte.done) break;
      tamanho += parte.value.byteLength;
      if (tamanho > limite) throw new Error();
      partes.push(parte.value);
    }
    const bytes = new Uint8Array(tamanho);
    let posicao = 0;
    for (const parte of partes) {
      bytes.set(parte, posicao);
      posicao += parte.length;
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch (erro) {
    void leitor.cancel().catch(() => {});
    throw erro;
  } finally {
    clearTimeout(prazo);
    request.signal.removeEventListener('abort', cancelar);
  }
}

const LIMITE_CORPO_PADRAO = 32_768;
const LIMITE_CORPO_COMPROVANTE = Math.ceil(TAMANHO_MAXIMO_COMPROVANTE_BYTES / 3) * 4 + 4_096;

type Rota =
  | { tipo: 'audiencia' }
  | { tipo: 'listarConcessoes' }
  | { tipo: 'gravarConcessao' }
  | { tipo: 'converterConta'; concessao_id: string }
  | { tipo: 'catalogo' }
  | { tipo: 'valores'; profissional_usuario_id: string }
  | { tipo: 'registrarValor' }
  | { tipo: 'despesas'; paciente_id: string }
  | { tipo: 'registrarDespesa' }
  | { tipo: 'retificarDespesa'; despesa_id: string }
  | { tipo: 'comprovante'; paciente_id: string; despesa_id: string }
  | { tipo: 'apuracao' }
  | { tipo: 'listarNotasFiscais' }
  | { tipo: 'registrarNotaFiscal' }
  | { tipo: 'lerAnexoFiscal'; nota_id: string }
  | { tipo: 'receitaCaso'; paciente_id: string }
  | { tipo: 'avulsosSugeridos'; paciente_id: string }
  | { tipo: 'extrato' }
  | { tipo: 'registrarContrato' }
  | { tipo: 'retificarContrato'; contrato_id: string }
  | { tipo: 'registrarCobranca' }
  | { tipo: 'retificarCobranca'; cobranca_id: string }
  | { tipo: 'registrarRecebimento' }
  | { tipo: 'retificarRecebimento'; recebimento_id: string };

/** Reconhecimento de caminho por expressão ancorada, nunca por prefixo: um caminho que não
 * casar exatamente é `nao_encontrado`, não cai em outra rota. */
function reconhecer(pathname: string): Rota | null {
  if (pathname === '/api/financeiro/audiencia') return { tipo: 'audiencia' };
  // Mesmo caminho para ler e gravar; o método decide, e `reconhecer` não enxerga método.
  if (pathname === '/api/financeiro/concessoes') return { tipo: 'listarConcessoes' };
  if (pathname === '/api/financeiro/valores-acordados') return { tipo: 'registrarValor' };
  if (pathname === '/api/financeiro/despesas') return { tipo: 'registrarDespesa' };
  if (pathname === '/api/financeiro/apuracoes') return { tipo: 'apuracao' };
  if (pathname === '/api/financeiro/catalogo') return { tipo: 'catalogo' };
  if (pathname === '/api/financeiro/extrato') return { tipo: 'extrato' };
  if (pathname === '/api/financeiro/contratos') return { tipo: 'registrarContrato' };
  if (pathname === '/api/financeiro/cobrancas') return { tipo: 'registrarCobranca' };
  if (pathname === '/api/financeiro/recebimentos') return { tipo: 'registrarRecebimento' };
  if (pathname === caminhoNotasFiscais) return { tipo: 'listarNotasFiscais' };
  const anexo = /^\/api\/financeiro\/notas-fiscais\/([^/]+)\/anexo$/.exec(pathname);
  if (anexo?.[1]) return { tipo: 'lerAnexoFiscal', nota_id: anexo[1] };
  let m = /^\/api\/financeiro\/concessoes\/([^/]+)\/conversao$/.exec(pathname);
  if (m?.[1]) return { tipo: 'converterConta', concessao_id: m[1] };
  m = /^\/api\/financeiro\/profissionais\/([^/]+)\/valores-acordados$/.exec(pathname);
  if (m?.[1]) return { tipo: 'valores', profissional_usuario_id: m[1] };
  m = /^\/api\/financeiro\/despesas\/([^/]+)\/retificacoes$/.exec(pathname);
  if (m?.[1]) return { tipo: 'retificarDespesa', despesa_id: m[1] };
  m = /^\/api\/financeiro\/casos\/([^/]+)\/receita$/.exec(pathname);
  if (m?.[1]) return { tipo: 'receitaCaso', paciente_id: m[1] };
  m = /^\/api\/financeiro\/casos\/([^/]+)\/avulsos-sugeridos$/.exec(pathname);
  if (m?.[1]) return { tipo: 'avulsosSugeridos', paciente_id: m[1] };
  m = /^\/api\/financeiro\/contratos\/([^/]+)\/retificacoes$/.exec(pathname);
  if (m?.[1]) return { tipo: 'retificarContrato', contrato_id: m[1] };
  m = /^\/api\/financeiro\/cobrancas\/([^/]+)\/retificacoes$/.exec(pathname);
  if (m?.[1]) return { tipo: 'retificarCobranca', cobranca_id: m[1] };
  m = /^\/api\/financeiro\/recebimentos\/([^/]+)\/retificacoes$/.exec(pathname);
  if (m?.[1]) return { tipo: 'retificarRecebimento', recebimento_id: m[1] };
  m = /^\/api\/financeiro\/casos\/([^/]+)\/despesas$/.exec(pathname);
  if (m?.[1]) return { tipo: 'despesas', paciente_id: m[1] };
  m = /^\/api\/financeiro\/casos\/([^/]+)\/despesas\/([^/]+)\/comprovante$/.exec(pathname);
  if (m?.[1] && m[2]) return { tipo: 'comprovante', paciente_id: m[1], despesa_id: m[2] };
  return null;
}

/** Entrada interna do financeiro do cuidado; não registra rota nem concede privilégios.
 * Nenhuma decisão de audiência acontece aqui: a borda só valida forma e repassa. */
export function criarEntradaFinanceiraNativa(dependencias: Dependencias) {
  return {
    async atender(request: Request): Promise<Response> {
      const erro = (codigo: CodigoErro, id = crypto.randomUUID()) =>
        Response.json(criarErroPublicoSemCampos(codigo, id), {
          status: statusErroHttp[codigo],
          headers,
        });
      const url = new URL(request.url);
      let rota = reconhecer(url.pathname);
      if (!rota) return erro('nao_encontrado');
      const metodo = request.method;
      // A concessão usa um caminho só: GET lista, POST grava (conceder e revogar).
      if (rota.tipo === 'listarConcessoes' && metodo === 'POST') rota = { tipo: 'gravarConcessao' };
      if (rota.tipo === 'listarNotasFiscais' && metodo === 'POST')
        rota = { tipo: 'registrarNotaFiscal' };
      const escrita =
        rota.tipo === 'gravarConcessao' ||
        rota.tipo === 'registrarNotaFiscal' ||
        rota.tipo === 'converterConta' ||
        rota.tipo === 'registrarValor' ||
        rota.tipo === 'registrarDespesa' ||
        rota.tipo === 'retificarDespesa' ||
        rota.tipo === 'registrarContrato' ||
        rota.tipo === 'retificarContrato' ||
        rota.tipo === 'registrarCobranca' ||
        rota.tipo === 'retificarCobranca' ||
        rota.tipo === 'registrarRecebimento' ||
        rota.tipo === 'retificarRecebimento' ||
        (rota.tipo === 'comprovante' && metodo === 'POST');
      if (escrita ? metodo !== 'POST' : metodo !== 'GET') return erro('nao_encontrado');
      const comConsulta =
        rota.tipo === 'listarNotasFiscais' ||
        rota.tipo === 'apuracao' ||
        rota.tipo === 'extrato' ||
        rota.tipo === 'avulsosSugeridos' ||
        rota.tipo === 'listarConcessoes';
      if (url.hash || (url.search && !comConsulta)) return erro('entrada_invalida');
      if (!uuidSchema.safeParse(request.headers.get('x-sessao')).success)
        return erro('nao_autenticado');

      let comando: ComandoFinanceiro;
      let contrato: (typeof financeiroHttp)[keyof typeof financeiroHttp] | undefined;
      try {
        if (escrita) {
          if (
            !chaveIdempotenciaSchema.safeParse(request.headers.get('x-chave-idempotencia'))
              .success ||
            request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !==
              'application/json'
          )
            return erro('entrada_invalida');
        }
        switch (rota.tipo) {
          case 'listarNotasFiscais': {
            const consulta = consultaNotasFiscaisSchema.safeParse(
              Object.fromEntries(url.searchParams),
            );
            if (!consulta.success) return erro('entrada_invalida');
            comando = { operacao: 'listarNotasFiscais', ...consulta.data };
            break;
          }
          case 'registrarNotaFiscal': {
            const corpo = registrarNotaFiscalSchema.safeParse(
              await lerCorpo(request, LIMITE_CORPO_COMPROVANTE),
            );
            if (!corpo.success) return erro('entrada_invalida');
            const { anexo, ...nota } = corpo.data;
            const bytes = Uint8Array.from(atob(anexo.arquivo_base64), (letra) =>
              letra.charCodeAt(0),
            );
            if (
              bytes.byteLength !== anexo.tamanho_bytes ||
              tipoDosBytesComprovante(bytes) !== anexo.mime_type
            )
              return erro('entrada_invalida');
            comando = {
              operacao: 'registrarNotaFiscal',
              ...nota,
              bytes,
              mime_type: anexo.mime_type,
            };
            break;
          }
          case 'lerAnexoFiscal': {
            const nota = uuidSchema.safeParse(rota.nota_id);
            if (!nota.success) return erro('entrada_invalida');
            comando = { operacao: 'lerAnexoFiscal', nota_id: nota.data };
            break;
          }
          case 'audiencia': {
            contrato = financeiroHttp.consultarAudiencia;
            comando = { operacao: 'consultarAudiencia' };
            break;
          }
          case 'listarConcessoes': {
            contrato = financeiroHttp.listarConcessoes;
            // M1b: só `?com_nome=1` (pedido do nome cadastrado) ou nenhuma consulta.
            const consulta = financeiroHttp.listarConcessoes.entrada.safeParse(
              Object.fromEntries(url.searchParams),
            );
            if (!consulta.success || (url.search && url.search !== '?com_nome=1'))
              return erro('entrada_invalida');
            comando = {
              operacao: 'listarConcessoes',
              ...(consulta.data.com_nome ? { com_nome: true } : {}),
            };
            break;
          }
          case 'gravarConcessao': {
            const corpo = financeiroHttp.gravarConcessao.entrada.safeParse(
              await lerCorpo(request, LIMITE_CORPO_PADRAO),
            );
            if (!corpo.success) return erro('entrada_invalida');
            contrato = financeiroHttp.gravarConcessao;
            comando = { operacao: 'gravarConcessao', ...corpo.data };
            break;
          }
          case 'converterConta': {
            const concessao = uuidSchema.safeParse(rota.concessao_id);
            const corpo = financeiroHttp.converterConta.entrada.safeParse(
              await lerCorpo(request, LIMITE_CORPO_PADRAO),
            );
            if (!concessao.success || !corpo.success) return erro('entrada_invalida');
            contrato = financeiroHttp.converterConta;
            comando = { operacao: 'converterConta', concessao_id: concessao.data, ...corpo.data };
            break;
          }
          case 'catalogo': {
            contrato = financeiroHttp.consultarCatalogo;
            comando = { operacao: 'consultarCatalogo' };
            break;
          }
          case 'valores': {
            const profissional = uuidSchema.safeParse(rota.profissional_usuario_id);
            if (!profissional.success) return erro('entrada_invalida');
            contrato = financeiroHttp.consultarValoresAcordados;
            comando = {
              operacao: 'consultarValores',
              profissional_usuario_id: profissional.data,
            };
            break;
          }
          case 'despesas': {
            const paciente = uuidSchema.safeParse(rota.paciente_id);
            if (!paciente.success) return erro('entrada_invalida');
            contrato = financeiroHttp.consultarDespesas;
            comando = { operacao: 'consultarDespesas', paciente_id: paciente.data };
            break;
          }
          case 'apuracao': {
            const consulta = financeiroHttp.consultarApuracao.entrada.safeParse(
              Object.fromEntries(url.searchParams),
            );
            if (!consulta.success) return erro('entrada_invalida');
            contrato = financeiroHttp.consultarApuracao;
            comando = { operacao: 'consultarApuracao', ...consulta.data };
            break;
          }
          case 'receitaCaso': {
            const paciente = uuidSchema.safeParse(rota.paciente_id);
            if (!paciente.success) return erro('entrada_invalida');
            contrato = financeiroHttp.consultarReceitaCaso;
            comando = { operacao: 'consultarReceitaCaso', paciente_id: paciente.data };
            break;
          }
          case 'avulsosSugeridos': {
            const paciente = uuidSchema.safeParse(rota.paciente_id);
            const consulta = financeiroHttp.sugerirAvulsos.entrada.safeParse(
              Object.fromEntries(url.searchParams),
            );
            if (!paciente.success || !consulta.success) return erro('entrada_invalida');
            contrato = financeiroHttp.sugerirAvulsos;
            comando = {
              operacao: 'sugerirAvulsos',
              paciente_id: paciente.data,
              competencia: consulta.data.competencia,
            };
            break;
          }
          case 'extrato': {
            const consulta = financeiroHttp.consultarExtratoReceita.entrada.safeParse(
              Object.fromEntries(url.searchParams),
            );
            if (!consulta.success) return erro('entrada_invalida');
            contrato = financeiroHttp.consultarExtratoReceita;
            comando = {
              operacao: 'consultarExtratoReceita',
              competencia: consulta.data.competencia,
            };
            break;
          }
          case 'registrarContrato': {
            const corpo = financeiroHttp.registrarContratoFamilia.entrada.safeParse(
              await lerCorpo(request, LIMITE_CORPO_PADRAO),
            );
            if (!corpo.success) return erro('entrada_invalida');
            contrato = financeiroHttp.registrarContratoFamilia;
            comando = { operacao: 'registrarContratoFamilia', ...corpo.data };
            break;
          }
          case 'retificarContrato': {
            const alvo = uuidSchema.safeParse(rota.contrato_id);
            const corpo = financeiroHttp.retificarContratoFamilia.entrada.safeParse(
              await lerCorpo(request, LIMITE_CORPO_PADRAO),
            );
            if (
              !alvo.success ||
              !corpo.success ||
              corpo.data.contrato_id.toLowerCase() !== alvo.data.toLowerCase()
            )
              return erro('entrada_invalida');
            contrato = financeiroHttp.retificarContratoFamilia;
            comando = { operacao: 'retificarContratoFamilia', ...corpo.data };
            break;
          }
          case 'registrarCobranca': {
            const corpo = financeiroHttp.registrarCobranca.entrada.safeParse(
              await lerCorpo(request, LIMITE_CORPO_PADRAO),
            );
            if (!corpo.success) return erro('entrada_invalida');
            contrato = financeiroHttp.registrarCobranca;
            comando = { operacao: 'registrarCobranca', ...corpo.data };
            break;
          }
          case 'retificarCobranca': {
            const alvo = uuidSchema.safeParse(rota.cobranca_id);
            const corpo = financeiroHttp.retificarCobranca.entrada.safeParse(
              await lerCorpo(request, LIMITE_CORPO_PADRAO),
            );
            if (
              !alvo.success ||
              !corpo.success ||
              corpo.data.cobranca_id.toLowerCase() !== alvo.data.toLowerCase()
            )
              return erro('entrada_invalida');
            contrato = financeiroHttp.retificarCobranca;
            comando = { operacao: 'retificarCobranca', ...corpo.data };
            break;
          }
          case 'registrarRecebimento': {
            const corpo = financeiroHttp.registrarRecebimento.entrada.safeParse(
              await lerCorpo(request, LIMITE_CORPO_PADRAO),
            );
            if (!corpo.success) return erro('entrada_invalida');
            contrato = financeiroHttp.registrarRecebimento;
            comando = { operacao: 'registrarRecebimento', ...corpo.data };
            break;
          }
          case 'retificarRecebimento': {
            const alvo = uuidSchema.safeParse(rota.recebimento_id);
            const corpo = financeiroHttp.retificarRecebimento.entrada.safeParse(
              await lerCorpo(request, LIMITE_CORPO_PADRAO),
            );
            if (
              !alvo.success ||
              !corpo.success ||
              corpo.data.recebimento_id.toLowerCase() !== alvo.data.toLowerCase()
            )
              return erro('entrada_invalida');
            contrato = financeiroHttp.retificarRecebimento;
            comando = { operacao: 'retificarRecebimento', ...corpo.data };
            break;
          }
          case 'registrarValor': {
            const corpo = financeiroHttp.registrarValorAcordado.entrada.safeParse(
              await lerCorpo(request, LIMITE_CORPO_PADRAO),
            );
            if (!corpo.success) return erro('entrada_invalida');
            contrato = financeiroHttp.registrarValorAcordado;
            comando = { operacao: 'registrarValor', ...corpo.data };
            break;
          }
          case 'registrarDespesa': {
            const corpo = financeiroHttp.registrarDespesa.entrada.safeParse(
              await lerCorpo(request, LIMITE_CORPO_COMPROVANTE),
            );
            if (!corpo.success) return erro('entrada_invalida');
            // O nome do objeto é do servidor, não do navegador: um nome escolhido pelo
            // cliente apontaria o lançamento para o comprovante de outra despesa.
            if (corpo.data.comprovante.objeto_nome !== nomeObjetoComprovante(corpo.data.despesa_id))
              return erro('entrada_invalida');
            const { arquivo_base64, ...lancamento } = corpo.data;
            contrato = financeiroHttp.registrarDespesa;
            if (arquivo_base64 === undefined) {
              comando = { operacao: 'registrarDespesa', ...lancamento };
              break;
            }
            // Item 35, A4: `operarFinanceiroNativo` confere os bytes contra o comprovante
            // declarado ANTES de gravar; arquivo recusado não deixa despesa órfã.
            comando = {
              operacao: 'registrarDespesa',
              ...lancamento,
              bytes: Uint8Array.from(atob(arquivo_base64), (letra) => letra.charCodeAt(0)),
            };
            break;
          }
          case 'retificarDespesa': {
            const despesa = uuidSchema.safeParse(rota.despesa_id);
            const corpo = financeiroHttp.retificarDespesa.entrada.safeParse(
              await lerCorpo(request, LIMITE_CORPO_PADRAO),
            );
            if (!despesa.success || !corpo.success) return erro('entrada_invalida');
            if (corpo.data.despesa_id.toLowerCase() !== despesa.data.toLowerCase())
              return erro('entrada_invalida');
            contrato = financeiroHttp.retificarDespesa;
            comando = { operacao: 'retificarDespesa', ...corpo.data };
            break;
          }
          case 'comprovante': {
            const paciente = uuidSchema.safeParse(rota.paciente_id);
            const despesa = uuidSchema.safeParse(rota.despesa_id);
            if (!paciente.success || !despesa.success) return erro('entrada_invalida');
            if (metodo === 'GET') {
              contrato = financeiroHttp.consultarComprovante;
              comando = {
                operacao: 'lerComprovante',
                paciente_id: paciente.data,
                despesa_id: despesa.data,
              };
              break;
            }
            const corpo = financeiroHttp.enviarComprovante.entrada.safeParse(
              await lerCorpo(request, LIMITE_CORPO_COMPROVANTE),
            );
            if (!corpo.success) return erro('entrada_invalida');
            let bytes: Uint8Array;
            try {
              bytes = Uint8Array.from(atob(corpo.data.arquivo_base64), (c) => c.charCodeAt(0));
            } catch {
              return erro('entrada_invalida');
            }
            if (bytes.byteLength !== corpo.data.tamanho_bytes) return erro('entrada_invalida');
            contrato = financeiroHttp.enviarComprovante;
            comando = {
              operacao: 'enviarComprovante',
              paciente_id: paciente.data,
              despesa_id: despesa.data,
              bytes,
              mime_type: corpo.data.mime_type,
            };
            break;
          }
        }
      } catch {
        return erro('entrada_invalida');
      }

      try {
        const pedido = new Request(request.url, {
          method: metodo,
          headers: request.headers,
          signal: request.signal,
        });
        const resultado = await comporFinanceiroNativo(pedido, comando, dependencias);
        if (!resultado.ok) return erro(resultado.erro.codigo, resultado.request_id);
        if (comando.operacao === 'lerComprovante' || comando.operacao === 'lerAnexoFiscal') {
          const bytes = financeiroHttp.consultarComprovante.saida.parse(resultado.dados);
          const tipo = tipoDosBytesComprovante(bytes);
          // Tipo decidido pelos bytes guardados. Sem tipo reconhecido não há entrega: um
          // objeto de tipo inesperado não vira download de conteúdo arbitrário.
          if (!tipo) return erro('servico_indisponivel', resultado.request_id);
          return new Response(new Uint8Array(bytes), {
            headers: {
              ...headers,
              'Content-Type': tipo,
              'Content-Disposition':
                comando.operacao === 'lerAnexoFiscal'
                  ? 'attachment; filename="anexo-fiscal"'
                  : 'attachment; filename="comprovante"',
              'Content-Length': String(bytes.byteLength),
              'Content-Security-Policy': "default-src 'none'; sandbox",
            },
          });
        }
        const saida =
          comando.operacao === 'listarNotasFiscais'
            ? notasFiscaisSchema
            : comando.operacao === 'registrarNotaFiscal'
              ? notaRegistradaSchema
              : contrato?.saida;
        const dados = saida?.parse(resultado.dados);
        return Response.json({ dados, request_id: resultado.request_id }, { headers });
      } catch (erroResposta) {
        return erro(
          escrita ? 'pendencia_externa' : 'servico_indisponivel',
          registrarFalhaDeResposta('financeiro', erroResposta),
        );
      }
    },
  };
}
