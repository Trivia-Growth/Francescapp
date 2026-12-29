import { z } from 'zod';
import { verificarTokenAcesso } from '../../../netlify/functions/_shared/auth-nativo/autenticacao-pedido.ts';
import {
  carregarConfiguracaoAuthNativo,
  criarContextoAuthNativo,
} from '../../../netlify/functions/_shared/auth-nativo/cliente.ts';
import { carregarCofreNativo } from '../../../netlify/functions/_shared/cofre-nativo.ts';
import { comporAnamneseNativa } from '../../../netlify/functions/_shared/compor-anamnese-nativa.ts';
import { anamneseAtiva } from '../../../netlify/functions/_shared/disponibilidade-anamnese.ts';
import { lerJsonAte8KiB } from '../../../netlify/functions/_shared/ler-json-ate-8-kib.ts';
import type { Anamnese, SecaoAnamnese } from '../../../packages/contracts/src/anamnese.ts';
import {
  type AadCadastroRelatoPortal,
  caminhoIncorporacaoRelatoPortal,
  caminhoRelatosPortalCm,
  fonteRelatoPortal,
  formatarOriginalRelatoPortal,
  lerConteudoRelatoPortal,
  metadadosOriginalRelatoPortalSchema,
  type IncorporacaoRelatoPortal,
  type RelatoParaIncorporar,
  incorporacaoRelatoPortalSchema,
  listaRelatosPortalSchema,
  type OriginalRelatoPortal,
  pedidoIncorporacaoRelatoPortalSchema,
  relatoParaIncorporarSchema,
  secaoRelatoPortal,
  versaoRascunhoCadastroPortalSchema,
} from '../../../packages/contracts/src/cadastro-relato-portal.ts';
import { campoCifradoSchema, uuidSchema } from '../../../packages/contracts/src/comum.ts';
import { type CodigoErro, codigosErro } from '../../../packages/contracts/src/erros.ts';
import type { CampoCifrado } from '../../../packages/contracts/src/rpc.ts';
import type { FonteDeConfiguracao } from '../_shared/configuracao.ts';
import { casarCaminho } from '../_shared/edge/caminho-edge.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { cabecalhosErroEdge, respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';

/** Jornada #59, 2B: o CM titular, ou a Administradora, incorpora o relato do Portal à Anamnese.
 * O banco decide alçada, idempotência e a atomicidade da marca com a versão nova; aqui só se
 * decifra o original (AAD da 2A) e se cifra a Anamnese (AAD da Anamnese). Sem texto em log. */

const limiteAnamnese = 24_000;
const formatoDia = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const formatoRotulo = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** Monta a Anamnese com o relato anexado à seção do Portal. `null` se ele já está lá. */
export function prepararIncorporacaoPortal(
  atual: Pick<Anamnese, 'secoes'> | null,
  relato: OriginalRelatoPortal,
): SecaoAnamnese[] | null {
  const secoes = atual?.secoes ?? [];
  if (
    secoes.some((secao) =>
      secao.respostas.some(
        (resposta) =>
          resposta.estado === 'informado' && resposta.origem_portal?.relato_id === relato.id,
      ),
    )
  )
    return null;
  const instante = new Date(relato.recebido_em);
  const partes = formatoRotulo.formatToParts(instante);
  const parte = (tipo: Intl.DateTimeFormatPartTypes) =>
    partes.find((item) => item.type === tipo)?.value ?? '';
  const base = `Relato enviado em ${parte('day')}/${parte('month')}/${parte('year')} às ${parte('hour')}:${parte('minute')}`;
  const existente = secoes.find((secao) => secao.id === secaoRelatoPortal);
  const ocupados = new Set(existente?.respostas.map((resposta) => resposta.campo));
  let campo = base;
  for (let n = 2; ocupados.has(campo); n++) campo = `${base} · ${n}`;
  const nova: SecaoAnamnese = {
    id: secaoRelatoPortal,
    camposEsperados: existente?.camposEsperados ?? [],
    respostas: [
      ...(existente?.respostas ?? []),
      {
        campo,
        estado: 'informado',
        valor: formatarOriginalRelatoPortal(relato),
        fonte: fonteRelatoPortal,
        data: formatoDia.format(instante),
        origem_portal: { relato_id: relato.id, versao: 1 },
      },
    ],
  };
  return existente
    ? secoes.map((secao) => (secao === existente ? nova : secao))
    : [...secoes, nova];
}

