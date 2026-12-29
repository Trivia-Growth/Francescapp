import { z } from 'zod';
import { uuidSchema } from '../../../packages/contracts/src/comum.ts';
import {
  novaAnotacaoSchema,
  conteudoAnotacaoSchema,
  paginaAnotacoesSchema,
  metadadosAnotacaoSchema,
  cursorAnotacoesSchema,
  reciboAnotacaoSchema,
} from '../../../packages/contracts/src/anotacoes-ajustes.ts';
import { codigosErro } from '../../../packages/contracts/src/erros.ts';
import { campoCifradoSchema } from '../../../packages/contracts/src/rpc.ts';
import { criarContextoAuthNativo } from '../../../netlify/functions/_shared/auth-nativo/cliente.ts';
import { carregarCofreNativo } from '../../../netlify/functions/_shared/cofre-nativo.ts';
import { lerJsonLimitado } from '../../../netlify/functions/_shared/ler-json-ate-8-kib.ts';
import type { AtenderDominio } from '../_shared/edge/agregadora.ts';
import type { FonteDeConfiguracao } from '../_shared/configuracao.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { cabecalhosErroEdge, respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import { verificarTokenAcesso } from '../../../netlify/functions/_shared/auth-nativo/autenticacao-pedido.ts';

const erroRpcSchema = z
  .object({ erro: z.object({ codigo: z.enum(codigosErro) }).strict() })
  .strict();
const paginaRpcSchema = z
  .object({
    itens: z
      .array(metadadosAnotacaoSchema.extend({ conteudo: campoCifradoSchema }).strict())
      .max(30),
    proxima: cursorAnotacoesSchema.nullable(),
  })
  .strict();

function aad(id: string) {
  return {
    tabela: 'operacao.anotacao_apresentacao',
    registro_id: id,
    campo: 'conteudo',
    formato: 1,
  } as const;
}

export function criarRotaAnotacoes(fonte: FonteDeConfiguracao): AtenderDominio {
  const deps = configurarDependenciasEdge(fonte);
  return async (requisicao) => {
    const requestId = crypto.randomUUID();
    const erro = (codigo: z.infer<typeof erroRpcSchema>['erro']['codigo']) =>
      respostaDeErroEdge(codigo, requestId);
    const gravar = requisicao.method === 'POST';
    if (requisicao.method !== 'GET' && !gravar) return erro('nao_encontrado');
    const url = new URL(requisicao.url);
    if (url.search && (gravar || !/^\?antes=[1-9]\d{0,15}$/.test(url.search)))
      return erro('entrada_invalida');
    const antes = cursorAnotacoesSchema
      .nullable()
      .safeParse(url.search ? Number(url.searchParams.get('antes')) : null);
    if (!antes.success) return erro('entrada_invalida');
    const sessao = uuidSchema.safeParse(requisicao.headers.get('x-sessao'));
    if (!sessao.success) return erro('nao_autenticado');
    const sessaoId = sessao.data.toLowerCase();
    const signal = AbortSignal.any([requisicao.signal, AbortSignal.timeout(15_000)]);
    let enviada = false;
    try {
      const request = new Request(requisicao, { signal });
      const contexto = criarContextoAuthNativo(request, fonte);
      let comando: z.infer<typeof novaAnotacaoSchema> | undefined;
      if (gravar) {
        if (
          request.headers.get('origin') !== contexto.origem ||
          request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !==
            'application/json'
        )
          return erro('entrada_invalida');
        try {
          comando = novaAnotacaoSchema.parse(await lerJsonLimitado(request, 16_384));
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
      // A admissão aceita até 8 KiB, incluindo a cópia canônica. Vincule o
      // envelope inteiro ao atestado sem duplicar o texto cifrado no comando.
      const conteudo = comando
        ? JSON.stringify(
            await cofre.cifra.cifrar(
              JSON.stringify({ tela: comando.tela, texto: comando.texto }),
              aad(comando.id),
            ),
          )
        : null;
      const dados = {
        request_id: requestId,
        ...(comando && conteudo
          ? {
              id: comando.id,
              resumo: Array.from(
                new Uint8Array(
                  await crypto.subtle.digest('SHA-256', new TextEncoder().encode(conteudo)),
                ),
                (byte) => byte.toString(16).padStart(2, '0'),
              ).join(''),
            }
          : { antes: antes.data }),
      };
      const operacao = gravar ? 'gravar' : 'listar';
      const agora = Date.now();
      const prova = await cofre.atestador.atestarEntrada(
        {
          key_id: deps.keyIdAtestado,
          emitido_em: new Date(agora).toISOString(),
          expira_em: new Date(agora + 30_000).toISOString(),
          request_id: requestId,
          usuario_id: token.usuarioId,
          session_id: sessaoId,
          operacao: `api.anotacoes_apresentacao.${operacao}`,
        },
        dados,
      );
      signal.throwIfAborted();
      enviada = gravar;
      const resposta = await contexto.cliente
        .schema('api')
        .rpc('anotacoes_apresentacao', {
          p_sessao_id: sessaoId,
          p_request_id: requestId,
          p_operacao: operacao,
          p_comando: {
            ...(conteudo ? { conteudo } : {}),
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
      let projecao: z.infer<typeof reciboAnotacaoSchema> | z.infer<typeof paginaAnotacoesSchema>;
      if (comando) {
        projecao = reciboAnotacaoSchema.parse(resposta.data);
        if (projecao.id !== comando.id) return erro('pendencia_externa');
      } else {
        const pagina = paginaRpcSchema.parse(resposta.data);
        const itens = await Promise.all(
          pagina.itens.map(async ({ conteudo, ...item }) => {
            const nota = conteudoAnotacaoSchema.parse(
              JSON.parse(await cofre.cifra.decifrar(conteudo, aad(item.id))),
            );
            return { ...item, ...nota };
          }),
        );
        projecao = paginaAnotacoesSchema.parse({ itens, proxima: pagina.proxima });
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
