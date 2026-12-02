import { loteClinico } from './clinico-casos.ts';

export const lote = loteClinico({
  funcao: 'anamnese',
  outroCaso: 403,
  recursos: ['anamnese', 'anamnese/historico'],
  disponibilidade: '/api/anamnese/historico/disponibilidade',
});
