import { z } from 'zod';
import { chaveIdempotenciaSchema, uuidSchema } from '../../../packages/contracts/src/comum.ts';
import {
  codigosErro,
  criarErroPublicoSemCampos,
  statusErroHttp,
  type CodigoErro,
} from '../../../packages/contracts/src/erros.ts';
import {
  andamentoCasoSchema,
  caminhosEtapasCaso,
  distribuicaoEtapasCasoSchema,
  etapaCasoAtualSchema,
  etapaCasoRegistradaSchema,
  historicoEtapaCasoEntradaSchema,
  historicoEtapaCasoSchema,
  loteEtapasCasoEntradaSchema,
  loteEtapasCasoSchema,
  registrarEtapaCasoSchema,
  transicaoEtapaCasoSchema,
} from '../../../packages/contracts/src/etapas-caso.ts';
import {
  campoCifradoSchema,
  resultadoAtestacaoSchema,
} from '../../../packages/contracts/src/rpc.ts';
import { casarCaminho } from '../../../supabase/functions/_shared/edge/caminho-edge.ts';
import { credencialAuthRejeitada, criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import { carregarCofreNativo } from './cofre-nativo.ts';
import { comporAndamentoPlanoNativo } from './compor-plano-cuidado-nativo.ts';
import { criarIdempotenciaNativa } from './idempotencia-nativa.ts';
import { lerJsonAte8KiB } from './ler-json-ate-8-kib.ts';

type Dependencias = Parameters<typeof comporAndamentoPlanoNativo>[2];

const { etapa, andamento, historico, lote, distribuicao } = caminhosEtapasCaso;
export const caminhosDaRotaEtapasCaso = Object.values(caminhosEtapasCaso);
const erroRpc = z.object({ erro: z.object({ codigo: z.enum(codigosErro) }).strict() }).strict();
const historicoPrivado = historicoEtapaCasoSchema.extend({
  itens: transicaoEtapaCasoSchema
    .omit({ motivo: true })
    .extend({ motivo_cifrado: campoCifradoSchema.nullable() })
    .array()
    .max(20),
});
const aadMotivo = (registro_id: string) =>
  ({ tabela: 'cadastro.etapa_caso_transicao', registro_id, campo: 'motivo', formato: 1 }) as const;
const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};
export function falhaEtapasCaso(codigo: CodigoErro, requestId = crypto.randomUUID()): Response {
  return Response.json(criarErroPublicoSemCampos(codigo, requestId), {
    status: statusErroHttp[codigo],
    headers,
  });
}

