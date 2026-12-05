import { z } from 'zod';
import { uuidSchema } from './comum.ts';

export const caminhosRevisaoPlano = {
  plano: '/api/revisoes-plano/:paciente_id',
  lembretes: '/api/revisoes-plano/lembretes',
} as const;

const estadoLembrete = z.enum(['proxima', 'vencida']);
export const revisaoPlanoSchema = z
  .object({
    intervalo_dias: z.number().int().min(1).max(36500),
    cadencia_versao: z.number().int().nonnegative(),
    revisao_versao: z.number().int().nonnegative(),
    ultima_revisao: z.iso.date().nullable(),
    proxima_revisao: z.iso.date(),
    estado: z.enum(['em_dia', ...estadoLembrete.options]),
    pode_ajustar: z.boolean(),
    pode_registrar: z.boolean(),
  })
  .strict();

const versao = z.number().int().min(0).max(2147483646);
export const comandoRevisaoPlanoSchema = z.discriminatedUnion('acao', [
  z.object({ acao: z.literal('registrar'), versao }).strict(),
  z
    .object({
      acao: z.literal('ajustar'),
      versao,
      intervalo_dias: z.number().int().min(1).max(36500),
    })
    .strict(),
]);

export const lembreteRevisaoPlanoSchema = z
  .object({
    paciente_id: uuidSchema,
    nome: z.string().min(1).max(200),
    proxima_revisao: z.iso.date(),
    estado: estadoLembrete,
  })
  .strict();

export type RevisaoPlano = z.infer<typeof revisaoPlanoSchema>;
export type ComandoRevisaoPlano = z.infer<typeof comandoRevisaoPlanoSchema>;
export type LembreteRevisaoPlano = z.infer<typeof lembreteRevisaoPlanoSchema>;
