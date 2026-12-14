import { z } from 'zod';
import { verificarTokenAcesso } from '../../../netlify/functions/_shared/auth-nativo/autenticacao-pedido.ts';
import {
  carregarConfiguracaoAuthNativo,
  criarContextoAuthNativo,
} from '../../../netlify/functions/_shared/auth-nativo/cliente.ts';
import { carregarCofreNativo } from '../../../netlify/functions/_shared/cofre-nativo.ts';
import { lerJsonAte8KiB } from '../../../netlify/functions/_shared/ler-json-ate-8-kib.ts';
import type { AadAlteracaoCadastroFamilia } from '../../../packages/contracts/src/cadastro-familia.ts';
import {
  caminhoAlteracoesContatosFamilia,
  caminhoContatosFamilia,
  comandoContatoFamiliaSchema,
  contatosFamiliaSchema,
  desfazerContatoFamiliaSchema,
  historicoContatosFamiliaSchema,
} from '../../../packages/contracts/src/contato-familia.ts';
import { campoCifradoSchema, uuidSchema } from '../../../packages/contracts/src/comum.ts';
import { type CodigoErro, codigosErro } from '../../../packages/contracts/src/erros.ts';
import type { CampoCifrado } from '../../../packages/contracts/src/rpc.ts';
import type { FonteDeConfiguracao } from '../_shared/configuracao.ts';
import { casarCaminho } from '../_shared/edge/caminho-edge.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { cabecalhosErroEdge, respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';

/** Jornada #59, 2C-2. A família mantém os próprios contatos; a equipe que gere o caso vê o
 * histórico e desfaz. O banco decide alçada, versão, dono e idempotência; aqui só se cifra e
 * decifra, sem texto em log, URL ou resposta de erro. */
type AadContato = {
  tabela: 'cadastro.contato_paciente';
  registro_id: string;
  campo: 'valor';
  formato: 1;
};
type Aad = AadContato | AadAlteracaoCadastroFamilia;
export type CifraContatoFamilia = {
  cifrar: (valor: string, aad: Aad) => Promise<CampoCifrado>;
  decifrar: (envelope: CampoCifrado, aad: Aad) => Promise<string>;
};

export type PedidoContatoFamilia =
  | { acao: 'consultar' }
  | z.output<typeof comandoContatoFamiliaSchema>
  | { acao: 'historico' }
  | ({ acao: 'desfazer' } & z.output<typeof desfazerContatoFamiliaSchema>);
type Envelope = CampoCifrado | null;
export type EntradaBancoContatoFamilia =
  | { acao: 'consultar' }
  | { acao: 'historico'; alteracao_id?: string }
  | {
      acao: 'incluir';
      id: string;
      comando_id: string;
      contato_id: string;
      contato_tipo: 'email' | 'telefone';
      valor: CampoCifrado;
      valor_novo: CampoCifrado;
    }
  | {
      acao: 'corrigir';
      id: string;
      comando_id: string;
      contato_id: string;
      versao_esperada: number;
      valor: CampoCifrado;
      valor_novo: CampoCifrado;
      valor_anterior: CampoCifrado;
    }
  | {
      acao: 'desfazer';
      id: string;
      comando_id: string;
      alteracao_id: string;
      valor_novo: Envelope;
      valor_anterior: CampoCifrado;
    };

const envelope = campoCifradoSchema.nullable();
const contatoBanco = contatosFamiliaSchema.shape.contatos.element.extend({
  valor: campoCifradoSchema,
});
const alteracaoBanco = z
  .object({
    id: uuidSchema,
    contato_id: uuidSchema,
    valor_novo: envelope,
    repeticao: z.boolean(),
  })
  .strict();
const estadoBanco = z
  .object({
    paciente_id: uuidSchema,
    contatos: z.array(contatoBanco).max(4),
    alteracao: alteracaoBanco.optional(),
  })
  .strict();
const itemBanco = historicoContatosFamiliaSchema.shape.itens.element.extend({
  valor_anterior: envelope,
  valor_novo: envelope,
});
const historicoBanco = z
  .object({ itens: z.array(itemBanco).max(20), alteracao: alteracaoBanco.optional() })
  .strict();
const recusaBanco = z.object({ erro: z.object({ codigo: z.enum(codigosErro) }).strict() }).strict();

export class FalhaContatoFamilia extends Error {
  constructor(readonly codigo: CodigoErro) {
    super(codigo);
  }
}

