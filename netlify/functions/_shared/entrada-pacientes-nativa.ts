import {
  criarErroPublicoSemCampos,
  statusErroHttp,
} from '../../../packages/contracts/src/erros.ts';
import { contratosBarreiraHttp } from '../../../packages/contracts/src/barreira-http.ts';
import { caminhosFichaEquipe } from '../../../packages/contracts/src/ficha-equipe.ts';
import { caminhoListaCasos } from '../../../packages/contracts/src/lista-casos.ts';
import { caminhoTelaLista } from '../../../packages/contracts/src/tela-lista-caminhos.ts';
import {
  caminhoAcompanhamentoFamilia,
  caminhoPortalFamilia,
  caminhoPublicacoesFamilia,
} from '../../../packages/contracts/src/portal-familia.ts';
import { contratosRotas } from '../../../packages/contracts/src/rotas.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import { casarCaminho } from '../../../supabase/functions/_shared/edge/caminho-edge.ts';
import { configurarPacientesNativo } from './configurar-pacientes-nativo.ts';
import { caminhosLeiturasCarteira } from './leituras-carteira.ts';

type Rota = Parameters<ReturnType<typeof configurarPacientesNativo>['executar']>[1];

function identificarRota(request: Request): Rota | undefined {
  const caminho = new URL(request.url).pathname;
  if (request.method === 'GET' && casarCaminho(Object.values(caminhosFichaEquipe), caminho))
    return 'ficha-equipe';
  if (request.method === 'POST' && caminho === caminhoListaCasos) return 'lista-casos';
  if (request.method === 'POST' && caminho === caminhoTelaLista) return 'tela-lista';
  if (casarCaminho([caminhoPortalFamilia], caminho) && ['GET', 'POST'].includes(request.method))
    return 'portal-familia';
  if (
    (request.method === 'GET' && casarCaminho([caminhoAcompanhamentoFamilia], caminho)) ||
    (request.method === 'PUT' && casarCaminho([caminhoPublicacoesFamilia], caminho))
  )
    return 'acompanhamento-familia';
  if (request.method === 'GET' && casarCaminho(caminhosLeiturasCarteira, caminho))
    return 'leituras-carteira';
  if (/^\/api\/familiar\/pacientes\/[^/]+$/.test(caminho) && request.method === 'GET')
    return 'paciente-familiar';
  if (caminho === '/api/familiar/pacientes' && request.method === 'GET') return 'carteira-familiar';
  if (caminho === contratosRotas.listarPacientes.caminho) {
    if (request.method === 'GET') return 'carteira';
    if (request.method === 'POST') return 'cadastro';
  }
  for (const [operacao, contrato] of Object.entries(contratosBarreiraHttp)) {
    if (caminho === contrato.caminho && request.method === contrato.metodo) return operacao as Rota;
  }
  return undefined;
}

function falha(codigo: 'nao_encontrado' | 'configuracao_indisponivel'): Response {
  return Response.json(criarErroPublicoSemCampos(codigo, crypto.randomUUID()), {
    status: statusErroHttp[codigo],
    headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

/** Entrada interna: requer registro explícito após aprovação S-02; não publica rotas. */
export function criarEntradaPacientesNativa(
  fonte: FonteDeConfiguracao,
  obterDependencias?: () => Parameters<typeof configurarPacientesNativo>[1],
) {
  let configurada: ReturnType<typeof configurarPacientesNativo> | undefined;
  return {
    async atender(request: Request): Promise<Response> {
      const rota = identificarRota(request);
      if (
        !rota ||
        ((rota === 'lista-casos' || rota === 'tela-lista') &&
          fonte.FFCM_LISTA_CASOS_RICA !== 'true') ||
        (rota === 'paciente-familiar' && fonte.FFCM_CONSULTA_PACIENTE_FAMILIAR !== 'true')
      )
        return falha('nao_encontrado');
      try {
        configurada ??= configurarPacientesNativo(fonte, obterDependencias?.());
      } catch {
        return falha('configuracao_indisponivel');
      }
      return configurada.executar(request, rota);
    },
    async encerrar(): Promise<void> {
      const anterior = configurada;
      configurada = undefined;
      await anterior?.encerrar();
    },
  };
}
