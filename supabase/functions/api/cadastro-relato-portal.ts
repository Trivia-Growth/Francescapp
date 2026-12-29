import { z } from 'zod';
import { verificarTokenAcesso } from '../../../netlify/functions/_shared/auth-nativo/autenticacao-pedido.ts';
import {
  carregarConfiguracaoAuthNativo,
  criarContextoAuthNativo,
} from '../../../netlify/functions/_shared/auth-nativo/cliente.ts';
import { carregarCofreNativo } from '../../../netlify/functions/_shared/cofre-nativo.ts';
import { anamneseAtiva } from '../../../netlify/functions/_shared/disponibilidade-anamnese.ts';
import { lerJsonAte8KiB } from '../../../netlify/functions/_shared/ler-json-ate-8-kib.ts';
import {
  type AadCadastroRelatoPortal,
  andamentoCadastroRelatoPortalSchema,
  caminhoCadastroRelatoPortal,
  caminhoDisponibilidadeRelatoPortal,
  caminhoOriginalRelatoPortal,
  comandoCadastroRelatoPortalHttpSchema,
  definicaoAtualRelatoPortal,
  lerConteudoRelatoPortal,
  metadadosOriginalRelatoPortalSchema,
  orientacaoRelatoPortalSchema,
  originalRelatoPortalSchema,
  relatoPortalTemConteudo,
  versaoRascunhoCadastroPortalSchema,
} from '../../../packages/contracts/src/cadastro-relato-portal.ts';
import { campoCifradoSchema, uuidSchema } from '../../../packages/contracts/src/comum.ts';
import { type CodigoErro, codigosErro } from '../../../packages/contracts/src/erros.ts';
import type { CampoCifrado } from '../../../packages/contracts/src/rpc.ts';
import type { FonteDeConfiguracao } from '../_shared/configuracao.ts';
import { casarCaminho } from '../_shared/edge/caminho-edge.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { cabecalhosErroEdge, respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import { compararCsrfEmTempoConstante } from '../_shared/sessao/nucleo.ts';

type CifraCadastroRelatoPortal = {
  cifrar: (valor: string, aad: AadCadastroRelatoPortal) => Promise<CampoCifrado>;
  decifrar: (envelope: CampoCifrado, aad: AadCadastroRelatoPortal) => Promise<string>;
  calcularHmac: (comandoLogico: string) => Promise<string>;
};

type Pedido =
  | z.output<typeof comandoCadastroRelatoPortalHttpSchema>
  | { acao: 'consultar' }
  | { acao: 'ler_original'; id: string };
type EntradaBanco =
  | { acao: 'consultar' | 'consultar_confirmacao' }
  | { acao: 'ler_original'; id: string }
  | {
      acao: 'salvar';
      id: string;
      versao_esperada: number;
      comando_id: string;
      vinculo_id: string;
      conteudo: CampoCifrado;
    }
  | {
      acao: 'enviar';
      id: string;
      versao_esperada: number;
      vinculo_id: string;
      conteudo?: CampoCifrado;
    };

const [inicial, rascunho, enviado] = andamentoCadastroRelatoPortalSchema.options;
const vinculoBanco = { vinculo_id: uuidSchema };
const rascunhoBanco = rascunho.omit({ texto: true, orientacao: true }).extend({
  ...vinculoBanco,
  conteudo: campoCifradoSchema,
});
const andamentoBanco = z.discriminatedUnion('estado', [
  inicial.omit({ conferencia: true }).extend(vinculoBanco),
  rascunhoBanco,
  enviado.extend(vinculoBanco),
]);
function serializarConteudo({
  texto,
  orientacao,
}: Pick<z.output<typeof rascunho>, 'texto' | 'orientacao'>) {
  return JSON.stringify(orientacao ? { texto, orientacao } : texto);
}
const originalBanco = metadadosOriginalRelatoPortalSchema.extend({
  ...vinculoBanco,
  rascunho_versao: versaoRascunhoCadastroPortalSchema,
  conteudo: campoCifradoSchema,
});
const recusaBanco = z.object({ erro: z.object({ codigo: z.enum(codigosErro) }).strict() }).strict();

class FalhaCadastroRelatoPortal extends Error {
  constructor(readonly codigo: CodigoErro) {
    super(codigo);
  }
}

