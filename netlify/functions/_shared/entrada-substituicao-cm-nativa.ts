import { lerJsonAte8KiB } from './ler-json-ate-8-kib.ts';
import { chaveIdempotenciaSchema, uuidSchema } from '../../../packages/contracts/src/comum.ts';
import {
  criarErroPublicoSemCampos,
  statusErroHttp,
  type CodigoErro,
} from '../../../packages/contracts/src/erros.ts';
import { substituicaoCaseManagerHttp } from '../../../packages/contracts/src/substituicao-case-manager-http.ts';
import { comporSubstituicaoCmNativo } from './compor-substituicao-cm-nativo.ts';
import { registrarFalhaDeResposta } from './falha-operacional.ts';

const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};
type Dependencias = Parameters<typeof comporSubstituicaoCmNativo>[2];

/** Entrada interna da substituição temporária; não registra rota nem concede privilégios. */
export function criarEntradaSubstituicaoCmNativa(dependencias: Dependencias) {
  return {
    async atender(request: Request): Promise<Response> {
      const erro = (codigo: CodigoErro, id = crypto.randomUUID()) =>
        Response.json(criarErroPublicoSemCampos(codigo, id), {
          status: statusErroHttp[codigo],
          headers,
        });
      const url = new URL(request.url);
      const caminho =
        /^\/api\/pacientes\/([^/]+)\/substituicao-case-manager(\/encerramento)?$/.exec(
          url.pathname,
        );
      if (!caminho) return erro('nao_encontrado');
      const encerramento = caminho[2] !== undefined;
      const metodo = request.method;
      if (encerramento ? metodo !== 'POST' : metodo !== 'GET' && metodo !== 'POST')
        return erro('nao_encontrado');
      const paciente = uuidSchema.safeParse(caminho[1]);
      if (!paciente.success || url.hash || url.search) return erro('entrada_invalida');
      if (!uuidSchema.safeParse(request.headers.get('x-sessao')).success)
        return erro('nao_autenticado');
      let comando: Parameters<typeof comporSubstituicaoCmNativo>[1] = {
        operacao: 'consultar',
        paciente_id: paciente.data,
      };
      if (metodo !== 'GET') {
        if (
          !chaveIdempotenciaSchema.safeParse(request.headers.get('x-chave-idempotencia')).success ||
          request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !==
            'application/json'
        )
          return erro('entrada_invalida');
        let bruto: unknown;
        try {
          bruto = await lerJsonAte8KiB(request);
        } catch {
          return erro('entrada_invalida');
        }
        if (encerramento) {
          const corpo = substituicaoCaseManagerHttp.encerrar.entrada.safeParse(bruto);
          if (!corpo.success) return erro('entrada_invalida');
          comando = { operacao: 'encerrar', paciente_id: paciente.data, ...corpo.data };
        } else {
          const corpo = substituicaoCaseManagerHttp.registrar.entrada.safeParse(bruto);
          if (!corpo.success) return erro('entrada_invalida');
          comando = { operacao: 'registrar', paciente_id: paciente.data, ...corpo.data };
        }
      }
      try {
        const pedido = new Request(request.url, {
          method: metodo,
          headers: request.headers,
          signal: request.signal,
        });
        const resultado = await comporSubstituicaoCmNativo(pedido, comando, dependencias);
        if (!resultado.ok) return erro(resultado.erro.codigo, resultado.request_id);
        const dados = substituicaoCaseManagerHttp.consultar.saida.parse(resultado.dados);
        return Response.json({ dados, request_id: resultado.request_id }, { headers });
      } catch (erroResposta) {
        return erro(
          metodo === 'GET' ? 'servico_indisponivel' : 'pendencia_externa',
          registrarFalhaDeResposta('substituicao-case-manager', erroResposta),
        );
      }
    },
  };
}
