import { z } from 'zod';
import { filtrosCarteiraSchema, pacienteListaSchema } from './cadastro.ts';
import { cursorSchema, paginaSchema } from './comum.ts';
import { estadoSinalSchema } from './pendencia.ts';

export const caminhoListaCasos = '/api/pacientes/casos';

export const consultaListaCasosSchema = z.strictObject({
  limite: z.number().int().min(1).max(20).default(20),
  cursor: cursorSchema.optional(),
  busca: z.string().trim().min(1).max(120).optional(),
  filtros: filtrosCarteiraSchema.extend({ motivo: estadoSinalSchema.optional() }).optional(),
});

/** Campo ausente: fonte ou modo não disponível. Campo nulo: fonte sem registro elegível. */
export const itemListaCasosSchema = pacienteListaSchema.extend({
  codigo: z
    .string()
    .regex(/^CASO-[0-9]{4,19}$/)
    .optional(),
  responsavel_nome: z.string().min(1).max(254).nullable().optional(),
  proxima_acao: z
    .strictObject({
      tipo: z.enum(['tarefa', 'revisao_objetivo', 'compromisso']),
      data: z.iso.date(),
    })
    .nullable()
    .optional(),
  proxima_acao_estado: z.literal('indisponivel').optional(),
  ultimo_contato: z
    .strictObject({
      tipo: z.enum(['diario', 'turno', 'compromisso']),
      em: z.iso.datetime({ offset: true }),
    })
    .nullable()
    .optional(),
  prazo: z.iso.date().nullable().optional(),
  etapa: z
    .enum(['diagnostico', 'planejamento', 'implementacao', 'coordenacao', 'monitoramento'])
    .nullable()
    .optional(),
});
export const paginaListaCasosSchema = paginaSchema(itemListaCasosSchema);
export type ItemListaCasos = z.output<typeof itemListaCasosSchema>;
