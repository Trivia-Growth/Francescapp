import { z } from 'zod';
import { uuidSchema } from '../../../packages/contracts/src/comum.ts';
import { codigosErro } from '../../../packages/contracts/src/erros.ts';
import {
  atribuicaoTarefaSchema,
  atribuirTarefaSchema,
  caminhoMinhasTarefas,
  caminhoResponsaveisTarefas,
  minhasTarefasSchema,
  responsaveisTarefasSchema,
} from '../../../packages/contracts/src/tarefa-atribuicao.ts';
import { criarContextoAuthNativo } from '../../../netlify/functions/_shared/auth-nativo/cliente.ts';
import { verificarTokenAcesso } from '../../../netlify/functions/_shared/auth-nativo/autenticacao-pedido.ts';
import {
  decifrarNomesEquipe,
  profissionalRpcSchema,
} from '../../../netlify/functions/_shared/agenda-operacao.ts';
import { carregarCofreNativo } from '../../../netlify/functions/_shared/cofre-nativo.ts';
import { lerJsonAte8KiB } from '../../../netlify/functions/_shared/ler-json-ate-8-kib.ts';
import type { FonteDeConfiguracao } from '../_shared/configuracao.ts';
import { decidirServicoAtivo } from '../_shared/edge/ambiente-isolate.ts';
import { casarCaminho } from '../_shared/edge/caminho-edge.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { cabecalhosErroEdge, respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';

/** Tarefas atribuídas por conta (decisões de 06/12/2026). Servida pela agregadora dentro dos
 * domínios já publicados `tarefas-cuidado` (atribuições do caso) e `meus-casos` (Minhas tarefas),
 * sem prefixo novo de assinatura. A RPC `api.tarefa_atribuicao` admite sessão e atestado, confere
 * a alçada (`cadastro.gere_caso`) e audita; aqui só se valida a entrada, se atesta o pedido e se
 * decifram os nomes das contas, depois de a RPC aceitar. Segue o interruptor das tarefas. */

const erroRpcSchema = z
  .object({ erro: z.object({ codigo: z.enum(codigosErro) }).strict() })
  .strict();
const contaRpcSchema = profissionalRpcSchema.extend({ elegivel: z.boolean() }).strict();
const responsaveisRpcSchema = z
  .object({
    pode_atribuir: z.boolean(),
    atribuicoes: z.array(atribuicaoTarefaSchema).max(5000),
    contas: z.array(contaRpcSchema).max(1000),
  })
  .strict();

export function ehRotaTarefaAtribuicao(url: string): boolean {
  const { pathname } = new URL(url);
  return casarCaminho([caminhoResponsaveisTarefas, caminhoMinhasTarefas], pathname) !== null;
}

