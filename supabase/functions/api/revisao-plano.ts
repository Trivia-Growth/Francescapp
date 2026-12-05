import { z } from 'zod';
import { projetarPacienteBasicoExperimental } from '../../../packages/cadastro/src/projetar-paciente-experimental.ts';
import { uuidSchema } from '../../../packages/contracts/src/comum.ts';
import { codigosErro } from '../../../packages/contracts/src/erros.ts';
import { pacienteBasicoRpcSaidaSchema } from '../../../packages/contracts/src/rpc.ts';
import {
  caminhosRevisaoPlano,
  comandoRevisaoPlanoSchema,
  lembreteRevisaoPlanoSchema,
  revisaoPlanoSchema,
} from '../../../packages/contracts/src/revisao-plano.ts';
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

const erros = z.object({ erro: z.object({ codigo: z.enum(codigosErro) }).strict() }).strict();
const lembretesPrivados = lembreteRevisaoPlanoSchema
  .omit({ paciente_id: true, nome: true })
  .extend({ caso: pacienteBasicoRpcSaidaSchema })
  .array()
  .max(100);

export function criarRotaRevisaoPlano(fonte: FonteDeConfiguracao): AtenderDominio {
  const deps = configurarDependenciasEdge(fonte);
  return async (requisicao, { padrao, parametros }) => {
    const requestId = crypto.randomUUID();
    const erro = (codigo: z.infer<typeof erros>['erro']['codigo']) =>
      respostaDeErroEdge(codigo, requestId);
    const lembretes = padrao === caminhosRevisaoPlano.lembretes;
    const gravar = requisicao.method === 'POST' && !lembretes;
    if (requisicao.method !== 'GET' && !gravar) return erro('nao_encontrado');
    const url = new URL(requisicao.url);
    if (url.search || url.hash) return erro('entrada_invalida');
    const sessao = uuidSchema.safeParse(requisicao.headers.get('x-sessao'));
    if (!sessao.success) return erro('nao_autenticado');
    const paciente = uuidSchema.safeParse(parametros.paciente_id);
    if (!lembretes && !paciente.success) return erro('entrada_invalida');
    const sessaoId = sessao.data.toLowerCase();
    const signal = AbortSignal.any([requisicao.signal, AbortSignal.timeout(15_000)]);

    let enviada = false;
    try {
      const request = new Request(requisicao, { signal });
      const contexto = criarContextoAuthNativo(request, fonte);
      let comando: z.infer<typeof comandoRevisaoPlanoSchema> | undefined;
      if (gravar) {
        if (
          request.headers.get('origin') !== contexto.origem ||
          request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !==
            'application/json'
        )
          return erro('entrada_invalida');
        try {
          comando = comandoRevisaoPlanoSchema.parse(await lerJsonAte8KiB(request));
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

      const operacao = comando?.acao ?? (lembretes ? 'lembretes' : 'consultar');
      const pacienteId = paciente.data?.toLowerCase();
      const cofreDaRota = () =>
        carregarCofreNativo(deps.pool, deps.referencias, deps.keyIdAtestado, signal);
      let entrada: Record<string, unknown> = pacienteId ? { paciente_id: pacienteId } : {};
      if (comando) {
        const cofre = await cofreDaRota();
        const agora = Date.now();
        const dados = {
          paciente_id: pacienteId,
          versao: comando.versao,
          ...(comando.acao === 'ajustar' ? { intervalo_dias: comando.intervalo_dias } : {}),
        };
        const prova = await cofre.atestador.atestarEntrada(
          {
            key_id: deps.keyIdAtestado,
            emitido_em: new Date(agora).toISOString(),
            expira_em: new Date(agora + 30_000).toISOString(),
            request_id: requestId,
            usuario_id: usuario.data.user.id,
            session_id: sessaoId,
            operacao: `api.revisao_plano.${operacao}`,
          },
          dados,
        );
        entrada = {
          entrada: { ...dados, atestado: prova.atestado },
          entrada_canonica: prova.entradaCanonica,
          dados_canonicos: prova.dadosCanonicos,
        };
      }
      signal.throwIfAborted();
      enviada = gravar;
      const resposta = await contexto.cliente
        .schema('api')
        .rpc('revisao_plano', {
          p_sessao_id: sessaoId,
          p_request_id: requestId,
          p_operacao: operacao,
          p_comando: entrada,
        })
        .abortSignal(signal);
      signal.throwIfAborted();
      if (contexto.cookiesAlterados) return erro('nao_autenticado');
      if (resposta.error)
        return erro(
          resposta.status === 401
            ? 'nao_autenticado'
            : enviada
              ? 'pendencia_externa'
              : 'servico_indisponivel',
        );
      const recusa = erros.safeParse(resposta.data);
      if (recusa.success) return erro(recusa.data.erro.codigo);

      let dados: unknown;
      if (lembretes) {
        const itens = lembretesPrivados.parse(resposta.data);
        if (!itens.length) dados = [];
        else {
          const { cifra } = await cofreDaRota();
          dados = await Promise.all(
            itens.map(async ({ caso, ...metadados }) => {
              const pessoa = await projetarPacienteBasicoExperimental(caso, cifra);
              return lembreteRevisaoPlanoSchema.parse({
                ...metadados,
                paciente_id: pessoa.id,
                nome: pessoa.nome_preferencia ?? pessoa.nome,
              });
            }),
          );
        }
      } else dados = revisaoPlanoSchema.parse(resposta.data);
      return Response.json({ dados, request_id: requestId }, { headers: cabecalhosErroEdge });
    } catch {
      return erro(enviada ? 'pendencia_externa' : 'servico_indisponivel');
    }
  };
}
