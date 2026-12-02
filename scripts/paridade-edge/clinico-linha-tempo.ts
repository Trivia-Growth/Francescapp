import { loteClinico } from './clinico-casos.ts';

export const lote = loteClinico({
  funcao: 'linha-tempo',
  outroCaso: 403,
  familia: 200,
  recursos: ['linha-tempo'],
});
