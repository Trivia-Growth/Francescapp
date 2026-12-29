import { z } from 'zod';
import { calcularIdade } from '../../../packages/cadastro/src/idade.ts';
import {
  criarContextoAuthNativo,
  carregarConfiguracaoAuthNativo,
} from '../../../netlify/functions/_shared/auth-nativo/cliente.ts';
import { verificarTokenAcesso } from '../../../netlify/functions/_shared/auth-nativo/autenticacao-pedido.ts';
import { carregarCofreNativo } from '../../../netlify/functions/_shared/cofre-nativo.ts';
import { comporAnamneseNativa } from '../../../netlify/functions/_shared/compor-anamnese-nativa.ts';
import { anamneseAtiva } from '../../../netlify/functions/_shared/disponibilidade-anamnese.ts';
import { lerJsonLimitado } from '../../../netlify/functions/_shared/ler-json-ate-8-kib.ts';
import type { Anamnese, SecaoAnamnese } from '../../../packages/contracts/src/anamnese.ts';
import { dataNascimentoSchema } from '../../../packages/contracts/src/cadastro.ts';
import { chaveIdempotenciaSchema, uuidSchema } from '../../../packages/contracts/src/comum.ts';
import { codigosErro, type CodigoErro } from '../../../packages/contracts/src/erros.ts';
import {
  caminhoPreAnamneseCm,
  caminhoPreAnamnesePublica,
  destinatarioDoRelato,
  destinatarioPreAnamneseSchema,
  emissaoPreAnamneseSchema,
  listaPreAnamneseSchema,
  pedidoPreAnamneseCmSchema,
  pedidoPreAnamnesePublicaSchema,
  relatoParaRevisaoSchema,
  relatoPreAnamneseSchema,
  revogacaoPreAnamneseSchema,
  destinoIncorporacaoPreAnamnese,
  secaoDoRelato,
  type CampoPreAnamnese,
  type RelatoParaRevisao,
} from '../../../packages/contracts/src/pre-anamnese.ts';
import { campoCifradoSchema } from '../../../packages/contracts/src/rpc.ts';
import type { FonteDeConfiguracao } from '../_shared/configuracao.ts';
import { casarCaminho } from '../_shared/edge/caminho-edge.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { cabecalhosErroEdge, respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';

const marcadorPublico = '1f6509eb-b68f-49a1-aadf-14b72e2358f7';
const limitePublico = 24_000;
const encoder = new TextEncoder();
const identificacaoBancoSchema = z
  .object({ id: uuidSchema, paciente_id: uuidSchema, destinatario: destinatarioPreAnamneseSchema })
  .strict();
const relatoBancoSchema = relatoParaRevisaoSchema.omit({ relato: true, versao: true }).extend({
  relato_cifrado: campoCifradoSchema,
  destinatario: destinatarioPreAnamneseSchema,
});
const nascimentoBancoSchema = z.object({ nascimento: campoCifradoSchema.nullable() }).strict();
const erroBancoSchema = z.object({
  erro: z.object({ codigo: z.enum([...codigosErro, 'convite_indisponivel']) }).strict(),
});
const recebidoSchema = z.object({ recebido: z.literal(true) }).strict();

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function digest(token: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(token))));
}

function aadRelato(pacienteId: string, id: string) {
  return {
    tabela: 'cadastro.pre_anamnese_link',
    paciente_id: pacienteId,
    registro_id: id,
    versao: 1,
    campo: 'conteudo',
    formato: 1,
  } as const;
}

function codigoDaRecusa(resultado: unknown): CodigoErro | undefined {
  const recusa = erroBancoSchema.safeParse(resultado);
  if (!recusa.success) return undefined;
  return recusa.data.erro.codigo === 'convite_indisponivel'
    ? 'nao_encontrado'
    : recusa.data.erro.codigo;
}

