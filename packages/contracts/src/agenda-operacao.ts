import { z } from 'zod';
import { uuidSchema } from './comum.ts';

const instante = z.iso.datetime({ offset: true });
export const caminhoAgendaOperacao = '/api/agenda';
export const filtrosAgendaOperacaoSchema = z
  .object({
    inicio: instante,
    fim: instante,
    paciente_id: uuidSchema.optional(),
    profissional_id: uuidSchema.optional(),
  })
  .strict()
  .refine(({ inicio, fim }) => {
    const duracao = Date.parse(fim) - Date.parse(inicio);
    return duracao > 0 && duracao <= 169 * 60 * 60 * 1000;
  });

export const itemAgendaOperacaoSchema = z.object({
  id: uuidSchema,
  paciente_id: uuidSchema,
  profissional_id: uuidSchema,
  inicio: instante,
  fim: instante.nullable(),
  observado_em: instante.nullable(),
  tipo: z.enum(['previsto', 'aberto', 'encerrado']),
  passagem_pendente: z.literal(true).optional(),
});

export const agendaOperacaoSchema = z
  .array(
    itemAgendaOperacaoSchema
      .extend({
        paciente_nome: z.string().min(1),
        profissional_nome: z.string().min(1).nullable(),
      })
      .strict(),
  )
  .max(500);

export type FiltrosAgendaOperacao = z.infer<typeof filtrosAgendaOperacaoSchema>;
export type ItemAgendaOperacao = z.infer<typeof agendaOperacaoSchema>[number];

/** Diagnóstico agregado da conexão institucional. Nenhum identificador de caso ou profissional. */
export const estadoAgendaEspelhoSchema = z
  .object({
    conectada: z.boolean(),
    pendentes: z.number().int().nonnegative(),
    mais_antiga_em: z.iso.datetime({ offset: true }).nullable(),
    resultados: z.record(z.string(), z.number().int().nonnegative()),
    despacho: z
      .enum([
        'aguardando_edge',
        'ok',
        'falhas_na_fila',
        'refresh_falhou',
        'edge_falhou',
        'cron_sem_configuracao',
        'cron_falhou',
        'transporte_falhou',
        'sem_credencial',
      ])
      .nullable(),
    despacho_em: z.iso.datetime({ offset: true }).nullable(),
  })
  .strict();
export type EstadoAgendaEspelho = z.infer<typeof estadoAgendaEspelhoSchema>;
