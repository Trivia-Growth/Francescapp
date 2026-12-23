import { z } from 'zod';
import { autenticarSessaoPedido } from '../../../netlify/functions/_shared/auth-nativo/autenticacao-pedido.ts';
import {
  carregarConfiguracaoAuthNativo,
  criarContextoAuthNativo,
} from '../../../netlify/functions/_shared/auth-nativo/cliente.ts';
import { carregarCofreNativo } from '../../../netlify/functions/_shared/cofre-nativo.ts';
import { lerJsonAte8KiB } from '../../../netlify/functions/_shared/ler-json-ate-8-kib.ts';

import {
  caminhoCirculo,
  tamanhoPaginaCirculo,
  consultaCirculoSchema,
  caminhoCirculoEquipe,
  relacaoSchema,
  circuloSchema,
  circuloEquipeSchema,
  type Relacao,
  type aadCirculoSchema,
} from '../../../packages/contracts/src/circulo-familiar.ts';
import { campoCifradoSchema, uuidSchema } from '../../../packages/contracts/src/comum.ts';
import { type CodigoErro, codigosErro } from '../../../packages/contracts/src/erros.ts';
import type { CampoCifrado } from '../../../packages/contracts/src/rpc.ts';
import type { FonteDeConfiguracao } from '../_shared/configuracao.ts';
import { casarCaminho } from '../_shared/edge/caminho-edge.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { cabecalhosErroEdge, respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';

type Aad = z.output<typeof aadCirculoSchema>;
type Cifra = {
  cifrar: (valor: string, aad: Aad) => Promise<CampoCifrado>;
  decifrar: (valor: CampoCifrado, aad: Aad) => Promise<string>;
};
type Entrada =
  | { acao: 'consultar' | 'equipe'; cursor?: string }
  | { acao: 'registrar'; id: string; conteudo: CampoCifrado };
const retornoSchema = z
  .object({
    ator: uuidSchema,
    perfil: z.enum(['familia', 'administrador', 'profissional']),
    paciente_id: uuidSchema,
    vinculo_id: uuidSchema.nullable(),
    tem_mais: z.boolean(),
    itens: z
      .array(
        z
          .object({
            id: uuidSchema,
            autor_id: uuidSchema,
            paciente_id: uuidSchema,
            conteudo: campoCifradoSchema,
          })
          .strict(),
      )
      .max(tamanhoPaginaCirculo),
  })
  .strict();