export function prepararIncorporacao(
  atual: Anamnese | null,
  origem: RelatoParaRevisao,
  campo: CampoPreAnamnese,
  revisado?: string,
): SecaoAnamnese[] | null {
  const original = origem.relato.respostas[campo];
  if (original === undefined || origem.campos_revisados.includes(campo)) return null;
  const secoes = atual?.secoes ?? [];
  const secaoId = secaoDoRelato(destinatarioDoRelato(origem.relato));
  const existente = secoes.find((secao) => secao.id === secaoId);
  const { rotulo } = destinoIncorporacaoPreAnamnese(existente, campo);
  const { nome, vinculo } = origem.relato.informante;
  const informacao =
    vinculo === 'paciente'
      ? `Paciente · ${nome} (autodeclaração)`
      : `Família · ${nome} (${vinculo === 'familiar' ? 'familiar' : 'responsável'}, autodeclarado)`;
  const fonte = `${informacao} · relato v${origem.versao}`;
  const data = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(origem.recebido_em));
  const nova: SecaoAnamnese = {
    id: secaoId,
    camposEsperados: existente?.camposEsperados ?? [],
    respostas: [
      ...(existente?.respostas.filter((item) => item.campo !== rotulo) ?? []),
      {
        campo: rotulo,
        estado: 'informado',
        valor: revisado ?? original,
        fonte,
        data,
        origem_pre_anamnese: { relato_id: origem.id, versao: origem.versao },
      },
    ],
  };
  return existente
    ? secoes.map((secao) => (secao === existente ? nova : secao))
    : [...secoes, nova];
}

