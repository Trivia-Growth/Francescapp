import { z } from 'zod';
import { uuidSchema } from './comum.ts';

export const caminhoPortalFamilia = '/api/familiar/pacientes/:paciente_id/portal';

const tipo = z.enum(['orientacao', 'documento', 'diario']);
export const instantePortalFamiliaSchema = z.iso.datetime({ offset: true });
export const cursorPortalFamiliaSchema = z
  .object({
    corte: instantePortalFamiliaSchema,
    instante: instantePortalFamiliaSchema,
    tipo,
    id: uuidSchema,
    mac: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict();

const publicacao = z
  .object({ tipo, id: uuidSchema, publicado_em: instantePortalFamiliaSchema, novo: z.boolean() })
  .strict();

const feed = z
  .object({
    paciente_id: uuidSchema,
    itens: z.array(publicacao).max(20),
    corte: instantePortalFamiliaSchema,
    equipe: z.tuple([]),
  })
  .strict();

export const feedPortalFamiliaRpcSchema = feed.extend({
  proximo_cursor: cursorPortalFamiliaSchema.nullable(),
});
export const feedPortalFamiliaSchema = feed.extend({
  proximo_cursor: z.string().min(1).max(400).nullable(),
});
export const marcaPortalFamiliaSchema = z
  .object({ paciente_id: uuidSchema, visto_ate: instantePortalFamiliaSchema })
  .strict();
export const erroPortalFamiliaRpcSchema = z
  .object({
    erro: z
      .object({
        codigo: z.enum(['nao_autenticado', 'sem_permissao', 'nao_encontrado', 'entrada_invalida']),
      })
      .strict(),
  })
  .strict();

export type FeedPortalFamilia = z.output<typeof feedPortalFamiliaSchema>;