const recusa = z.object({ erro: z.object({ codigo: z.enum(codigosErro) }).strict() }).strict();
export class FalhaCirculo extends Error {
  constructor(readonly codigo: CodigoErro) {
    super(codigo);
  }
}
export async function executarCirculo(
  pacienteId: string,
  usuario: { id: string; perfil: string },
  equipe: boolean,
  relacao: Relacao | undefined,
  cifra: Cifra,
  executar: (entrada: Entrada) => Promise<unknown>,
  cursor?: string,
) {
  const ator = usuario.id.toLowerCase();
  if (
    equipe
      ? relacao || !['administrador', 'profissional'].includes(usuario.perfil)
      : usuario.perfil !== 'familia'
  )
    throw new FalhaCirculo('sem_permissao');
  const aad = (registro_id: string, autor_id: string): Aad => ({
    tabela: 'cadastro.circulo_familiar',
    paciente_id: pacienteId,
    registro_id,
    autor_id,
    campo: 'conteudo',
    formato: 1,
  });
  let entrada: Entrada = { acao: equipe ? 'equipe' : 'consultar', ...(cursor ? { cursor } : {}) };
  if (relacao) {
    const id = crypto.randomUUID();
    entrada = {
      acao: 'registrar',
      id,
      conteudo: await cifra.cifrar(JSON.stringify(relacaoSchema.parse(relacao)), aad(id, ator)),
    };
  }
  const resposta = await executar(entrada);
  const erro = recusa.safeParse(resposta);
  if (erro.success) throw new FalhaCirculo(erro.data.erro.codigo);
  const dados = retornoSchema.parse(resposta);
  if (
    dados.ator !== ator ||
    dados.perfil !== usuario.perfil ||
    dados.paciente_id !== pacienteId ||
    (usuario.perfil !== 'administrador' && !dados.vinculo_id) ||
    dados.itens.some((i) => i.paciente_id !== pacienteId || (!equipe && i.autor_id !== ator))
  )
    throw new FalhaCirculo('sem_permissao');
  const ultimo = dados.itens.at(-1);
  if (
    dados.tem_mais &&
    (!ultimo || dados.itens.length !== tamanhoPaginaCirculo || ultimo.id === cursor)
  )
    throw new FalhaCirculo('servico_indisponivel');
  const itens = await Promise.all(
    dados.itens.map(async (i) => {
      const valor = relacaoSchema.parse(
        JSON.parse(await cifra.decifrar(i.conteudo, aad(i.id, i.autor_id))),
      );
      return { ...valor, id: i.id, ...(equipe ? { autor_id: i.autor_id } : {}) };
    }),
  );
  const pagina = { itens, proximo_cursor: dados.tem_mais ? ultimo?.id : null };
  return equipe ? circuloEquipeSchema.parse(pagina) : circuloSchema.parse(pagina);
}
export function criarRotaCirculo(fonte: FonteDeConfiguracao) {
  let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;
  return async (requisicao: Request): Promise<Response> => {
    const requestId = crypto.randomUUID();
    const erro = (codigo: CodigoErro) => respostaDeErroEdge(codigo, requestId);
    // Entrada desligada: 404 antes de autenticar, ler corpo, abrir cofre ou consultar o banco.
    if (fonte.FFCM_CIRCULO_FAMILIAR_ATIVADO !== 'true') return erro('nao_encontrado');
    const url = new URL(requisicao.url);
    const rota = casarCaminho([caminhoCirculo, caminhoCirculoEquipe], url.pathname);
    const equipe = rota?.padrao === caminhoCirculoEquipe;
    const gravar = requisicao.method === 'POST';
    if ((equipe && gravar) || !rota || (!gravar && requisicao.method !== 'GET'))
      return erro('nao_encontrado');
    const parametros = consultaCirculoSchema.safeParse(Object.fromEntries(url.searchParams));
    if (
      !parametros.success ||
      url.hash ||
      (gravar && url.search) ||
      url.searchParams.getAll('cursor').length > 1
    )
      return erro('entrada_invalida');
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

      let relacao: Relacao | undefined;
      if (gravar) {
        if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json')
          return erro('entrada_invalida');
        try {
          relacao = relacaoSchema.parse(await lerJsonAte8KiB(request));
        } catch {
          return erro('entrada_invalida');
        }
      }
      const contexto = criarContextoAuthNativo(request, fonte);
      const auth = await autenticarSessaoPedido(request, contexto, {
        alvo: sessaoId,
        aceitarFamiliar: !equipe,
        verificarCancelamento: () => signal.throwIfAborted(),
      });
      if (auth.estado !== 'autorizado') return erro(auth.estado);
      const { usuario } = auth.sessao;
      if (equipe ? usuario.perfil === 'familia' : usuario.perfil !== 'familia')
        return erro('sem_permissao');
      const ator = usuario.id.toLowerCase();
      dependencias ??= configurarDependenciasEdge(fonte);
      const deps = dependencias;
      const cofre = await carregarCofreNativo(
        deps.pool,
        deps.referencias,
        deps.keyIdAtestado,
        signal,
      );

      const dados = await executarCirculo(
        pacienteId,
        usuario,
        equipe,
        relacao,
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
              operacao: `circulo_familiar.${entrada.acao}`,
              emitido_em: new Date(agora).toISOString(),
              expira_em: new Date(agora + 30_000).toISOString(),
            },
            dadosAtestados,
          );
          const resposta = await contexto.cliente
            .schema('api')
            .rpc('circulo_familiar', {
              p_transporte: {
                entrada: { ...dadosAtestados, atestado: prova.atestado },
                entrada_canonica: prova.entradaCanonica,
                dados_canonicos: prova.dadosCanonicos,
              },
            })
            .abortSignal(signal);
          signal.throwIfAborted();
          if (contexto.cookiesAlterados || resposta.status === 401)
            throw new FalhaCirculo('nao_autenticado');
          if (resposta.error) throw new FalhaCirculo('servico_indisponivel');
          return resposta.data as unknown;
        },
        parametros.data.cursor,
      );
      signal.throwIfAborted();
      return Response.json({ dados, request_id: requestId }, { headers: cabecalhosErroEdge });
    } catch (falha) {
      return erro(falha instanceof FalhaCirculo ? falha.codigo : 'servico_indisponivel');
    }
  };
}
