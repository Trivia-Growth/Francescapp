import type { ConexaoCofrePostgres } from '../../../supabase/functions/_shared/cofre-vault-postgres.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import { servicoAtivo } from './configuracao-servidor.ts';

export function anamneseAtiva(pool: ConexaoCofrePostgres, fonte: FonteDeConfiguracao) {
  return servicoAtivo(pool, 'ffcm.anamnese.ativa', fonte.FFCM_ANAMNESE_ATIVADA === 'true');
}