export function criarRotaPreAnamnese(fonte: FonteDeConfiguracao) {
  let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;
  return async (requisicao: Request): Promise<Response> => {
    const requestId = crypto.randomUUID();
    const erro = (codigo: CodigoErro) => respostaDeErroEdge(codigo, requestId);
    const sucesso = (dados: unknown) =>
      Response.json({ dados, request_id: requestId }, { headers: cabecalhosErroEdge });
    if (fonte.FFCM_PRE_ANAMNESE_ATIVADA !== 'true') return erro('nao_encontrado');
    const url = new URL(requisicao.url);
    const publica = url.pathname === caminhoPreAnamnesePublica;
    const alvo = casarCaminho([caminhoPreAnamneseCm], url.pathname);
    if ((!publica && !alvo) || requisicao.method !== 'POST') return erro('nao_encontrado');
    if (
      url.search ||
      url.hash ||
      requisicao.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json'
    ) {
      return erro('entrada_invalida');
    }
    const signal = AbortSignal.any([requisicao.signal, AbortSignal.timeout(15_000)]);
    const request = new Request(requisicao, { signal });
    try {
      const config = carregarConfiguracaoAuthNativo(fonte);
      if (url.origin !== config.origem || request.headers.get('origin') !== config.origem)
        return erro('sem_permissao');

      let corpo: unknown;
      try {
        corpo = await lerJsonLimitado(request, publica ? limitePublico : 8192);
      } catch {
        return erro('entrada_invalida');
      }

      dependencias ??= configurarDependenciasEdge(fonte);
      const deps = dependencias;
      const abrirCofre = () =>
        carregarCofreNativo(deps.pool, deps.referencias, deps.keyIdAtestado, signal);
      type Cofre = Awaited<ReturnType<typeof abrirCofre>>;
      const atestar = async (
        cofre: Cofre,
        ator: string,
        sessao: string,
        entrada: Record<string, unknown> & { acao: string },
      ) => {
        signal.throwIfAborted();
        const agora = Date.now();
        const dados = { ...entrada, request_id: requestId };
        const prova = await cofre.atestador.atestarEntrada(
          {
            key_id: deps.keyIdAtestado,
            request_id: requestId,
            usuario_id: ator,
            session_id: sessao,
            operacao: `pre_anamnese.${entrada.acao}`,
            emitido_em: new Date(agora).toISOString(),
            expira_em: new Date(agora + 30_000).toISOString(),
          },
          dados,
        );
        return {
          entrada: { ...dados, atestado: prova.atestado },
          entrada_canonica: prova.entradaCanonica,
          dados_canonicos: prova.dadosCanonicos,
        };
      };

      if (publica) {
        const pedido = pedidoPreAnamnesePublicaSchema.safeParse(corpo);
        if (!pedido.success) return erro('entrada_invalida');
        const dados = pedido.data;
        const cofre = await abrirCofre();
        const executar = async (entrada: Record<string, unknown> & { acao: string }) => {
          const transporte = await atestar(cofre, marcadorPublico, marcadorPublico, entrada);
          // Nenhum grant ao anônimo no PostgREST. O executor interno só alcança esta operação
          // com atestado e nunca recebe credenciais do visitante.
          const [linha] = await deps.pool.executarAutorizado<{ dados: unknown }>({
            papel: 'ffcmapp_vault_executor',
            consulta: 'select operacao.pre_anamnese_publica($1::jsonb) as dados',
            parametros: [JSON.stringify(transporte)],
          });
          signal.throwIfAborted();
          if (!linha) throw new Error();
          return linha.dados;
        };
        const hash = await digest(dados.token);
        const disponibilidade = await executar({ acao: 'validar', digest: hash });
        const recusa = codigoDaRecusa(disponibilidade);
        if (recusa) return erro(recusa);
        const caso = identificacaoBancoSchema.parse(disponibilidade);
        if (dados.acao === 'validar')
          return sucesso(
            caso.destinatario === 'paciente'
              ? { disponivel: true, destinatario: caso.destinatario }
              : { disponivel: true },
          );
        const destinatario = destinatarioDoRelato(dados.relato);
        if (destinatario !== caso.destinatario) return erro('entrada_invalida');
        const texto = JSON.stringify(dados.relato);
        if (encoder.encode(texto).length > limitePublico) return erro('entrada_invalida');
        const relato = await cofre.cifra.cifrar(texto, aadRelato(caso.paciente_id, caso.id));
        const envio = await executar({
          acao: 'enviar',
          digest: hash,
          id: caso.id,
          paciente_id: caso.paciente_id,
          destinatario,
          relato_cifrado: relato,
        });
        const falhaEnvio = codigoDaRecusa(envio);
        return falhaEnvio ? erro(falhaEnvio) : sucesso(recebidoSchema.parse(envio));
      }

      const pedido = pedidoPreAnamneseCmSchema.safeParse(corpo);
      const paciente = uuidSchema.safeParse(alvo?.parametros.paciente_id);
      const sessao = uuidSchema.safeParse(request.headers.get('x-sessao'));
      const chave = chaveIdempotenciaSchema.safeParse(request.headers.get('x-chave-idempotencia'));
      if (
        !pedido.success ||
        !paciente.success ||
        (pedido.data.acao === 'revisar' && !chave.success)
      )
        return erro('entrada_invalida');
      if (!sessao.success) return erro('nao_autenticado');
      const pacienteId = paciente.data.toLowerCase();
      const sessaoId = sessao.data.toLowerCase();
      const contexto = criarContextoAuthNativo(request, fonte);
      const token = await verificarTokenAcesso(contexto, {
        verificarCancelamento: () => signal.throwIfAborted(),
      });
      if (token.estado !== 'autenticado') return erro(token.estado);
      const comando = pedido.data;
      if (
        (comando.acao === 'ler' || comando.acao === 'revisar') &&
        !(await anamneseAtiva(deps.pool, fonte))
      )
        return erro('servico_indisponivel');
      const cofre = await abrirCofre();
      const executar = async (entrada: Record<string, unknown> & { acao: string }) => {
        const transporte = await atestar(cofre, token.usuarioId, sessaoId, {
          ...entrada,
          paciente_id: pacienteId,
        });
        const resposta = await contexto.cliente
          .schema('api')
          .rpc('pre_anamnese_cm', {
            p_transporte: transporte,
          })
          .abortSignal(signal);
        if (contexto.cookiesAlterados || resposta.status === 401)
          return { erro: { codigo: 'nao_autenticado' } };
        if (resposta.error) throw new Error();
        return resposta.data as unknown;
      };
      if (comando.acao === 'emitir' || comando.acao === 'emitir_paciente') {
        let nascimentoVerificado: z.infer<typeof campoCifradoSchema> | undefined;
        if (comando.acao === 'emitir_paciente') {
          const registro = await executar({ acao: 'consultar_nascimento' });
          const recusa = codigoDaRecusa(registro);
          if (recusa) return erro(recusa);
          const { nascimento } = nascimentoBancoSchema.parse(registro);
          if (!nascimento) return erro('entrada_invalida');
          const data = dataNascimentoSchema.safeParse(
            await cofre.cifra.decifrar(nascimento, {
              tabela: 'cadastro.paciente',
              registro_id: pacienteId,
              campo: 'data_nascimento',
              formato: nascimento.formato,
            }),
          );
          if (!data.success || (calcularIdade(data.data) ?? 0) < 18)
            return erro('entrada_invalida');
          nascimentoVerificado = nascimento;
        }
        const tokenNovo = hex(crypto.getRandomValues(new Uint8Array(32)));
        const resultado = await executar({
          ...comando,
          id: crypto.randomUUID(),
          digest: await digest(tokenNovo),
          ...(nascimentoVerificado ? { nascimento_verificado: nascimentoVerificado } : {}),
        });
        const recusa = codigoDaRecusa(resultado);
        if (recusa) return erro(recusa);
        const dados = emissaoPreAnamneseSchema.omit({ token: true }).parse(resultado);
        return sucesso({ ...dados, token: tokenNovo });
      }
      if (comando.acao === 'listar' || comando.acao === 'revogar') {
        const resultado = await executar(comando);
        const recusa = codigoDaRecusa(resultado);
        if (recusa) return erro(recusa);
        return sucesso(
          comando.acao === 'listar'
            ? listaPreAnamneseSchema.parse(resultado)
            : revogacaoPreAnamneseSchema.parse(resultado),
        );
      }
      const resultado = await executar({ acao: 'ler', id: comando.id });
      const recusa = codigoDaRecusa(resultado);
      if (recusa) return erro(recusa);
      const { relato_cifrado, destinatario, ...registro } = relatoBancoSchema.parse(resultado);
      if (registro.id !== comando.id.toLowerCase()) return erro('servico_indisponivel');
      const relato = relatoParaRevisaoSchema.parse({
        ...registro,
        versao: 1,
        relato: JSON.parse(
          await cofre.cifra.decifrar(relato_cifrado, aadRelato(pacienteId, registro.id)),
        ),
      });
      if (destinatarioDoRelato(relato.relato) !== destinatario) return erro('servico_indisponivel');
      if (comando.acao === 'ler') return sucesso(relato);
      // O corpo do transporte externo já foi consumido. A Anamnese só usa os cabeçalhos.
      const pedidoAnamnese = new Request(request.url, {
        method: request.method,
        headers: request.headers,
        signal,
      });
      const atual = await comporAnamneseNativa(
        pedidoAnamnese,
        { operacao: 'ler', paciente_id: pacienteId },
        deps,
      );
      if (!atual.ok) return erro(atual.erro.codigo);
      if ((atual.dados?.versao ?? 0) !== comando.versao_esperada) return erro('conflito_versao');
      const secoes = prepararIncorporacao(atual.dados, relato, comando.campo, comando.texto);
      if (!secoes) return erro('conflito_versao');

      let bloqueio: CodigoErro | undefined;
      const revisao = await comporAnamneseNativa(
        pedidoAnamnese,
        {
          operacao: 'incorporar_pre_anamnese',
          paciente_id: pacienteId,
          versao_esperada: comando.versao_esperada,
          secoes,
        },
        deps,
        async (_cliente, transporte) => {
          const retorno = await executar({
            acao: 'revisar',
            id: comando.id,
            campo: comando.campo,
            anamnese: transporte.p_transporte,
          });
          if (!(retorno && typeof retorno === 'object' && 'ok' in retorno))
            bloqueio = codigoDaRecusa(retorno);
          return retorno;
        },
      );
      if (!revisao.ok) return erro(bloqueio ?? revisao.erro.codigo);
      return sucesso({ revisado: true, anamnese: revisao.dados });
    } catch {
      return erro('servico_indisponivel');
    }
  };
}