export function criarRotaTarefaAtribuicao(
  fonte: FonteDeConfiguracao,
): (requisicao: Request) => Promise<Response> {
  let deps: ReturnType<typeof configurarDependenciasEdge> | undefined;
  return async (requisicao) => {
    const requestId = crypto.randomUUID();
    const erro = (codigo: (typeof codigosErro)[number]) => respostaDeErroEdge(codigo, requestId);
    const url = new URL(requisicao.url);
    if (url.search || url.hash) return erro('entrada_invalida');
    const caso = casarCaminho([caminhoResponsaveisTarefas], url.pathname);
    const minhas = casarCaminho([caminhoMinhasTarefas], url.pathname) !== null;
    if (!caso && !minhas) return erro('nao_encontrado');
    const gravar = requisicao.method === 'POST';
    if (requisicao.method !== 'GET' && !(gravar && caso)) return erro('nao_encontrado');
    const sessao = uuidSchema.safeParse(requisicao.headers.get('x-sessao'));
    if (!sessao.success) return erro('nao_autenticado');
    const paciente = caso ? uuidSchema.safeParse(caso.parametros.paciente_id) : null;
    if (paciente && !paciente.success) return erro('entrada_invalida');
    const sessaoId = sessao.data.toLowerCase();
    const pacienteId = paciente?.success ? paciente.data.toLowerCase() : null;
    const signal = AbortSignal.any([requisicao.signal, AbortSignal.timeout(15_000)]);
    let enviada = false;
    try {
      deps ??= configurarDependenciasEdge(fonte);
      if (
        !(await decidirServicoAtivo(
          deps.pool,
          'ffcm.tarefas.ativas',
          fonte,
          'FFCM_TAREFAS_ATIVADAS',
        ))
      )
        return erro('servico_indisponivel');
      const request = new Request(requisicao, { signal });
      const contexto = criarContextoAuthNativo(request, fonte);
      let comando: z.infer<typeof atribuirTarefaSchema> | undefined;
      if (gravar) {
        if (
          request.headers.get('origin') !== contexto.origem ||
          request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !==
            'application/json'
        )
          return erro('entrada_invalida');
        try {
          comando = atribuirTarefaSchema.parse(await lerJsonAte8KiB(request));
        } catch {
          return erro('entrada_invalida');
        }
      }
      const token = await verificarTokenAcesso(contexto, {
        verificarCancelamento: () => signal.throwIfAborted(),
      });
      if (token.estado !== 'autenticado') return erro(token.estado);

      const cofre = await carregarCofreNativo(
        deps.pool,
        deps.referencias,
        deps.keyIdAtestado,
        signal,
      );
      const operacao = minhas ? 'minhas' : gravar ? 'atribuir' : 'consultar';
      const dados = {
        request_id: requestId,
        ...(pacienteId ? { paciente_id: pacienteId } : {}),
        ...(comando
          ? {
              tarefa_id: comando.tarefa_id.toLowerCase(),
              id: crypto.randomUUID(),
              versao: comando.versao,
              responsavel_usuario_id: comando.responsavel_usuario_id.toLowerCase(),
            }
          : {}),
      };
      const agora = Date.now();
      const prova = await cofre.atestador.atestarEntrada(
        {
          key_id: deps.keyIdAtestado,
          emitido_em: new Date(agora).toISOString(),
          expira_em: new Date(agora + 30_000).toISOString(),
          request_id: requestId,
          usuario_id: token.usuarioId,
          session_id: sessaoId,
          operacao: `api.tarefa_atribuicao.${operacao}`,
        },
        dados,
      );
      signal.throwIfAborted();
      enviada = gravar;
      const resposta = await contexto.cliente
        .schema('api')
        .rpc('tarefa_atribuicao', {
          p_sessao_id: sessaoId,
          p_request_id: requestId,
          p_operacao: operacao,
          p_comando: {
            entrada: { ...dados, atestado: prova.atestado },
            entrada_canonica: prova.entradaCanonica,
            dados_canonicos: prova.dadosCanonicos,
          },
        })
        .abortSignal(signal);
      if (contexto.cookiesAlterados || resposta.status === 401) return erro('nao_autenticado');
      signal.throwIfAborted();
      if (resposta.error) return erro(enviada ? 'pendencia_externa' : 'servico_indisponivel');
      const recusa = erroRpcSchema.safeParse(resposta.data);
      if (recusa.success) return erro(recusa.data.erro.codigo);
      let projecao: unknown;
      if (minhas) projecao = minhasTarefasSchema.parse(resposta.data);
      else {
        const validada = responsaveisRpcSchema.parse(resposta.data);
        const nomes = await decifrarNomesEquipe(validada.contas, cofre.cifra);
        projecao = responsaveisTarefasSchema.parse({
          ...validada,
          contas: validada.contas.map(({ id, elegivel }) => ({
            id,
            elegivel,
            nome: nomes.get(id)?.slice(0, 300) || null,
          })),
        });
      }
      signal.throwIfAborted();
      return Response.json(
        { dados: projecao, request_id: requestId },
        { headers: cabecalhosErroEdge },
      );
    } catch {
      return erro(enviada ? 'pendencia_externa' : 'servico_indisponivel');
    }
  };
}
