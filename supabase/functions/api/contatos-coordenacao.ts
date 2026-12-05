import { z } from 'zod';
import { chaveIdempotenciaSchema, uuidSchema } from '../../../packages/contracts/src/comum.ts';
import {
  areaContatoCoordenacao,
  entradaContatoSchema,
  reciboContatoSchema,
} from '../../../packages/contracts/src/contato-coordenacao.ts';
import { salvarRegistroDiarioSchema } from '../../../packages/contracts/src/diario.ts';
import { codigosErro } from '../../../packages/contracts/src/erros.ts';
import {
  criarContextoAuthNativo,
  credencialAuthRejeitada,
} from '../../../netlify/functions/_shared/auth-nativo/cliente.ts';
import { carregarCofreNativo } from '../../../netlify/functions/_shared/cofre-nativo.ts';
import { metadadosAtestadoNativo } from '../../../netlify/functions/_shared/compor-pacientes-nativo.ts';
import { prepararGravacaoDiarioNativa } from '../../../netlify/functions/_shared/diario-nativo.ts';
import { criarIdempotenciaNativa } from '../../../netlify/functions/_shared/idempotencia-nativa.ts';
import { lerJsonAte8KiB } from '../../../netlify/functions/_shared/ler-json-ate-8-kib.ts';
import { prepararGravacaoTarefaNativa } from '../../../netlify/functions/_shared/tarefa-cuidado-nativo.ts';
import type { AtenderDominio } from '../_shared/edge/agregadora.ts';
import type { FonteDeConfiguracao } from '../_shared/configuracao.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { cabecalhosErroEdge, respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';

const erroRpc = z.object({ erro: z.object({ codigo: z.enum(codigosErro) }) });
const dataCivil = new Intl.DateTimeFormat('sv-SE', {
  dateStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

export function criarRotaContatoCoordenacao(fonte: FonteDeConfiguracao): AtenderDominio {
  const deps = configurarDependenciasEdge(fonte);
  return async (requisicao, { parametros }) => {
    const requestId = crypto.randomUUID();
    const erro = (codigo: z.infer<typeof erroRpc>['erro']['codigo']) =>
      respostaDeErroEdge(codigo, requestId);
    if (requisicao.method !== 'POST') return erro('nao_encontrado');
    const sessao = uuidSchema.safeParse(requisicao.headers.get('x-sessao'));
    if (!sessao.success) return erro('nao_autenticado');
    const paciente = uuidSchema.safeParse(parametros.paciente_id);
    const chave = chaveIdempotenciaSchema.safeParse(requisicao.headers.get('x-chave-idempotencia'));
    if (!paciente.success || !chave.success || new URL(requisicao.url).search)
      return erro('entrada_invalida');
    const pacienteId = paciente.data.toLowerCase();
    const signal = AbortSignal.any([requisicao.signal, AbortSignal.timeout(15_000)]);
    let enviada = false;
    try {
      const request = new Request(requisicao, { signal });
      const contexto = criarContextoAuthNativo(request, fonte);
      if (
        request.headers.get('origin') !== contexto.origem ||
        request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !==
          'application/json'
      )
        return erro('entrada_invalida');

      let contato: z.infer<typeof entradaContatoSchema>;
      try {
        contato = entradaContatoSchema.parse(await lerJsonAte8KiB(request));
      } catch {
        return erro('entrada_invalida');
      }

      const usuario = await contexto.cliente.auth.getUser();
      signal.throwIfAborted();
      if (contexto.cookiesAlterados) return erro('nao_autenticado');
      if (usuario.error)
        return erro(
          credencialAuthRejeitada(usuario.error) ? 'nao_autenticado' : 'servico_indisponivel',
        );
      if (!usuario.data.user) return erro('nao_autenticado');
      const identidade = {
        usuario_id: usuario.data.user.id.toLowerCase(),
        session_id: sessao.data.toLowerCase(),
      };
      const cofre = await carregarCofreNativo(
        deps.pool,
        deps.referencias,
        deps.keyIdAtestado,
        signal,
      );
      const portas = {
        ...cofre,
        idempotencia: criarIdempotenciaNativa(cofre.cifra),
        metadados: (id: string) => metadadosAtestadoNativo(deps.keyIdAtestado, id, Date.now()),
      };

      const { tarefa, resumo, proximoPasso, ...detalhes } = contato;
      const salvar = salvarRegistroDiarioSchema.parse({
        versao_esperada: 0,
        tipo: 'evolucao_profissional',
        estado: 'publicado',
        audiencia: 'equipe',
        atencao: false,
        retorno_solicitado: false,
        origem_conteudo: 'texto',
        ...(tarefa ? { tarefa_id: tarefa.tarefaId.toLowerCase() } : {}),
        conteudo: {
          data: dataCivil.format(new Date(detalhes.quando)),
          area: areaContatoCoordenacao,
          atividade: resumo,
          ...(proximoPasso ? { proximoPasso } : {}),
          contatoCoordenacao: detalhes,
        },
      });
      const [diario, transporteTarefa] = await Promise.all([
        prepararGravacaoDiarioNativa(
          {
            requestId,
            pacienteId,
            diarioId: crypto.randomUUID(),
            registroId: crypto.randomUUID(),
            identidade,
            chaveIdempotencia: chave.data,
            salvar,
          },
          portas,
        ),
        tarefa && proximoPasso
          ? prepararGravacaoTarefaNativa(
              {
                requestId,
                pacienteId,
                registroId: crypto.randomUUID(),
                identidade,
                chave: chave.data,
                comando: {
                  operacao: 'gravar',
                  paciente_id: pacienteId,
                  tarefa_id: tarefa.tarefaId,
                  reserva_id: tarefa.reservaId,
                  geracao_reserva: tarefa.geracaoReserva,
                  versao_esperada: 0,
                  tarefa: {
                    descricao: proximoPasso,
                    responsavel: tarefa.responsavel,
                    prazo: tarefa.prazo,
                    prioridade: 'media',
                    estado: 'pendente',
                  },
                },
              },
              portas,
            )
          : null,
      ]);
      signal.throwIfAborted();
      enviada = true;
      const resposta = await contexto.cliente
        .schema('api')
        .rpc('registrar_contato_coordenacao', {
          p_diario: diario,
          p_tarefa: transporteTarefa,
        })
        .abortSignal(signal);
      if (contexto.cookiesAlterados || resposta.status === 401) return erro('nao_autenticado');
      signal.throwIfAborted();
      if (resposta.error) return erro('pendencia_externa');
      const recusa = erroRpc.safeParse(resposta.data);
      if (recusa.success) return erro(recusa.data.erro.codigo);
      return Response.json(
        { dados: reciboContatoSchema.parse(resposta.data), request_id: requestId },
        { headers: cabecalhosErroEdge },
      );
    } catch {
      return erro(enviada ? 'pendencia_externa' : 'servico_indisponivel');
    }
  };
}