export async function executarCadastroRelatoPortal(
  pedido: Pedido,
  escopo: { pacienteId: string; ator: string; sessaoId: string },
  cifra: CifraCadastroRelatoPortal,
  executarBanco: (entrada: EntradaBanco) => Promise<unknown>,
) {
  const { pacienteId, ator, sessaoId } = escopo;
  const provaConferencia = (vinculoId: string, comandoId: string) =>
    cifra.calcularHmac(
      JSON.stringify([
        'cadastro_relato_portal.conferencia.v1',
        pacienteId,
        ator,
        sessaoId,
        vinculoId,
        comandoId,
      ]),
    );
  const executar = async (entrada: EntradaBanco) => {
    const retorno = await executarBanco(entrada);
    const recusa = recusaBanco.safeParse(retorno);
    if (recusa.success) throw new FalhaCadastroRelatoPortal(recusa.data.erro.codigo);
    return retorno;
  };
  const aad = (id: string, autor: string, vinculoId: string) => ({
    paciente_id: pacienteId,
    autor_id: autor,
    registro_id: id,
    vinculo_id: vinculoId,
    campo: 'conteudo' as const,
    formato: 1 as const,
  });
  const aadRascunho = (id: string, versao: number, vinculoId: string): AadCadastroRelatoPortal => ({
    ...aad(id, ator, vinculoId),
    tabela: 'cadastro.cadastro_relato_portal_rascunho',
    versao,
  });
  const aadOriginal = (
    id: string,
    autor: string,
    vinculoId: string,
    versaoRascunho: number,
  ): AadCadastroRelatoPortal => ({
    ...aad(id, autor, vinculoId),
    rascunho_versao: versaoRascunho,
    tabela: 'cadastro.cadastro_relato_portal_original',
    versao: 1,
  });
  const lerAndamento = (retorno: unknown) => {
    const estado = andamentoBanco.parse(retorno);
    if (estado.paciente_id !== pacienteId)
      throw new FalhaCadastroRelatoPortal('servico_indisponivel');
    return estado;
  };
  const abrirRascunho = async (estado: z.output<typeof rascunhoBanco>) => {
    const { conteudo, revisao, vinculo_id, ...dados } = estado;
    const aberto = lerConteudoRelatoPortal(
      await cifra.decifrar(conteudo, aadRascunho(revisao.id, revisao.versao, vinculo_id)),
    );
    return rascunho.parse({ ...dados, revisao, ...aberto });
  };
  if (pedido.acao === 'ler_original') {
    const { conteudo, vinculo_id, rascunho_versao, ...original } = originalBanco.parse(
      await executar(pedido),
    );
    if (original.id !== pedido.id || original.paciente_id !== pacienteId)
      throw new FalhaCadastroRelatoPortal('servico_indisponivel');
    const aberto = lerConteudoRelatoPortal(
      await cifra.decifrar(
        conteudo,
        aadOriginal(original.id, original.autor_id, vinculo_id, rascunho_versao),
      ),
    );
    return originalRelatoPortalSchema.parse({ ...original, ...aberto });
  }
  // Só a retomada explícita renova o uso. Um POST pode ser recusado após consultar a revisão.
  const acaoConsulta = pedido.acao === 'consultar' ? 'consultar' : 'consultar_confirmacao';
  const { vinculo_id, ...atual } = lerAndamento(await executar({ acao: acaoConsulta }));
  if (pedido.acao === 'salvar') {
    if (pedido.revisao === null) {
      // O vínculo vem da consulta atestada. A RPC de gravação volta a conferi-lo sob trava.
      const prova = await provaConferencia(vinculo_id, pedido.comando_id);
      if (
        !pedido.prova_conferencia ||
        !compararCsrfEmTempoConstante(pedido.prova_conferencia, prova)
      )
        throw new FalhaCadastroRelatoPortal('conflito_versao');
    }
    const id = pedido.revisao?.id ?? crypto.randomUUID();
    const versao = pedido.revisao?.versao ?? 0;
    if (versao >= 2_147_483_647) throw new FalhaCadastroRelatoPortal('conflito_versao');
    if (atual.estado === 'rascunho' && pedido.revisao && atual.revisao.id !== id)
      throw new FalhaCadastroRelatoPortal('conflito_versao');
    const anterior =
      atual.estado === 'rascunho' ? await abrirRascunho({ ...atual, vinculo_id }) : undefined;
    const definicao = anterior ? anterior.orientacao?.definicao : definicaoAtualRelatoPortal;
    let orientacao: z.output<typeof orientacaoRelatoPortalSchema> | undefined;
    if (
      (pedido.respostas && pedido.respostas.versao !== definicao?.versao) ||
      (pedido.revisao && definicao && !pedido.respostas)
    )
      throw new FalhaCadastroRelatoPortal('conflito_versao');
    if (definicao) {
      const escolhas = pedido.respostas
        ? {
            apoio: pedido.respostas.apoio,
            momentos: [...pedido.respostas.momentos].sort((a, b) => a - b),
          }
        : { apoio: null, momentos: [] };
      const validada = orientacaoRelatoPortalSchema.safeParse({ definicao, escolhas });
      if (!validada.success) throw new FalhaCadastroRelatoPortal('entrada_invalida');
      orientacao = validada.data;
    }
    const serializado = serializarConteudo({ texto: pedido.texto, orientacao });
    const conteudo = await cifra.cifrar(serializado, aadRascunho(id, versao + 1, vinculo_id));
    const confirmado = rascunhoBanco.parse(
      lerAndamento(
        await executar({
          acao: 'salvar',
          id,
          versao_esperada: versao,
          comando_id: pedido.comando_id,
          vinculo_id,
          conteudo,
        }),
      ),
    );
    if (confirmado.vinculo_id !== vinculo_id) throw new FalhaCadastroRelatoPortal('sem_permissao');
    const salvo = await abrirRascunho(confirmado);
    if (salvo.revisao.versao !== versao + 1 || (pedido.revisao && salvo.revisao.id !== id))
      throw new FalhaCadastroRelatoPortal('servico_indisponivel');
    if (serializarConteudo(salvo) !== serializado)
      throw new FalhaCadastroRelatoPortal('conflito_idempotencia');
    return salvo;
  }

  if (pedido.acao === 'consultar') {
    if (atual.estado === 'inicial') {
      const comando_id = crypto.randomUUID();
      const prova = await provaConferencia(vinculo_id, comando_id);
      return inicial.parse({ ...atual, conferencia: { comando_id, prova } });
    }
    return atual.estado === 'rascunho' ? await abrirRascunho({ ...atual, vinculo_id }) : atual;
  }

  const { id, versao } = pedido.revisao;
  if (
    atual.estado === 'inicial' ||
    (atual.estado === 'rascunho' && (atual.revisao.id !== id || atual.revisao.versao !== versao)) ||
    (atual.estado === 'enviado' && atual.recibo.id !== id)
  )
    throw new FalhaCadastroRelatoPortal('conflito_versao');
  let conteudo: CampoCifrado | undefined;
  if (atual.estado === 'rascunho') {
    const salvo = await abrirRascunho({ ...atual, vinculo_id });
    if (!relatoPortalTemConteudo(salvo)) throw new FalhaCadastroRelatoPortal('entrada_invalida');
    conteudo = await cifra.cifrar(
      serializarConteudo(salvo),
      aadOriginal(id, ator, vinculo_id, versao),
    );
  }
  // Mesmo quando a consulta vê um recibo, a RPC de envio reconfirma a alçada e a revisão.
  const { vinculo_id: vinculoConfirmado, ...confirmado } = lerAndamento(
    await executar({
      acao: 'enviar',
      id,
      versao_esperada: versao,
      vinculo_id,
      ...(conteudo ? { conteudo } : {}),
    }),
  );
  if (vinculoConfirmado !== vinculo_id) throw new FalhaCadastroRelatoPortal('sem_permissao');
  const recibo = enviado.parse(confirmado);
  if (recibo.recibo.id !== id) throw new FalhaCadastroRelatoPortal('servico_indisponivel');
  return recibo;
}

