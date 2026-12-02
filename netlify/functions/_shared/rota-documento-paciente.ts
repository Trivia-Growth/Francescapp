import {
  documentoContextoCuidadoSchema,
  salvarContextoCuidadoSchema,
} from '../../../packages/contracts/src/contexto-cuidado.ts';
import { criarErroPublicoSemCampos } from '../../../packages/contracts/src/erros.ts';
import {
  documentoRedeCuidadoSchema,
  salvarRedeCuidadoSchema,
} from '../../../packages/contracts/src/rede-cuidado.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import {
  DOCUMENTO_CONTEXTO_CUIDADO,
  DOCUMENTO_REDE_CUIDADO,
} from './compor-documento-paciente-nativo.ts';
import { servicoAtivo } from './configuracao-servidor.ts';
import { configurarDependenciasNativas } from './configurar-dependencias-nativas.ts';
import { criarEntradaDocumentoPacienteNativa } from './entrada-documento-paciente-nativa.ts';

/** Rotas de contexto e rede de cuidado, as mesmas nos dois runtimes (migrar-rotas-para-edge-
 * functions, 7.1, D3): a função Netlify as monta com `process.env`, a Edge Function com o
 * isolate e a conexão por operação ao Supavisor (D8). */

type DependenciasNativas = ReturnType<typeof configurarDependenciasNativas>;
type Configurar = (fonte: FonteDeConfiguracao) => DependenciasNativas;

const corpoContextoCuidado = salvarContextoCuidadoSchema.transform((valor) => ({
  versao_esperada: valor.versao_esperada,
  conteudo: valor.elementos,
}));
const corpoRedeCuidado = salvarRedeCuidadoSchema.transform((valor) => ({
  versao_esperada: valor.versao_esperada,
  conteudo: valor.pessoas,
}));

export function criarRotaContextoCuidado(
  ambiente: FonteDeConfiguracao,
  configurar: Configurar = configurarDependenciasNativas,
) {
  return criarRota(
    ambiente,
    configurar,
    (dependencias) =>
      criarEntradaDocumentoPacienteNativa(
        DOCUMENTO_CONTEXTO_CUIDADO,
        'contexto-cuidado',
        corpoContextoCuidado,
        documentoContextoCuidadoSchema,
        dependencias,
      ),
    'ffcm.contexto_cuidado.ativo',
    'FFCM_CONTEXTO_CUIDADO_ATIVADO',
  );
}

export function criarRotaRedeCuidado(
  ambiente: FonteDeConfiguracao,
  configurar: Configurar = configurarDependenciasNativas,
) {
  return criarRota(
    ambiente,
    configurar,
    (dependencias) =>
      criarEntradaDocumentoPacienteNativa(
        DOCUMENTO_REDE_CUIDADO,
        'rede-cuidado',
        corpoRedeCuidado,
        documentoRedeCuidadoSchema,
        dependencias,
      ),
    'ffcm.rede_cuidado.ativa',
    'FFCM_REDE_CUIDADO_ATIVADA',
  );
}

function criarRota(
  ambiente: FonteDeConfiguracao,
  configurar: Configurar,
  criarEntrada: (dependencias: DependenciasNativas) => {
    atender(request: Request): Promise<Response>;
  },
  chaveInterruptor: string,
  variavelInterruptor: string,
): (request: Request) => Promise<Response> {
  let entrada: { atender(request: Request): Promise<Response> } | undefined;
  let dependencias: DependenciasNativas | undefined;
  return async (request) => {
    // Ativação exige provas integradas de autorização e sessão no ambiente-alvo.
    try {
      dependencias ??= configurar(ambiente);
      entrada ??= criarEntrada(dependencias);
    } catch {
      return falha('configuracao_indisponivel');
    }
    // Interruptor administrado pela tela, com a variável de ambiente como padrão quando o banco
    // não responde ou não tem a chave. Não é autorização: a rota segue validando sessão,
    // concessão e atestado no banco.
    if (
      !(await servicoAtivo(
        dependencias.pool,
        chaveInterruptor,
        ambiente[variavelInterruptor] === 'true',
      ))
    )
      return falha('servico_indisponivel');
    return entrada.atender(request);
  };
}

function falha(codigo: 'servico_indisponivel' | 'configuracao_indisponivel'): Response {
  return Response.json(criarErroPublicoSemCampos(codigo, crypto.randomUUID()), {
    status: 503,
    headers: {
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  });
}
