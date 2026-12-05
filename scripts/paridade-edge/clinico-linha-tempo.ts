import { loteClinico } from './clinico-casos.ts';
export const lote = loteClinico({
  funcao: 'linha-tempo',
  familia: 200,
  recursos: ['linha-tempo'],
});
