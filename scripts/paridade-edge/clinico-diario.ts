import { loteClinico } from './clinico-casos.ts';

export const lote = loteClinico({
  funcao: 'diario',
  familia: 200,
  recursos: ['diario'],
  disponibilidade: '/api/diario/disponibilidade',
});
