import { criarErroPublicoSemCampos } from '../../../packages/contracts/src/erros.ts';
import { servicoAtivo } from './configuracao-servidor.ts';
import { criarEntradaPapelDeclaradoNativa } from './entrada-papel-declarado-nativa.ts';

import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import type { DependenciasNativas } from './configurar-dependencias-nativas.ts';

export function criarRotaPapelDeclarado(
  ambiente: FonteDeConfiguracao,
  configurar: (fonte: FonteDeConfiguracao) => DependenciasNativas,
): (request: Request) => Promise<Response> {
  let entrada: ReturnType<typeof criarEntradaPapelDeclaradoNativa> | undefined;
  let dependencias: DependenciasNativas | undefined;

  return async function papelDeclarado(request: Request): Promise<Response> {
    // Administrador para gravar; autorização real fica no banco. O papel declarado é
    // rótulo de registro e não participa de nenhuma decisão de acesso (FR-079).
    try {
      dependencias ??= configurar(ambiente);
      entrada ??= criarEntradaPapelDeclaradoNativa(dependencias);
    } catch {
      return falha('configuracao_indisponivel');
    }
    // Interruptor administrado, com a variável de ambiente como padrão quando o banco não
    // responde ou não tem a chave. Nasce desligado.
    if (
      !(await servicoAtivo(
        dependencias.pool,
        'ffcm.papel_declarado.ativo',
        ambiente.FFCM_PAPEL_DECLARADO_ATIVO === 'true',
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
