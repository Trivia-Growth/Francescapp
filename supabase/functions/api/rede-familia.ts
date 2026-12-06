import { z } from 'zod';
import { uuidSchema } from '../../../packages/contracts/src/comum.ts';
import { codigosErro } from '../../../packages/contracts/src/erros.ts';
import {
  projetarRedeFamilia,
  validarRedeCuidado,
} from '../../../packages/contracts/src/rede-cuidado.ts';
import { campoCifradoSchema } from '../../../packages/contracts/src/rpc.ts';
import {
  criarContextoAuthNativo,
  credencialAuthRejeitada,
} from '../../../netlify/functions/_shared/auth-nativo/cliente.ts';
import { carregarCofreNativo } from '../../../netlify/functions/_shared/cofre-nativo.ts';
import type { AtenderDominio } from '../_shared/edge/agregadora.ts';
import type { FonteDeConfiguracao } from '../_shared/configuracao.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { cabecalhosErroEdge, respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';

/** Item 27 (ecomapa) · E12: rede de cuidado vista pela família, domínio exclusivo da `api`.
 *
 * A RPC só entrega o envelope da versão vigente a familiar com acesso vigente (auditado). Aqui
 * ele é decifrado e reduzido às pessoas que a equipe publicou, com nome, grupo e tipo de
 * serviço. Natureza do vínculo, contato, observação e vínculos nunca saem desta função
 * (decisão do dono de 05/12/2026). */

const erros = z.object({ erro: z.object({ codigo: z.enum(codigosErro) }).strict() }).strict();
const respostaRpc = z
  .object({
    registro: z
      .object({
        registro_id: uuidSchema,
        paciente_id: uuidSchema,
        versao: z.number().int().min(1),
        conteudo: campoCifradoSchema,
      })
      .strict()
      .nullable(),
  })
  .strict();

type Dependencias = Pick<
  ReturnType<typeof configurarDependenciasEdge>,
  'pool' | 'referencias' | 'keyIdAtestado'
>;

export function criarRotaRedeFamilia(
  fonte: FonteDeConfiguracao,
  dependencias: () => Dependencias = () => configurarDependenciasEdge(fonte),
  criarContexto = criarContextoAuthNativo,
  carregarCofre = carregarCofreNativo,
): AtenderDominio {
  let deps: Dependencias | undefined;
  return async (requisicao, { parametros }) => {
    const requestId = crypto.randomUUID();
    const erro = (codigo: z.infer<typeof erros>['erro']['codigo']) =>
      respostaDeErroEdge(codigo, requestId);
    if (requisicao.method !== 'GET') return erro('nao_encontrado');
    const url = new URL(requisicao.url);
    if (url.search || url.hash) return erro('entrada_invalida');
    const paciente = uuidSchema.safeParse(parametros.paciente_id);
    if (!paciente.success) return erro('entrada_invalida');
    const sessao = uuidSchema.safeParse(requisicao.headers.get('x-sessao'));
    if (!sessao.success) return erro('nao_autenticado');
    const pacienteId = paciente.data.toLowerCase();
    const signal = AbortSignal.any([requisicao.signal, AbortSignal.timeout(15_000)]);

    try {
      const request = new Request(requisicao, { signal });
      const contexto = criarContexto(request, fonte);
      const usuario = await contexto.cliente.auth.getUser();
      signal.throwIfAborted();
      if (contexto.cookiesAlterados) return erro('nao_autenticado');
      if (usuario.error)
        return erro(
          credencialAuthRejeitada(usuario.error) ? 'nao_autenticado' : 'servico_indisponivel',
        );
      if (!usuario.data.user) return erro('nao_autenticado');

      const resposta = await contexto.cliente
        .schema('api')
        .rpc('rede_cuidado_familia', {
          p_sessao_id: sessao.data.toLowerCase(),
          p_request_id: requestId,
          p_paciente_id: pacienteId,
        })
        .abortSignal(signal);
      signal.throwIfAborted();
      if (contexto.cookiesAlterados || resposta.status === 401) return erro('nao_autenticado');
      if (resposta.error) return erro('servico_indisponivel');
      const recusa = erros.safeParse(resposta.data);
      if (recusa.success) return erro(recusa.data.erro.codigo);
      const { registro } = respostaRpc.parse(resposta.data);

      let pessoas: ReturnType<typeof validarRedeCuidado> = [];
      if (registro) {
        if (registro.paciente_id.toLowerCase() !== pacienteId) return erro('servico_indisponivel');
        deps ??= dependencias();
        const { cifra } = await carregarCofre(
          deps.pool,
          deps.referencias,
          deps.keyIdAtestado,
          signal,
        );
        const claro = await cifra.decifrar(registro.conteudo, {
          tabela: 'cadastro.rede_cuidado_versao',
          paciente_id: pacienteId,
          registro_id: registro.registro_id.toLowerCase(),
          versao: registro.versao,
          campo: 'conteudo',
          formato: 1,
        });
        pessoas = validarRedeCuidado(JSON.parse(claro));
      }
      signal.throwIfAborted();
      return Response.json(
        { dados: projetarRedeFamilia(pessoas), request_id: requestId },
        { headers: cabecalhosErroEdge },
      );
    } catch {
      return erro('servico_indisponivel');
    }
  };
}
