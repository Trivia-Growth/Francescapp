import { z } from 'zod';
import { uuidSchema } from './comum.ts';
import { competenciaSchema } from './financeiro-receita.ts';
import {
  envioComprovanteSchema,
  MIMES_COMPROVANTE,
  TAMANHO_MAXIMO_COMPROVANTE_BYTES,
} from './financeiro.ts';

export const caminhoNotasFiscais = '/api/financeiro/notas-fiscais';
export const tamanhoPaginaNotasFiscais = 50;

const tipoNotaFiscal = z.enum(['nf_familia', 'nf_profissional', 'recibo_profissional']);
const camposNota = {
  numero: z.string().trim().min(1).max(80),
  emitida_em: z.iso.date(),
  valor_centavos: z.number().int().min(1).max(1_000_000_000),
};

const vinculoNota = z.discriminatedUnion('tipo', [
  z
    .object({
      tipo: z.literal('nf_familia'),
      cobranca_id: uuidSchema,
      recebimento_id: uuidSchema.optional(),
    })
    .strict(),
  z
    .object({
      tipo: z.enum(['nf_profissional', 'recibo_profissional']),
      turno_id: uuidSchema,
    })
    .strict(),
]);

export const registrarNotaFiscalSchema = z
  .object({
    ...camposNota,
    vinculo: vinculoNota,
    anexo: envioComprovanteSchema,
  })
  .strict();

export const consultaNotasFiscaisSchema = z
  .object({
    competencia: competenciaSchema,
    ate_data: z.iso.date().optional(),
    ate_id: uuidSchema.optional(),
  })
  .strict()
  .refine(({ ate_data, ate_id }) => Boolean(ate_data) === Boolean(ate_id));

export const notasFiscaisSchema = z
  .array(
    z
      .object({
        ...camposNota,
        id: uuidSchema,
        tipo: tipoNotaFiscal,
        cobranca_id: uuidSchema.nullable(),
        recebimento_id: uuidSchema.nullable(),
        turno_id: uuidSchema.nullable(),
        autor_usuario_id: uuidSchema,
        registrada_em: z.iso.datetime({ offset: true }),
      })
      .strict(),
  )
  .max(tamanhoPaginaNotasFiscais + 1);

export const notaRegistradaSchema = z.object({ id: uuidSchema }).strict();
export const referenciaDriveFiscalSchema = z.string().regex(/^[A-Za-z0-9_-]{1,200}$/);
export const metaAnexoFiscalSchema = z
  .object({
    drive_file_id: referenciaDriveFiscalSchema,
    mime_type: z.enum(MIMES_COMPROVANTE),
    tamanho_bytes: z.number().int().positive().max(TAMANHO_MAXIMO_COMPROVANTE_BYTES),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();

export type RegistrarNotaFiscal = z.infer<typeof registrarNotaFiscalSchema>;
export type ConsultaNotasFiscais = z.infer<typeof consultaNotasFiscaisSchema>;
export type NotaFiscal = z.infer<typeof notasFiscaisSchema>[number];
