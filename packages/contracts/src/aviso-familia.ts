import { z } from 'zod';
import { uuidSchema } from './comum.ts';

export const caminhoAvisosFamilia = '/api/familiar/pacientes/:paciente_id/avisos';

const tipoAvisoFamiliaSchema = z.enum([
  'retorno_relato',
  'documento_publicado',
  'compromisso',
  'plano_revisado',
  'plano_compartilhado',
  'relatorio_mensal',
  'remarcacao_expirada',
]);

export const marcarAvisoFamiliaSchema = z
  .object({
    tipo: tipoAvisoFamiliaSchema,
    origem_id: uuidSchema,
    versao: z.number().int().min(1).max(2_147_483_647),
  })
  .strict();

export const cursorAvisosFamiliaSchema = z
  .object({
    instante: z.iso.datetime({ offset: true }),
    tipo: tipoAvisoFamiliaSchema,
    origem_id: uuidSchema,
  })
  .strict();

export const listaAvisosFamiliaSchema = z
  .object({
    itens: z
      .array(
        marcarAvisoFamiliaSchema.extend({
          instante: z.iso.datetime({ offset: true }),
          lido: z.boolean(),
        }),
      )
      .max(50),
    nao_lidos: z.number().int().nonnegative(),
    proximo_cursor: cursorAvisosFamiliaSchema.nullable(),
  })
  .strict();

export type MarcarAvisoFamilia = z.output<typeof marcarAvisoFamiliaSchema>;
export type ListaAvisosFamilia = z.output<typeof listaAvisosFamiliaSchema>;
export type CursorAvisosFamilia = z.output<typeof cursorAvisosFamiliaSchema>;
