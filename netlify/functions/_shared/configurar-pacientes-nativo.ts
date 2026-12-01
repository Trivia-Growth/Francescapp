import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import { comporPacientesNativo } from './compor-pacientes-nativo.ts';
import { configurarDependenciasNativas } from './configurar-dependencias-nativas.ts';

/** Preparação server-only; criar pool não abre conexão nem comprova privilégios. */
export function configurarPacientesNativo(
  fonte: FonteDeConfiguracao,
  /** Dependências já preparadas pela function, para compartilhar o mesmo pool: dois pools
   * na mesma instância eram dois handshakes TLS ao Supavisor no frio. */
  dependencias: ReturnType<typeof configurarDependenciasNativas> = configurarDependenciasNativas(
    fonte,
  ),
) {
  return {
    executar: (request: Request, rota: Parameters<typeof comporPacientesNativo>[1]) =>
      comporPacientesNativo(request, rota, dependencias),
    encerrar: () => dependencias.pool.end(),
  };
}
