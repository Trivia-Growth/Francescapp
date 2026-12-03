import { loteClinico } from './clinico-casos.ts';

export const lote = loteClinico({
  funcao: 'saude',
  recursos: ['saude'],
  disponibilidade: '/api/saude/disponibilidade',
});
