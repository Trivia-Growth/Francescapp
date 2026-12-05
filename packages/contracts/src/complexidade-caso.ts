import { z } from 'zod';

export const caminhoComplexidadeCaso = '/api/complexidade-caso/:paciente_id';

export const nivelComplexidadeSchema = z.enum(['baixa', 'moderada', 'intensiva']);
export const rotulosComplexidade = {
  baixa: 'Baixa',
  moderada: 'Moderada',
  intensiva: 'Intensiva',
} as const;
const versao = z.number().int().min(0).max(2_147_483_647);
const justificativa = z.string().trim().min(1).max(800);

export const classificarComplexidadeSchema = z
  .object({
    versao: versao.max(2_147_483_646),
    nivel: nivelComplexidadeSchema,
    justificativa,
  })
  .strict();

export const complexidadeCasoSchema = z
  .object({
    versao,
    nivel: nivelComplexidadeSchema.nullable(),
    justificativa: justificativa.nullable(),
    registrada_em: z.iso.datetime({ offset: true }).nullable(),
    editavel: z.boolean(),
  })
  .strict();

export type ComplexidadeCaso = z.infer<typeof complexidadeCasoSchema>;
export type ClassificarComplexidade = z.infer<typeof classificarComplexidadeSchema>;
