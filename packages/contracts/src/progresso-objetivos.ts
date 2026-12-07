import { z } from 'zod';
import { uuidSchema } from './comum.ts';
import { medidaObjetivoSchema, objetivoSchema } from './plano-cuidado.ts';
import { revisaoPlanoSchema } from './revisao-plano.ts';

/** FR-117 (B4). O nível de alcance (escala de −2 a +2) é registrado na revisão do plano (J9). */
export const caminhosProgressoObjetivos = {
  equipe: '/api/progresso-objetivos/:paciente_id',
  familia: '/api/familiar/pacientes/:paciente_id/progresso-objetivos',
} as const;

export const nivelAlcanceSchema = z.number().int().min(-2).max(2);
export type NivelAlcance = z.infer<typeof nivelAlcanceSchema>;

/** Legenda por extenso de cada nível, igual para a equipe e a família. */
export const rotulosNivelAlcance: Readonly<Record<NivelAlcance, string>> = {
  [-2]: 'Muito abaixo do esperado',
  [-1]: 'Abaixo do esperado',
  0: 'No esperado',
  1: 'Acima do esperado',
  2: 'Muito acima do esperado',
} as Record<NivelAlcance, string>;

export const observacaoNivelSchema = z.string().trim().min(1).max(500);

const nivelRegistradoSchema = z
  .object({
    revisao_versao: z.number().int().positive(),
    nivel: nivelAlcanceSchema,
    registrado_em: z.iso.datetime({ offset: true }),
    /** Só para a equipe. */
    autor_usuario_id: uuidSchema.optional(),
    observacao: observacaoNivelSchema.nullable().optional(),
  })
  .strict();

export const objetivoComProgressoSchema = z
  .object({
    objetivo_id: uuidSchema,
    descricao: objetivoSchema.shape.descricao,
    estado: objetivoSchema.shape.estado,
    /** Ponto de partida (inclui a antiga linha de base, juntada na leitura). */
    situacaoInicial: objetivoSchema.shape.situacaoInicial,
    medida: medidaObjetivoSchema.nullable(),
    publico: z.boolean().optional(),
    niveis: nivelRegistradoSchema.array().max(24),
  })
  .strict();

export const progressoObjetivosSchema = z
  .object({ objetivos: objetivoComProgressoSchema.array().max(100) })
  .strict();

export const comandoProgressoObjetivosSchema = z
  .object({
    /** Versão da revisão vigente (J9), a mesma do registro sem níveis. */
    versao: z.number().int().min(0).max(2147483645),
    niveis: z
      .array(
        z
          .object({
            objetivo_id: uuidSchema,
            nivel: nivelAlcanceSchema,
            observacao: observacaoNivelSchema.optional(),
          })
          .strict(),
      )
      .min(1)
      .max(20)
      .refine((itens) => new Set(itens.map((item) => item.objetivo_id)).size === itens.length),
  })
  .strict();

export const registroProgressoObjetivosSchema = z
  .object({ revisao: revisaoPlanoSchema, progresso: progressoObjetivosSchema })
  .strict();

export type ObjetivoComProgresso = z.infer<typeof objetivoComProgressoSchema>;
export type ProgressoObjetivos = z.infer<typeof progressoObjetivosSchema>;
export type ComandoProgressoObjetivos = z.infer<typeof comandoProgressoObjetivosSchema>;
export type RegistroProgressoObjetivos = z.infer<typeof registroProgressoObjetivosSchema>;