export function criarRotaCadastroRelatoPortal(fonte: FonteDeConfiguracao) {
  let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;
  return async (requisicao: Request): Promise<Response> => {
    const requestId = crypto.randomUUID();
    const erro = (codigo: CodigoErro) => respostaDeErroEdge(codigo, requestId);
    if (fonte.FFCM_CADASTRO_RELATO_PORTAL_ATIVADO !== 'true') return erro('nao_encontrado');
    const url = new URL(requisicao.url);
    // A interface só monta depois desta resposta; não diz nada além de a entrada estar ligada.
    if (url.pathname === caminhoDisponibilidadeRelatoPortal) {
      if (requisicao.method !== 'GET') return erro('nao_encontrado');
      if (url.search || url.hash) return erro('entrada_invalida');
      return Response.json(
        { dados: { disponivel: true }, request_id: requestId },
        { headers: cabecalhosErroEdge },
      );
    }
    const rota = casarCaminho(
      [caminhoCadastroRelatoPortal, caminhoOriginalRelatoPortal],
      url.pathname,
    );
    const clinico = rota?.padrao === caminhoOriginalRelatoPortal;
    const gravar = requisicao.method === 'POST' && !clinico;
    if (!rota || (!gravar && requisicao.method !== 'GET')) return erro('nao_encontrado');
    if (url.search || url.hash) return erro('entrada_invalida');
    const caso = uuidSchema.safeParse(rota.parametros.paciente_id);
    const relato = uuidSchema.safeParse(rota.parametros.relato_id);
    const sessao = uuidSchema.safeParse(requisicao.headers.get('x-sessao'));
    if (!caso.success || (clinico && !relato.success)) return erro('entrada_invalida');
    if (!sessao.success) return erro('nao_autenticado');
    const pacienteId = caso.data.toLowerCase();
    const sessaoId = sessao.data.toLowerCase();
    const signal = AbortSignal.any([requisicao.signal, AbortSignal.timeout(15_000)]);
    const request = new Request(requisicao, { signal });
    try {
      const { origem } = carregarConfiguracaoAuthNativo(fonte);
      const origemPedido = request.headers.get('origin');
      if (url.origin !== origem || ((gravar || origemPedido !== null) && origemPedido !== origem))
        return erro('sem_permissao');

      let pedido: Pedido =
        clinico && relato.success
          ? { acao: 'ler_original', id: relato.data.toLowerCase() }
          : { acao: 'consultar' };
      if (gravar) {
        if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json')
          return erro('entrada_invalida');
        try {
          pedido = comandoCadastroRelatoPortalHttpSchema.parse(await lerJsonAte8KiB(request));
        } catch {
          return erro('entrada_invalida');
        }
        if (pedido.revisao) pedido.revisao.id = pedido.revisao.id.toLowerCase();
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
      if (clinico && !(await anamneseAtiva(deps.pool, fonte))) return erro('servico_indisponivel');
      const cofre = await carregarCofreNativo(
        deps.pool,
        deps.referencias,
        deps.keyIdAtestado,
        signal,
      );

      const dados = await executarCadastroRelatoPortal(
        pedido,
        { pacienteId, ator, sessaoId },
        cofre.cifra,
        async (entrada) => {
          signal.throwIfAborted();
          const dadosAtestados = { ...entrada, paciente_id: pacienteId, request_id: requestId };
          const agora = Date.now();
          const prova = await cofre.atestador.atestarEntrada(
            {
              key_id: deps.keyIdAtestado,
              request_id: requestId,
              usuario_id: ator,
              session_id: sessaoId,
              operacao: `cadastro_relato_portal.${entrada.acao}`,
              emitido_em: new Date(agora).toISOString(),
              expira_em: new Date(agora + 30_000).toISOString(),
            },
            dadosAtestados,
          );
          const resposta = await contexto.cliente
            .schema('api')
            .rpc('cadastro_relato_portal', {
              p_transporte: {
                entrada: { ...dadosAtestados, atestado: prova.atestado },
                entrada_canonica: prova.entradaCanonica,
                dados_canonicos: prova.dadosCanonicos,
              },
            })
            .abortSignal(signal);
          signal.throwIfAborted();
          if (contexto.cookiesAlterados || resposta.status === 401)
            throw new FalhaCadastroRelatoPortal('nao_autenticado');
          if (resposta.error) throw new FalhaCadastroRelatoPortal('servico_indisponivel');
          return resposta.data as unknown;
        },
      );
      signal.throwIfAborted();
      return Response.json({ dados, request_id: requestId }, { headers: cabecalhosErroEdge });
    } catch (falha) {
      return erro(
        falha instanceof FalhaCadastroRelatoPortal ? falha.codigo : 'servico_indisponivel',
      );
    }
  };
}
