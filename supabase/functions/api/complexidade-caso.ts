import { z } from 'zod';
import { uuidSchema } from '../../../packages/contracts/src/comum.ts';
import {
  classificarComplexidadeSchema,
  complexidadeCasoSchema,
} from '../../../packages/contracts/src/complexidade-caso.ts';
import { codigosErro } from '../../../packages/contracts/src/erros.ts';
import { campoCifradoSchema } from '../../../packages/contracts/src/rpc.ts';
import {
  criarContextoAuthNativo,
  credencialAuthRejeitada,
} from '../../../netlify/functions/_shared/auth-nativo/cliente.ts';
import { carregarCofreNativo } from '../../../netlify/functions/_shared/cofre-nativo.ts';
import { lerJsonAte8KiB } from '../../../netlify/functions/_shared/ler-json-ate-8-kib.ts';
import type { AtenderDominio } from '../_shared/edge/agregadora.ts';
import type { FonteDeConfiguracao } from '../_shared/configuracao.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { cabecalhosErroEdge, respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';

const erroRpcSchema = z
  .object({ erro: z.object({ codigo: z.enum(codigosErro) }).strict() })
  .strict();
const complexidadeRpcSchema = complexidadeCasoSchema
  .extend({ id: uuidSchema.nullable(), justificativa: campoCifradoSchema.nullable() })
  .strict();

function aad(id: string) {
  return {
    tabela: 'cadastro.complexidade_caso',
    registro_id: id,
    campo: 'justificativa',
    formato: 1,
  } as const;
}

export function criarRotaComplexidadeCaso(fonte: FonteDeConfiguracao): AtenderDominio {
  const deps = configurarDependenciasEdge(fonte);
  return async (requisicao, { parametros }) => {
    const requestId = crypto.randomUUID();
    const erro = (codigo: z.infer<typeof erroRpcSchema>['erro']['codigo']) =>
      respostaDeErroEdge(codigo, requestId);
    const gravar = requisicao.method === 'POST';
    if (requisicao.method !== 'GET' && !gravar) return erro('nao_encontrado');
    if (new URL(requisicao.url).search) return erro('entrada_invalida');
    const sessao = uuidSchema.safeParse(requisicao.headers.get('x-sessao'));
    if (!sessao.success) return erro('nao_autenticado');
    const paciente = uuidSchema.safeParse(parametros.paciente_id);
    if (!paciente.success) return erro('entrada_invalida');
    const sessaoId = sessao.data.toLowerCase();
    const pacienteId = paciente.data.toLowerCase();
    const signal = AbortSignal.any([requisicao.signal, AbortSignal.timeout(15_000)]);
    let enviada = false;
    try {
      const request = new Request(requisicao, { signal });
      const contexto = criarContextoAuthNativo(request, fonte);
      let comando: z.infer<typeof classificarComplexidadeSchema> | undefined;
      if (gravar) {
        if (
          request.headers.get('origin') !== contexto.origem ||
          request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !==
            'application/json'
        )
          return erro('entrada_invalida');
        try {
          comando = classificarComplexidadeSchema.parse(await lerJsonAte8KiB(request));
        } catch {
          return erro('entrada_invalida');
        }
      }
      const usuario = await contexto.cliente.auth.getUser();
      signal.throwIfAborted();
      if (contexto.cookiesAlterados) return erro('nao_autenticado');
      if (usuario.error)
        return erro(
          credencialAuthRejeitada(usuario.error) ? 'nao_autenticado' : 'servico_indisponivel',
        );
      if (!usuario.data.user) return erro('nao_autenticado');

      const cofre = await carregarCofreNativo(
        deps.pool,
        deps.referencias,
        deps.keyIdAtestado,
        signal,
      );
      const id = crypto.randomUUID();
      const dados = {
        paciente_id: pacienteId,
        request_id: requestId,
        ...(comando
          ? {
              id,
              versao: comando.versao,
              nivel: comando.nivel,
              justificativa: await cofre.cifra.cifrar(comando.justificativa, aad(id)),
            }
          : {}),
      };
      const operacao = gravar ? 'classificar' : 'consultar';
      const agora = Date.now();
      const prova = await cofre.atestador.atestarEntrada(
        {
          key_id: deps.keyIdAtestado,
          emitido_em: new Date(agora).toISOString(),
          expira_em: new Date(agora + 30_000).toISOString(),
          request_id: requestId,
          usuario_id: usuario.data.user.id,
          session_id: sessaoId,
          operacao: `api.complexidade_caso.${operacao}`,
        },
        dados,
      );
      signal.throwIfAborted();
      enviada = gravar;
      const resposta = await contexto.cliente
        .schema('api')
        .rpc('complexidade_caso', {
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
      const { id: idVersao, justificativa, ...versao } = complexidadeRpcSchema.parse(resposta.data);
      if (Boolean(idVersao) !== Boolean(justificativa)) return erro('servico_indisponivel');
      const projecao = complexidadeCasoSchema.parse({
        ...versao,
        justificativa:
          justificativa && idVersao
            ? await cofre.cifra.decifrar(justificativa, aad(idVersao))
            : null,
      });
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