export async function atenderEtapasCaso(requisicao: Request, dependencias: Dependencias) {
  const requestId = crypto.randomUUID();
  const erro = (codigo: CodigoErro) => falhaEtapasCaso(codigo, requestId);
  const sucesso = (dados: unknown) => Response.json({ dados, request_id: requestId }, { headers });
  const signal = AbortSignal.any([requisicao.signal, AbortSignal.timeout(15_000)]);
  const url = new URL(requisicao.url);
  const caminho = casarCaminho(caminhosDaRotaEtapasCaso, url.pathname);
  if (!caminho) return erro('nao_encontrado');
  const post = requisicao.method === 'POST';
  const gravar = caminho.padrao === etapa && post;
  const consultarLote = caminho.padrao === lote;
  if ((!post && requisicao.method !== 'GET') || post !== (gravar || consultarLote))
    return erro('nao_encontrado');

  const sessao = uuidSchema.safeParse(requisicao.headers.get('x-sessao'));
  if (!sessao.success) return erro('nao_autenticado');
  const sessaoId = sessao.data.toLowerCase();
  const paciente = uuidSchema.safeParse(caminho.parametros.paciente_id);
  if (caminho.parametros.paciente_id && !paciente.success) return erro('entrada_invalida');
  const pacienteId = paciente.data?.toLowerCase();
  const valores = [...url.searchParams];
  if (
    url.hash ||
    (valores.length > 0 &&
      (caminho.padrao !== historico ||
        valores.length !== 1 ||
        valores[0]?.[0] !== 'antes_da_versao'))
  )
    return erro('entrada_invalida');
  const pagina = historicoEtapaCasoEntradaSchema.safeParse(Object.fromEntries(valores));
  if (!pagina.success) return erro('entrada_invalida');
  const chave = chaveIdempotenciaSchema.safeParse(requisicao.headers.get('x-chave-idempotencia'));
  if (gravar && !chave.success) return erro('entrada_invalida');

  let mutacaoIniciada = false;
  try {
    const request = new Request(requisicao, { signal });
    const contexto = criarContextoAuthNativo(request, dependencias.fonte);
    let corpo: unknown;
    if (post) {
      if (
        request.headers.get('origin') !== contexto.origem ||
        request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !==
          'application/json'
      )
        return erro('entrada_invalida');
      try {
        corpo = await lerJsonAte8KiB(request);
      } catch {
        return erro('entrada_invalida');
      }
    }
    const comando = registrarEtapaCasoSchema.safeParse(corpo);
    const loteIds = loteEtapasCasoEntradaSchema.safeParse(corpo);
    if ((gravar && !comando.success) || (consultarLote && !loteIds.success))
      return erro('entrada_invalida');
    const usuario = await contexto.cliente.auth.getUser();
    signal.throwIfAborted();
    if (contexto.cookiesAlterados) return erro('nao_autenticado');
    if (usuario.error)
      return erro(
        credencialAuthRejeitada(usuario.error) ? 'nao_autenticado' : 'servico_indisponivel',
      );
    if (!usuario.data.user) return erro('nao_autenticado');

    const operacao = gravar
      ? 'registrar'
      : caminho.padrao === etapa
        ? 'consultar'
        : caminho.padrao === andamento
          ? 'andamento'
          : caminho.padrao === historico
            ? 'historico'
            : consultarLote
              ? 'lote'
              : 'distribuicao';
    let entrada: Record<string, unknown> = pacienteId
      ? { paciente_id: pacienteId, ...pagina.data }
      : {};
    if (consultarLote && loteIds.success) entrada = loteIds.data;
    const obterCofre = () =>
      carregarCofreNativo(
        dependencias.pool,
        dependencias.referencias,
        dependencias.keyIdAtestado,
        signal,
      );
    if (gravar && comando.success && chave.success) {
      const cofre = await obterCofre();
      const { etapa, versao_esperada, motivo } = comando.data;
      const transicao_id = crypto.randomUUID();
      const logico = { paciente_id: pacienteId, etapa, versao_esperada, motivo: motivo ?? null };
      const digest = await criarIdempotenciaNativa(cofre.cifra).calcularDigestIdempotencia(
        cofre.atestador.canonicalizar({ operacao: 'api.etapas.registrar', ...logico }),
      );
      const dados = {
        ...entrada,
        etapa,
        versao_esperada,
        transicao_id,
        request_id: requestId,
        chave_idempotencia: chave.data,
        digest_idempotencia: digest,
        ...(motivo
          ? { motivo_cifrado: await cofre.cifra.cifrar(motivo, aadMotivo(transicao_id)) }
          : {}),
      };
      const agora = Date.now();
      const prova = resultadoAtestacaoSchema.parse(
        await cofre.atestador.atestarEntrada(
          {
            key_id: dependencias.keyIdAtestado,
            emitido_em: new Date(agora).toISOString(),
            expira_em: new Date(agora + 30_000).toISOString(),
            request_id: requestId,
            usuario_id: usuario.data.user.id,
            session_id: sessaoId,
            operacao: 'api.etapas.registrar',
          },
          dados,
        ),
      );
      entrada = {
        entrada: { ...dados, atestado: prova.atestado },
        entrada_canonica: prova.entradaCanonica,
        dados_canonicos: prova.dadosCanonicos,
      };
    }
    signal.throwIfAborted();
    mutacaoIniciada = gravar;
    const resposta = await contexto.cliente
      .schema('api')
      .rpc('etapas_caso', {
        p_sessao_id: sessaoId,
        p_request_id: requestId,
        p_operacao: operacao,
        p_entrada: entrada,
      })
      .abortSignal(signal);
    signal.throwIfAborted();
    if (contexto.cookiesAlterados) return erro('nao_autenticado');
    if (resposta.error)
      return erro(
        resposta.status === 401
          ? 'nao_autenticado'
          : gravar
            ? 'pendencia_externa'
            : 'servico_indisponivel',
      );
    const recusa = erroRpc.safeParse(resposta.data);
    if (recusa.success) return erro(recusa.data.erro.codigo);

    if (operacao === 'historico') {
      const { itens, proxima_versao } = historicoPrivado.parse(resposta.data);
      const cofre = itens.some((item) => item.motivo_cifrado !== null)
        ? await obterCofre()
        : undefined;
      const transicoes = await Promise.all(
        itens.map(async ({ motivo_cifrado, ...item }) => ({
          ...item,
          motivo:
            motivo_cifrado && cofre
              ? await cofre.cifra.decifrar(motivo_cifrado, aadMotivo(item.id))
              : null,
        })),
      );
      signal.throwIfAborted();
      return sucesso(historicoEtapaCasoSchema.parse({ itens: transicoes, proxima_versao }));
    }
    if (operacao === 'andamento' && pacienteId) {
      z.object({ permitido: z.literal(true) })
        .strict()
        .parse(resposta.data);
      const resultado = await comporAndamentoPlanoNativo(request, pacienteId, dependencias);
      signal.throwIfAborted();
      if (!resultado.ok) return erro(resultado.erro.codigo);
      return sucesso(andamentoCasoSchema.parse(resultado.dados));
    }
    const esquema = {
      registrar: etapaCasoRegistradaSchema,
      consultar: etapaCasoAtualSchema,
      distribuicao: distribuicaoEtapasCasoSchema,
      lote: loteEtapasCasoSchema,
    };
    if (operacao !== 'andamento') return sucesso(esquema[operacao].parse(resposta.data));
    return erro('servico_indisponivel');
  } catch {
    return erro(mutacaoIniciada ? 'pendencia_externa' : 'servico_indisponivel');
  }
}