export async function executarContatoFamilia(
  pedido: PedidoContatoFamilia,
  pacienteId: string,
  cifra: CifraContatoFamilia,
  executarBanco: (entrada: EntradaBancoContatoFamilia) => Promise<unknown>,
) {
  const executar = async (entrada: EntradaBancoContatoFamilia) => {
    const retorno = await executarBanco(entrada);
    const recusa = recusaBanco.safeParse(retorno);
    if (recusa.success) throw new FalhaContatoFamilia(recusa.data.erro.codigo);
    return retorno;
  };
  const aadContato = (id: string): AadContato => ({
    tabela: 'cadastro.contato_paciente',
    registro_id: id,
    campo: 'valor',
    formato: 1,
  });
  const aadHistorico = (
    id: string,
    campo: 'valor_anterior' | 'valor_novo',
  ): AadAlteracaoCadastroFamilia => ({
    tabela: 'cadastro.alteracao_contato_familia',
    paciente_id: pacienteId,
    registro_id: id,
    campo,
    formato: 1,
  });
  const abrir = async (valor: Envelope, aad: Aad) =>
    valor === null ? null : await cifra.decifrar(valor, aad);
  const fechar = async (valor: string | null, aad: Aad) =>
    valor === null ? null : await cifra.cifrar(valor, aad);
  const lerEstado = (retorno: unknown) => {
    const estado = estadoBanco.parse(retorno);
    if (estado.paciente_id !== pacienteId) throw new FalhaContatoFamilia('servico_indisponivel');
    return estado;
  };
  const abrirEstado = async (estado: z.output<typeof estadoBanco>) =>
    contatosFamiliaSchema.parse({
      paciente_id: estado.paciente_id,
      contatos: await Promise.all(
        estado.contatos.map(async (contato) => ({
          ...contato,
          valor: await cifra.decifrar(contato.valor, aadContato(contato.id)),
        })),
      ),
    });
  const lerHistorico = async (retorno: unknown) => {
    const { itens } = historicoBanco.parse(retorno);
    return historicoContatosFamiliaSchema.parse({
      itens: await Promise.all(
        itens.map(async (item) => ({
          ...item,
          valor_anterior: await abrir(item.valor_anterior, aadHistorico(item.id, 'valor_anterior')),
          valor_novo: await abrir(item.valor_novo, aadHistorico(item.id, 'valor_novo')),
        })),
      ),
    });
  };
  // Mesmo comando com outro texto: a gravação confirmada era de outro pedido.
  const conferirReplay = async (estado: z.output<typeof estadoBanco>, valor: string) => {
    const alteracao = estado.alteracao;
    if (!alteracao) throw new FalhaContatoFamilia('servico_indisponivel');
    if ((await abrir(alteracao.valor_novo, aadHistorico(alteracao.id, 'valor_novo'))) !== valor)
      throw new FalhaContatoFamilia('conflito_idempotencia');
  };

  if (pedido.acao === 'consultar')
    return abrirEstado(lerEstado(await executar({ acao: 'consultar' })));
  if (pedido.acao === 'historico') return lerHistorico(await executar({ acao: 'historico' }));

  if (pedido.acao === 'incluir') {
    const id = crypto.randomUUID();
    const contatoId = crypto.randomUUID();
    const estado = lerEstado(
      await executar({
        acao: 'incluir',
        id,
        comando_id: pedido.comando_id,
        contato_id: contatoId,
        contato_tipo: pedido.contato.tipo,
        valor: await cifra.cifrar(pedido.contato.valor, aadContato(contatoId)),
        valor_novo: await cifra.cifrar(pedido.contato.valor, aadHistorico(id, 'valor_novo')),
      }),
    );
    await conferirReplay(estado, pedido.contato.valor);
    return abrirEstado(estado);
  }

  if (pedido.acao === 'corrigir') {
    // O anterior é o valor vigente do próprio contato; a RPC confere dono e versão.
    const vigente = lerEstado(await executar({ acao: 'consultar' }));
    const contato = vigente.contatos.find((item) => item.id === pedido.contato_id);
    if (!contato) throw new FalhaContatoFamilia('nao_encontrado');
    if (contato.tipo !== pedido.contato.tipo) throw new FalhaContatoFamilia('entrada_invalida');
    const anterior = await cifra.decifrar(contato.valor, aadContato(contato.id));
    const id = crypto.randomUUID();
    const estado = lerEstado(
      await executar({
        acao: 'corrigir',
        id,
        comando_id: pedido.comando_id,
        contato_id: contato.id,
        versao_esperada: pedido.versao_esperada,
        valor: await cifra.cifrar(pedido.contato.valor, aadContato(contato.id)),
        valor_novo: await cifra.cifrar(pedido.contato.valor, aadHistorico(id, 'valor_novo')),
        valor_anterior: await cifra.cifrar(anterior, aadHistorico(id, 'valor_anterior')),
      }),
    );
    await conferirReplay(estado, pedido.contato.valor);
    return abrirEstado(estado);
  }

  // Desfazer: a correção volta ao anterior; a inclusão retira o contato. O banco restaura o
  // envelope anterior que guardou (sem recifrar) e confere que o contato não mudou de novo; aqui
  // só se cifram os campos do histórico. O valor da família fica como "anterior" da reversão.
  const { itens } = historicoBanco.parse(
    await executar({ acao: 'historico', alteracao_id: pedido.alteracao_id }),
  );
  const origem = itens.find((item) => item.id === pedido.alteracao_id);
  if (!origem || origem.tipo === 'reversao' || origem.valor_novo === null)
    throw new FalhaContatoFamilia('conflito_versao');
  const valorFamilia = await abrir(origem.valor_novo, aadHistorico(origem.id, 'valor_novo'));
  const restaurado =
    origem.tipo === 'inclusao'
      ? null
      : await abrir(origem.valor_anterior, aadHistorico(origem.id, 'valor_anterior'));
  if (valorFamilia === null || (origem.tipo === 'correcao' && restaurado === null))
    throw new FalhaContatoFamilia('conflito_versao');
  const id = crypto.randomUUID();
  return lerHistorico(
    await executar({
      acao: 'desfazer',
      id,
      comando_id: pedido.comando_id,
      alteracao_id: origem.id,
      valor_novo: await fechar(restaurado, aadHistorico(id, 'valor_novo')),
      valor_anterior: await cifra.cifrar(valorFamilia, aadHistorico(id, 'valor_anterior')),
    }),
  );
}

