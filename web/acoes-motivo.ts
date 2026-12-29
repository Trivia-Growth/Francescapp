import type { MotivoAtencao } from '../packages/contracts/src/central-operacao.js';

export const acoesMotivo: Record<MotivoAtencao, string> = {
  pendencia_vencida: 'Abrir pendências',
  plano_vencido: 'Revisar plano',
  familia_sem_retorno: 'Responder no Diário',
  sem_registro: 'Ver registros',
};
