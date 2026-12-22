import { z } from 'zod';
import { verificarTokenAcesso } from '../../../netlify/functions/_shared/auth-nativo/autenticacao-pedido.ts';
import {
  carregarConfiguracaoAuthNativo,
  criarContextoAuthNativo,
} from '../../../netlify/functions/_shared/auth-nativo/cliente.ts';
import { carregarCofreNativo } from '../../../netlify/functions/_shared/cofre-nativo.ts';
import { lerJsonAte8KiB } from '../../../netlify/functions/_shared/ler-json-ate-8-kib.ts';
import {
  type AadAlteracaoCadastroFamilia,
  alterarCadastroFamiliaSchema,
  cadastroFamiliaSchema,
  caminhoAlteracoesCadastroFamilia,
  caminhoCadastroFamilia,
  desfazerAlteracaoFamiliaSchema,
  historicoCadastroFamiliaSchema,
} from '../../../packages/contracts/src/cadastro-familia.ts';
import { campoCifradoSchema, uuidSchema } from '../../../packages/contracts/src/comum.ts';
import { type CodigoErro, codigosErro } from '../../../packages/contracts/src/erros.ts';
import type { CampoCifrado } from '../../../packages/contracts/src/rpc.ts';
import type { FonteDeConfiguracao } from '../_shared/configuracao.ts';
import { casarCaminho } from '../_shared/edge/caminho-edge.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { cabecalhosErroEdge, respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';

/** Jornada #59, 2C-1. A família corrige o nome de preferência; a equipe que gere o caso vê o
 * histórico e pode desfazer. O banco decide alçada, versão e idempotência; aqui só se cifra e
 * decifra, sem texto em log, URL ou resposta de erro. */
type AadPacienteNomePreferencia = {
  tabela: 'cadastro.paciente';
  registro_id: string;
  campo: 'nome_preferencia';
  formato: 1;
};
type Aad = AadPacienteNomePreferencia | AadAlteracaoCadastroFamilia;
export type CifraCadastroFamilia = {
  cifrar: (valor: string, aad: Aad) => Promise<CampoCifrado>;
  decifrar: (envelope: CampoCifrado, aad: Aad) => Promise<string>;
};

export type PedidoCadastroFamilia =
  | { acao: 'consultar' }
  | ({ acao: 'alterar' } & z.output<typeof alterarCadastroFamiliaSchema>)
  | { acao: 'historico' }
  | ({ acao: 'desfazer' } & z.output<typeof desfazerAlteracaoFamiliaSchema>);
type Envelope = CampoCifrado | null;
export type EntradaBancoCadastroFamilia =
  | { acao: 'consultar' | 'historico' }
  | {
      acao: 'alterar';
      id: string;
      comando_id: string;
      campo: 'nome_preferencia';
      versao_esperada: number;
      valor: CampoCifrado;
      valor_novo: CampoCifrado;
      valor_anterior: Envelope;
    }
  | {
      acao: 'desfazer';
      id: string;
      comando_id: string;
      alteracao_id: string;
      valor: Envelope;
      valor_novo: Envelope;
      valor_anterior: CampoCifrado;
    };

const envelope = campoCifradoSchema.nullable();
const estadoBanco = cadastroFamiliaSchema.extend({ nome_preferencia: envelope });
const alteracaoBanco = z
  .object({ id: uuidSchema, valor_novo: envelope, repeticao: z.boolean() })
  .strict();
const itemBanco = historicoCadastroFamiliaSchema.shape.itens.element.extend({
  valor_anterior: envelope,
  valor_novo: envelope,
});
const historicoBanco = z
  .object({ itens: z.array(itemBanco).max(20), alteracao: alteracaoBanco.optional() })
  .strict();
const recusaBanco = z.object({ erro: z.object({ codigo: z.enum(codigosErro) }).strict() }).strict();

export class FalhaCadastroFamilia extends Error {
  constructor(readonly codigo: CodigoErro) {
    super(codigo);
  }
}

