import { criarErroPublicoSemCampos } from '../../../packages/contracts/src/erros.ts';
import {
  configurarDependenciasNativas,
  type DependenciasNativas,
} from './configurar-dependencias-nativas.ts';
import { servicoAtivo } from './configuracao-servidor.ts';
import { criarEntradaExportacaoNativa } from './entrada-exportacao-nativa.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';

export function criarRotaExportacoes(
  ambiente: FonteDeConfiguracao,
  configurar: (fonte: FonteDeConfiguracao) => DependenciasNativas = configurarDependenciasNativas,
): (request: Request) => Promise<Response> {
  let entrada: ReturnType<typeof criarEntradaExportacaoNativa> | undefined;
  let dependencias: DependenciasNativas | undefined;

  /** Interruptor fixo, agora LIGADO (FR-032/FR-033), em 13/11/2026. Quem pode exportar é
   * decidido no banco, a cada chamada: desde a decisão do dono de 06/12/2026, a Administradora e
   * o case manager responsável vigente do caso (titular ou substituto), com `acesso_paciente`
   * vigente travado na transação (migration `20261214700000`); a rota não repete a regra. A fatia
   * não decifra nada no servidor. Exercitado antes de
   * ligar: a cadeia SQL em PostgreSQL descartável, com os negativos de audiência e a recusa por
   * vínculo revogado. NÃO exercitado: a tela autenticada em produção, e duas decisões seguem
   * abertas (o formato consultável e quem confere a entrega), registradas em `tasks.md`. A
   * partir daqui o interruptor real é `ffcm.exportacao.ativa`, na tela de administração. */
  const EXPORTACAO_ATIVA = true;

  return async function exportacoes(request: Request): Promise<Response> {
    if (!EXPORTACAO_ATIVA) return falha('servico_indisponivel');
    try {
      dependencias ??= configurar(ambiente);
      entrada ??= criarEntradaExportacaoNativa(dependencias);
    } catch {
      return falha('configuracao_indisponivel');
    }
    if (
      !(await servicoAtivo(
        dependencias.pool,
        'ffcm.exportacao.ativa',
        ambiente.FFCM_EXPORTACAO_ATIVA === 'true',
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