const incorporacaoBanco = z
  .object({
    anamnese_versao: z.number().int().min(1),
    incorporado_em: z.iso.datetime({ offset: true }),
  })
  .strict()
  .nullable();
const originalBanco = metadadosOriginalRelatoPortalSchema.extend({
  vinculo_id: uuidSchema,
  rascunho_versao: versaoRascunhoCadastroPortalSchema,
  conteudo: campoCifradoSchema,
  incorporacao: incorporacaoBanco,
});
const recusaBanco = z.object({ erro: z.object({ codigo: z.enum(codigosErro) }).strict() }).strict();

export class FalhaRelatoPortalCm extends Error {
  constructor(readonly codigo: CodigoErro) {
    super(codigo);
  }
}

type EntradaBanco =
  | { acao: 'listar' }
  | { acao: 'ler'; id: string }
  | { acao: 'incorporar'; id: string; anamnese: Record<string, unknown> };

/** Lê o original pelo banco (alçada do CM ou da Administradora) e o decifra no domínio da 2A. */
export async function lerRelatoParaIncorporar(
  id: string,
  pacienteId: string,
  decifrar: (envelope: CampoCifrado, aad: AadCadastroRelatoPortal) => Promise<string>,
  executar: (entrada: EntradaBanco) => Promise<unknown>,
) {
  const retorno = await executar({ acao: 'ler', id });
  const recusa = recusaBanco.safeParse(retorno);
  if (recusa.success) throw new FalhaRelatoPortalCm(recusa.data.erro.codigo);
  const { conteudo, vinculo_id, rascunho_versao, incorporacao, ...original } =
    originalBanco.parse(retorno);
  if (original.id !== id || original.paciente_id !== pacienteId)
    throw new FalhaRelatoPortalCm('servico_indisponivel');
  const aberto = lerConteudoRelatoPortal(
    await decifrar(conteudo, {
      tabela: 'cadastro.cadastro_relato_portal_original',
      paciente_id: pacienteId,
      autor_id: original.autor_id,
      registro_id: original.id,
      vinculo_id,
      versao: 1,
      rascunho_versao,
      campo: 'conteudo',
      formato: 1,
    }),
  );
  return relatoParaIncorporarSchema.parse({
    relato: { ...original, ...aberto },
    incorporacao,
  });
}

type ResultadoAnamnese =
  | { ok: true; dados: (Pick<Anamnese, 'secoes'> & { versao: number }) | null }
  | { ok: false; erro: { codigo: CodigoErro } };

/** Incorporação com portas injetáveis (lê a Anamnese, grava pela composição dela, marca no banco).
 * Ordem: já incorporado → recibo; Anamnese cheia → `anamnese_cheia` sem tocar no banco; conflito
 * de versão → relê e devolve o recibo se outra pessoa incorporou; recusa definitiva → o código. */
