import type { z } from 'zod';
import type { etapaCasoSchema } from '../packages/contracts/src/etapas-caso.js';
export const rotulosEtapa: Record<z.infer<typeof etapaCasoSchema>, string> = {
  diagnostico: 'Diagnóstico',
  planejamento: 'Planejamento',
  implementacao: 'Implementação',
  coordenacao: 'Coordenação',
  monitoramento: 'Monitoramento',
};
