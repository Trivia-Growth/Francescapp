import { z } from 'zod';
import { uuidSchema } from '../../../packages/contracts/src/comum.ts';
import { codigosErro } from '../../../packages/contracts/src/erros.ts';
import {
  caminhosModelosPlano,
  comandoModeloPlanoSchema,
  modeloPlanoSchema,
  selecionarModeloPlanoSchema,
} from '../../../packages/contracts/src/modelos-plano.ts';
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

const erros = z.strictObject({ erro: z.strictObject({ codigo: z.enum(codigosErro) }) });
const biblioteca = modeloPlanoSchema.array();

export function criarRotaModelosPlano(fonte: FonteDeConfiguracao): AtenderDominio {
  const deps = configurarDependenciasEdge(fonte);
  return async (requisicao, { padrao, parametros }) => {
    const requestId = crypto.randomUUID();
    const erro = (codigo: z.infer<typeof erros>['erro']['codigo']) =>
      respostaDeErroEdge(codigo, requestId);
    const rascunho = padrao === caminhosModelosPlano.rascunho;
    const post = requisicao.method === 'POST';
    const gravar = post && !rascunho;
    if ((!post && requisicao.method !== 'GET') || (rascunho && !post))
      return erro('nao_encontrado');
    const url = new URL(requisicao.url);
    if (url.search || url.hash) return erro('entrada_invalida');
    const sessao = uuidSchema.safeParse(requisicao.headers.get('x-sessao'));
    if (!sessao.success) return erro('nao_autenticado');
    const sessaoId = sessao.data.toLowerCase();
    const sinal = AbortSignal.any([requisicao.signal, AbortSignal.timeout(15_000)]);
    let enviada = false;

    try {
      const request = new Request(requisicao, { signal: sinal });
      const contexto = criarContextoAuthNativo(request, fonte);
      let operacao = 'listar';
      let dados: Record<string, unknown> = {};
      if (post) {
        if (
          request.headers.get('origin') !== contexto.origem ||
          request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !==
            'application/json'
        )
          return erro('entrada_invalida');
        try {
          const corpo = await lerJsonAte8KiB(request);
          if (rascunho) {
            const paciente = uuidSchema.parse(parametros.paciente_id).toLowerCase();
            dados = { ...selecionarModeloPlanoSchema.parse(corpo), paciente_id: paciente };
            operacao = 'rascunho';
          } else {
            const { acao, ...comando } = comandoModeloPlanoSchema.parse(corpo);
            dados = comando;
            operacao = acao;
          }
        } catch {
          return erro('entrada_invalida');
        }
      }

      const usuario = await contexto.cliente.auth.getUser();
      sinal.throwIfAborted();
      if (contexto.cookiesAlterados) return erro('nao_autenticado');
      if (usuario.error)
        return erro(
          credencialAuthRejeitada(usuario.error) ? 'nao_autenticado' : 'servico_indisponivel',
        );
      if (!usuario.data.user) return erro('nao_autenticado');

      let entrada = dados;
      if (gravar) {
        const cofre = await carregarCofreNativo(
          deps.pool,
          deps.referencias,
          deps.keyIdAtestado,
          sinal,
        );
        const agora = Date.now();
        const prova = await cofre.atestador.atestarEntrada(
          {
            key_id: deps.keyIdAtestado,
            emitido_em: new Date(agora).toISOString(),
            expira_em: new Date(agora + 30_000).toISOString(),
            request_id: requestId,
            usuario_id: usuario.data.user.id,
            session_id: sessaoId,
            operacao: `api.modelos_plano.${operacao}`,
          },
          dados,
        );
        entrada = {
          entrada: { ...dados, atestado: prova.atestado },
          entrada_canonica: prova.entradaCanonica,
          dados_canonicos: prova.dadosCanonicos,
        };
      }
      sinal.throwIfAborted();
      enviada = gravar;
      const resposta = await contexto.cliente
        .schema('api')
        .rpc('modelos_plano', {
          p_sessao_id: sessaoId,
          p_request_id: requestId,
          p_operacao: operacao,
          p_comando: entrada,
        })
        .abortSignal(sinal);
      sinal.throwIfAborted();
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
      const saida = operacao === 'listar' ? biblioteca : modeloPlanoSchema;
      return Response.json(
        { dados: saida.parse(resposta.data), request_id: requestId },
        { headers: cabecalhosErroEdge },
      );
    } catch {
      return erro(enviada ? 'pendencia_externa' : 'servico_indisponivel');
    }
  };
}