export async function incorporarRelatoPortal(
  lido: RelatoParaIncorporar,
  portas: {
    reler(): Promise<RelatoParaIncorporar>;
    lerAnamnese(): Promise<ResultadoAnamnese>;
    gravarAnamnese(
      versaoEsperada: number,
      secoes: SecaoAnamnese[],
      incorporarNoBanco: (anamnese: Record<string, unknown>) => Promise<unknown>,
    ): Promise<ResultadoAnamnese>;
    incorporarNoBanco(anamnese: Record<string, unknown>): Promise<unknown>;
  },
): Promise<IncorporacaoRelatoPortal | { erro: CodigoErro }> {
  const recibo = (versao: number, repeticao: boolean): IncorporacaoRelatoPortal =>
    incorporacaoRelatoPortalSchema.parse({ incorporado: true, repeticao, anamnese_versao: versao });
  if (lido.incorporacao) return recibo(lido.incorporacao.anamnese_versao, true);
  const atual = await portas.lerAnamnese();
  if (!atual.ok) return { erro: atual.erro.codigo };
  const secoes = prepararIncorporacaoPortal(atual.dados, lido.relato);
  if (!secoes) return { erro: 'conflito_versao' };
  // Anamnese no tamanho máximo: código próprio, nada vai ao banco.
  if (new TextEncoder().encode(JSON.stringify(secoes)).length > limiteAnamnese)
    return { erro: 'anamnese_cheia' };
  let bloqueio: CodigoErro | undefined;
  const revisao = await portas.gravarAnamnese(
    atual.dados?.versao ?? 0,
    secoes,
    async (anamnese) => {
      const retorno = await portas.incorporarNoBanco(anamnese);
      const recusa = recusaBanco.safeParse(retorno);
      if (recusa.success) bloqueio = recusa.data.erro.codigo;
      return retorno;
    },
  );
  if (!revisao.ok) {
    // Outra pessoa incorporou no meio: confere e devolve o recibo existente.
    if (bloqueio === 'conflito_versao') {
      const relido = await portas.reler();
      if (relido.incorporacao) return recibo(relido.incorporacao.anamnese_versao, true);
    }
    return { erro: bloqueio ?? revisao.erro.codigo };
  }
  if (!revisao.dados) return { erro: 'servico_indisponivel' };
  return recibo(revisao.dados.versao, false);
}

