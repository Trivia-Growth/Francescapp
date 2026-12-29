import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import { conviteLinkAtivo } from './auth-nativo/link-convite-familiar.ts';
import { pedidosFamiliaresAtivos } from './configuracao-servidor.ts';
import { comporPacientesNativo } from './compor-pacientes-nativo.ts';
import {
  configurarDependenciasNativas,
  type DependenciasNativas,
} from './configurar-dependencias-nativas.ts';

/** Preparação server-only; criar pool não abre conexão nem comprova privilégios. */
export function configurarPacientesNativo(
  fonte: FonteDeConfiguracao,
  /** Dependências já preparadas pela function, para compartilhar o mesmo pool: dois pools
   * na mesma instância eram dois handshakes TLS ao Supavisor no frio. */
  dependencias: DependenciasNativas = configurarDependenciasNativas(fonte),
) {
  const pacientes = {
    ...dependencias,
    pedidosDisponiveis: conviteLinkAtivo(fonte)
      ? () => pedidosFamiliaresAtivos(dependencias.pool)
      : undefined,
  };
  return {
    executar: (request: Request, rota: Parameters<typeof comporPacientesNativo>[1]) =>
      comporPacientesNativo(request, rota, pacientes),
    // O pool da Netlify fecha; a conexão por operação da Edge (D8) não tem o que fechar.
    encerrar: async () => {
      const conexao = dependencias.pool;
      if ('end' in conexao && typeof conexao.end === 'function') await conexao.end();
    },
  };
}