export async function executarCadastroFamilia(
  pedido: PedidoCadastroFamilia,
  pacienteId: string,
  cifra: CifraCadastroFamilia,
  executarBanco: (entrada: EntradaBancoCadastroFamilia) => Promise<unknown>,
) {
  const executar = async (entrada: EntradaBancoCadastroFamilia) => {
    const retorno = await executarBanco(entrada);
    const recusa = recusaBanco.safeParse(retorno);
    if (recusa.success) throw new FalhaCadastroFamilia(recusa.data.erro.codigo);
    return retorno;
  };
  const aadPaciente: AadPacienteNomePreferencia = {
    tabela: 'cadastro.paciente',
    registro_id: pacienteId,
    campo: 'nome_preferencia',
    formato: 1,
  };
  const aadHistorico = (
    id: string,
    campo: 'valor_anterior' | 'valor_novo',
  ): AadAlteracaoCadastroFamilia => ({
    tabela: 'cadastro.alteracao_cadastro_familia',
    paciente_id: pacienteId,
    registro_id: id,
    campo,
    formato: 1,
  });
  const abrir = async (valor: Envelope, aad: Aad) =>
    valor === null ? null : await cifra.decifrar(valor, aad);
  const fechar = async (valor: string | null, aad: Aad) =>
    valor === null ? null : await cifra.cifrar(valor, aad);
  const separarEstado = (retorno: unknown) => {
    const { alteracao: _recibo, ...resto } = z
      .object({ alteracao: alteracaoBanco.optional() })
      .passthrough()
      .parse(retorno);
    return estadoBanco.parse(resto);
  };
  const lerEstado = async (retorno: unknown) => {
    const { nome_preferencia, ...estado } = separarEstado(retorno);
    if (estado.paciente_id !== pacienteId) throw new FalhaCadastroFamilia('servico_indisponivel');
    return cadastroFamiliaSchema.parse({
      ...estado,
      nome_preferencia: await abrir(nome_preferencia, aadPaciente),
    });
  };
  const lerHistorico = async (retorno: unknown) => {
    const { itens } = historicoBanco.parse(retorno);
    return historicoCadastroFamiliaSchema.parse({
      itens: await Promise.all(
        itens.map(async (item) => ({
          ...item,
          valor_anterior: await abrir(item.valor_anterior, aadHistorico(item.id, 'valor_anterior')),
          valor_novo: await abrir(item.valor_novo, aadHistorico(item.id, 'valor_novo')),
        })),
      ),
    });
  };

  if (pedido.acao === 'consultar') return lerEstado(await executar({ acao: 'consultar' }));
  if (pedido.acao === 'historico') return lerHistorico(await executar({ acao: 'historico' }));

  if (pedido.acao === 'alterar') {
    // O anterior é o valor vigente que a família viu. Em versão superada, a RPC resolve o replay
    // do mesmo comando ou recusa por conflito; o envelope anterior aqui é só do valor vigente.
    const vigente = separarEstado(await executar({ acao: 'consultar' }));
    if (vigente.paciente_id !== pacienteId) throw new FalhaCadastroFamilia('servico_indisponivel');
    const anterior = await abrir(vigente.nome_preferencia, aadPaciente);
    const id = crypto.randomUUID();
    const retorno = await executar({
      acao: 'alterar',
      id,
      comando_id: pedido.comando_id,
      campo: 'nome_preferencia',
      versao_esperada: pedido.versao_esperada,
      valor: await cifra.cifrar(pedido.valor, aadPaciente),
      valor_novo: await cifra.cifrar(pedido.valor, aadHistorico(id, 'valor_novo')),
      valor_anterior: await fechar(anterior, aadHistorico(id, 'valor_anterior')),
    });
    const { alteracao } = z.object({ alteracao: alteracaoBanco }).passthrough().parse(retorno);
    if (!alteracao.repeticao && alteracao.id !== id)
      throw new FalhaCadastroFamilia('servico_indisponivel');
    // Mesma chave de comando com outro texto: a gravação confirmada era de outro pedido.
    if (
      (await abrir(alteracao.valor_novo, aadHistorico(alteracao.id, 'valor_novo'))) !== pedido.valor
    )
      throw new FalhaCadastroFamilia('conflito_idempotencia');
    return lerEstado(retorno);
  }

  // Desfazer: o valor da família volta a ser o "anterior" da reversão, e o anterior dela volta ao
  // cadastro. O banco confere que o dado não mudou de novo desde a alteração.
  const { itens } = historicoBanco.parse(await executar({ acao: 'historico' }));
  const origem = itens.find((item) => item.id === pedido.alteracao_id);
  if (!origem || origem.tipo !== 'familia' || origem.valor_novo === null)
    throw new FalhaCadastroFamilia('conflito_versao');
  const valorFamilia = await abrir(origem.valor_novo, aadHistorico(origem.id, 'valor_novo'));
  const restaurado = await abrir(origem.valor_anterior, aadHistorico(origem.id, 'valor_anterior'));
  if (valorFamilia === null) throw new FalhaCadastroFamilia('conflito_versao');
  const id = crypto.randomUUID();
  const retorno = await executar({
    acao: 'desfazer',
    id,
    comando_id: pedido.comando_id,
    alteracao_id: origem.id,
    valor: await fechar(restaurado, aadPaciente),
    valor_novo: await fechar(restaurado, aadHistorico(id, 'valor_novo')),
    valor_anterior: await cifra.cifrar(valorFamilia, aadHistorico(id, 'valor_anterior')),
  });
  return lerHistorico(retorno);
}