export function criarRotaContatoFamilia(fonte: FonteDeConfiguracao) {
  let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;
  return async (requisicao: Request): Promise<Response> => {
    const requestId = crypto.randomUUID();
    const erro = (codigo: CodigoErro) => respostaDeErroEdge(codigo, requestId);
    // Entrada desligada: 404 antes de autenticar, ler corpo, abrir cofre ou consultar o banco.
    if (fonte.FFCM_CONTATOS_FAMILIA_ATIVADO !== 'true') return erro('nao_encontrado');
    const url = new URL(requisicao.url);
    const rota = casarCaminho(
      [caminhoContatosFamilia, caminhoAlteracoesContatosFamilia],
      url.pathname,
    );
    const equipe = rota?.padrao === caminhoAlteracoesContatosFamilia;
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

      let pedido: PedidoContatoFamilia = { acao: equipe ? 'historico' : 'consultar' };
      if (gravar) {
        if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json')
          return erro('entrada_invalida');
        try {
          const corpo = await lerJsonAte8KiB(request);
          pedido = equipe
            ? { acao: 'desfazer', ...desfazerContatoFamiliaSchema.parse(corpo) }
            : comandoContatoFamiliaSchema.parse(corpo);
        } catch {
          return erro('entrada_invalida');
        }
        if (pedido.acao === 'corrigir') pedido.contato_id = pedido.contato_id.toLowerCase();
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

      const dados = await executarContatoFamilia(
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
              operacao: `contato_familia.${entrada.acao}`,
              emitido_em: new Date(agora).toISOString(),
              expira_em: new Date(agora + 30_000).toISOString(),
            },
            dadosAtestados,
          );
          const resposta = await contexto.cliente
            .schema('api')
            .rpc('contato_familia', {
              p_transporte: {
                entrada: { ...dadosAtestados, atestado: prova.atestado },
                entrada_canonica: prova.entradaCanonica,
                dados_canonicos: prova.dadosCanonicos,
              },
            })
            .abortSignal(signal);
          signal.throwIfAborted();
          if (contexto.cookiesAlterados || resposta.status === 401)
            throw new FalhaContatoFamilia('nao_autenticado');
          if (resposta.error) throw new FalhaContatoFamilia('servico_indisponivel');
          return resposta.data as unknown;
        },
      );
      signal.throwIfAborted();
      return Response.json({ dados, request_id: requestId }, { headers: cabecalhosErroEdge });
    } catch (falha) {
      return erro(falha instanceof FalhaContatoFamilia ? falha.codigo : 'servico_indisponivel');
    }
  };
}
