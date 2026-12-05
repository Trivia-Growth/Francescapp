import { z } from 'zod';

export const caminhoTour = '/api/tour';

/** O servidor escolhe o tour da pessoa: perfil da conta e, no perfil profissional, a
 * responsabilidade vigente por caso (Case Manager). O cliente nunca informa qual é. */
export const tourSchema = z.enum([
  'administrador',
  'case_manager',
  'profissional',
  'financeiro',
  'familia',
]);

export const marcarTourSchema = z.object({ acao: z.enum(['concluir', 'pular']) }).strict();

export const estadoTourSchema = z
  .object({
    ativo: z.boolean(),
    tour: tourSchema,
    estado: z.enum(['concluido', 'pulado']).nullable(),
  })
  .strict();

export type Tour = z.output<typeof tourSchema>;
export type MarcarTour = z.output<typeof marcarTourSchema>;
export type EstadoTour = z.output<typeof estadoTourSchema>;
