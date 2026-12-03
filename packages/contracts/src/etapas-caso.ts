import { z } from 'zod';
import { uuidSchema } from './comum.ts';

export const etapaCasoSchema = z.enum([
  'diagnostico',
  'planejamento',
  'implementacao',
  'coordenacao',
  'monitoramento',
]);

export const etapaCasoFamiliarSchema = z.object({ etapa: etapaCasoSchema.nullable() }).strict();
const versao = z.number().int().min(0).max(2147483647);
export const etapaCasoEquipeSchema = etapaCasoFamiliarSchema.extend({
  versao,
  pode_alterar: z.boolean(),
  motivos_atencao: z.array(z.string()),
});
export const etapaCasoAtualSchema = z.union([etapaCasoEquipeSchema, etapaCasoFamiliarSchema]);

export const motivoEtapaCasoSchema = z.string().trim().min(1).max(500);
export const registrarEtapaCasoSchema = z
  .object({
    etapa: etapaCasoSchema,
    versao_esperada: versao.max(2147483646),
    motivo: motivoEtapaCasoSchema.optional(),
  })
  .strict();
export const etapaCasoRegistradaSchema = z
  .object({ etapa: etapaCasoSchema, versao: versao.positive() })
  .strict();

export const historicoEtapaCasoEntradaSchema = z
  .object({
    antes_da_versao: z
      .string()
      .regex(/^[1-9]\d{0,9}$/)
      .transform(Number)
      .pipe(versao)
      .optional(),
  })
  .strict();
export const transicaoEtapaCasoSchema = etapaCasoRegistradaSchema.extend({
  id: uuidSchema,
  etapa_anterior: etapaCasoSchema.nullable(),
  ator_usuario_id: uuidSchema,
  criada_em: z.string().datetime({ offset: true }),
  motivo: motivoEtapaCasoSchema.nullable(),
});
export const historicoEtapaCasoSchema = z
  .object({
    itens: transicaoEtapaCasoSchema.array().max(20),
    proxima_versao: versao.positive().nullable(),
  })
  .strict();

export const loteEtapasCasoEntradaSchema = z
  .object({ paciente_ids: uuidSchema.array().min(1).max(100) })
  .strict();
export const loteEtapasCasoSchema = z
  .object({ itens: etapaCasoFamiliarSchema.extend({ paciente_id: uuidSchema }).array().max(100) })
  .strict();

const contagem = z.number().int().nonnegative().safe();
export const distribuicaoEtapasCasoSchema = z
  .object({
    total: contagem,
    sem_etapa: contagem,
    etapas: z.array(z.object({ etapa: etapaCasoSchema, quantidade: contagem }).strict()).length(5),
  })
  .strict()
  .refine(
    ({ etapas, total, sem_etapa }) =>
      etapas.every(({ etapa }, indice) => etapa === etapaCasoSchema.options[indice]) &&
      etapas.reduce((soma, { quantidade }) => soma + quantidade, sem_etapa) === total,
  );

export const andamentoCasoSchema = z
  .object({
    andamento: z
      .object({ concluidos: contagem, total: contagem.positive() })
      .strict()
      .refine(({ concluidos, total }) => concluidos <= total)
      .nullable(),
  })
  .strict();

export const caminhosEtapasCaso = {
  etapa: '/api/casos/:paciente_id/etapa',
  historico: '/api/casos/:paciente_id/etapa/historico',
  andamento: '/api/casos/:paciente_id/andamento',
  lote: '/api/carteira/etapas',
  distribuicao: '/api/carteira/distribuicao-etapas',
} as const;