export function criarRotaCadastroFamilia(fonte: FonteDeConfiguracao) {
  let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;
  return async (requisicao: Request): Promise<Response> => {
    const requestId = crypto.randomUUID();
    const erro = (codigo: CodigoErro) => respostaDeErroEdge(codigo, requestId);
    // Entrada desligada: 404 antes de autenticar, ler corpo, abrir cofre ou consultar o banco.
    if (fonte.FFCM_CADASTRO_FAMILIA_ATIVADO !== 'true') return erro('nao_encontrado');
    const url = new URL(requisicao.url);
    const rota = casarCaminho(
      [caminhoCadastroFamilia, caminhoAlteracoesCadastroFamilia],
      url.pathname,
    );
    const equipe = rota?.padrao === caminhoAlteracoesCadastroFamilia;
    const gravar = requisicao.method === 'POST';
    if (!rota || (!gravar && requisicao.method !== 'GET')) return erro('nao_encontrado');
    if (url.search || url.hash) return erro('entrada_invalida');
    const caso = uuidSchema.safeParse(rota.parametros.paciente_id);
    const sessao = uuidSchema.safeParse(requisicao.headers.get('x-sessao'));
    if (!caso.success) return erro('entrada_invalida');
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

      let pedido: PedidoCadastroFamilia = { acao: equipe ? 'historico' : 'consultar' };
      if (gravar) {
        if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json')
          return erro('entrada_invalida');
        try {
          const corpo = await lerJsonAte8KiB(request);
          pedido = equipe
            ? { acao: 'desfazer', ...desfazerAlteracaoFamiliaSchema.parse(corpo) }
            : { acao: 'alterar', ...alterarCadastroFamiliaSchema.parse(corpo) };
        } catch {
          return erro('entrada_invalida');
        }
        if (pedido.acao === 'desfazer') pedido.alteracao_id = pedido.alteracao_id.toLowerCase();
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
      const cofre = await carregarCofreNativo(
        deps.pool,
        deps.referencias,
        deps.keyIdAtestado,
        signal,
      );

      const dados = await executarCadastroFamilia(
        pedido,
        pacienteId,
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
              operacao: `cadastro_familia.${entrada.acao}`,
              emitido_em: new Date(agora).toISOString(),
              expira_em: new Date(agora + 30_000).toISOString(),
            },
            dadosAtestados,
          );
          const resposta = await contexto.cliente
            .schema('api')
            .rpc('cadastro_familia', {
              p_transporte: {
                entrada: { ...dadosAtestados, atestado: prova.atestado },
                entrada_canonica: prova.entradaCanonica,
                dados_canonicos: prova.dadosCanonicos,
              },
            })
            .abortSignal(signal);
          signal.throwIfAborted();
          if (contexto.cookiesAlterados || resposta.status === 401)
            throw new FalhaCadastroFamilia('nao_autenticado');
          if (resposta.error) throw new FalhaCadastroFamilia('servico_indisponivel');
          return resposta.data as unknown;
        },
      );
      signal.throwIfAborted();
      return Response.json({ dados, request_id: requestId }, { headers: cabecalhosErroEdge });
    } catch (falha) {
      return erro(falha instanceof FalhaCadastroFamilia ? falha.codigo : 'servico_indisponivel');
    }
  };
}