export function criarRotaRelatoPortalCm(fonte: FonteDeConfiguracao) {
  let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;
  return async (requisicao: Request): Promise<Response> => {
    const requestId = crypto.randomUUID();
    const erro = (codigo: CodigoErro) => respostaDeErroEdge(codigo, requestId);
    const sucesso = (dados: unknown) =>
      Response.json({ dados, request_id: requestId }, { headers: cabecalhosErroEdge });
    // Mesma entrada da 2A: desligada, 404 antes de autenticar, ler corpo, banco ou cofre.
    if (fonte.FFCM_CADASTRO_RELATO_PORTAL_ATIVADO !== 'true') return erro('nao_encontrado');
    const url = new URL(requisicao.url);
    const rota = casarCaminho(
      [caminhoRelatosPortalCm, caminhoIncorporacaoRelatoPortal],
      url.pathname,
    );
    const lista = rota?.padrao === caminhoRelatosPortalCm;
    const incorporar = requisicao.method === 'POST' && !lista;
    if (!rota || (!incorporar && requisicao.method !== 'GET')) return erro('nao_encontrado');
    if (url.search || url.hash) return erro('entrada_invalida');
    const caso = uuidSchema.safeParse(rota.parametros.paciente_id);
    const relato = uuidSchema.safeParse(rota.parametros.relato_id);
    const sessao = uuidSchema.safeParse(requisicao.headers.get('x-sessao'));
    if (!caso.success || (!lista && !relato.success)) return erro('entrada_invalida');
    if (!sessao.success) return erro('nao_autenticado');
    const pacienteId = caso.data.toLowerCase();
    const relatoId = relato.success ? relato.data.toLowerCase() : '';
    const sessaoId = sessao.data.toLowerCase();
    const signal = AbortSignal.any([requisicao.signal, AbortSignal.timeout(15_000)]);
    const request = new Request(requisicao, { signal });
    try {
      const { origem } = carregarConfiguracaoAuthNativo(fonte);
      const origemPedido = request.headers.get('origin');
      if (
        url.origin !== origem ||
        ((incorporar || origemPedido !== null) && origemPedido !== origem)
      )
        return erro('sem_permissao');
      if (incorporar) {
        if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json')
          return erro('entrada_invalida');
        try {
          pedidoIncorporacaoRelatoPortalSchema.parse(await lerJsonAte8KiB(request.clone()));
        } catch {
          return erro('entrada_invalida');
        }
      }

      const contexto = criarContextoAuthNativo(request, fonte);
      const token = await verificarTokenAcesso(contexto, {
        verificarCancelamento: () => signal.throwIfAborted(),
      });
      if (token.estado !== 'autenticado') return erro(token.estado);
      if (token.sessionId && token.sessionId !== sessaoId) return erro('nao_autenticado');
      const ator = token.usuarioId.toLowerCase();
      dependencias ??= configurarDependenciasEdge(fonte);
      const deps = dependencias;
      if (!(await anamneseAtiva(deps.pool, fonte))) return erro('servico_indisponivel');
      const cofre = await carregarCofreNativo(
        deps.pool,
        deps.referencias,
        deps.keyIdAtestado,
        signal,
      );
      const executar = async (entrada: EntradaBanco) => {
        signal.throwIfAborted();
        const dadosAtestados = { ...entrada, paciente_id: pacienteId, request_id: requestId };
        const agora = Date.now();
        const prova = await cofre.atestador.atestarEntrada(
          {
            key_id: deps.keyIdAtestado,
            request_id: requestId,
            usuario_id: ator,
            session_id: sessaoId,
            operacao: `relato_portal_cm.${entrada.acao}`,
            emitido_em: new Date(agora).toISOString(),
            expira_em: new Date(agora + 30_000).toISOString(),
          },
          dadosAtestados,
        );
        const resposta = await contexto.cliente
          .schema('api')
          .rpc('relato_portal_cm', {
            p_transporte: {
              entrada: { ...dadosAtestados, atestado: prova.atestado },
              entrada_canonica: prova.entradaCanonica,
              dados_canonicos: prova.dadosCanonicos,
            },
          })
          .abortSignal(signal);
        signal.throwIfAborted();
        if (contexto.cookiesAlterados || resposta.status === 401)
          throw new FalhaRelatoPortalCm('nao_autenticado');
        if (resposta.error) throw new FalhaRelatoPortalCm('servico_indisponivel');
        return resposta.data as unknown;
      };

      if (lista) {
        const retorno = await executar({ acao: 'listar' });
        const recusa = recusaBanco.safeParse(retorno);
        if (recusa.success) return erro(recusa.data.erro.codigo);
        return sucesso(listaRelatosPortalSchema.parse(retorno));
      }
      const lido = await lerRelatoParaIncorporar(
        relatoId,
        pacienteId,
        (envelope, aad) => cofre.cifra.decifrar(envelope, aad),
        executar,
      );
      if (!incorporar) return sucesso(lido);
      // A Anamnese usa a mesma sessão e origem do pedido, com chave de idempotência derivada do
      // relato: um retry do mesmo relato nunca grava duas versões.
      const cabecalhos = new Headers(request.headers);
      cabecalhos.set('x-chave-idempotencia', `relato-portal-${relatoId}`);
      const pedidoAnamnese = new Request(request.url, {
        method: 'POST',
        headers: cabecalhos,
        signal,
      });
      const resultado = await incorporarRelatoPortal(lido, {
        reler: () =>
          lerRelatoParaIncorporar(
            relatoId,
            pacienteId,
            (envelope, aad) => cofre.cifra.decifrar(envelope, aad),
            executar,
          ),
        lerAnamnese: () =>
          comporAnamneseNativa(pedidoAnamnese, { operacao: 'ler', paciente_id: pacienteId }, deps),
        gravarAnamnese: (versao_esperada, secoes, incorporarNoBanco) =>
          comporAnamneseNativa(
            pedidoAnamnese,
            {
              operacao: 'incorporar_relato_portal',
              paciente_id: pacienteId,
              versao_esperada,
              secoes,
            },
            deps,
            async (_cliente, transporte) => incorporarNoBanco(transporte.p_transporte),
          ),
        incorporarNoBanco: (anamnese) => executar({ acao: 'incorporar', id: relatoId, anamnese }),
      });
      return 'erro' in resultado ? erro(resultado.erro) : sucesso(resultado);
    } catch (falha) {
      return erro(falha instanceof FalhaRelatoPortalCm ? falha.codigo : 'servico_indisponivel');
    }
  };
}
