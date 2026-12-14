import { z } from 'zod';
import { uuidSchema } from './comum.ts';

export const limiteTextoCadastroPortal = 1000;
const textoRascunho = z.string().max(limiteTextoCadastroPortal);
export const textoRelatoPortalSchema = textoRascunho.refine((texto) => texto.trim().length > 0);

const revisaoRascunho = z
  .object({ id: uuidSchema, versao: z.number().int().min(1).max(2_147_483_647) })
  .strict();

export const comandoCadastroRelatoPortalSchema = z.discriminatedUnion('acao', [
  z
    .object({
      acao: z.literal('salvar'),
      revisao: revisaoRascunho.nullable(),
      texto: textoRascunho,
    })
    .strict(),
  z.object({ acao: z.literal('enviar'), revisao: revisaoRascunho }).strict(),
]);

export const andamentoCadastroRelatoPortalSchema = z.discriminatedUnion('estado', [
  z.object({ estado: z.literal('inicial'), paciente_id: uuidSchema }).strict(),
  z
    .object({
      estado: z.literal('rascunho'),
      paciente_id: uuidSchema,
      revisao: revisaoRascunho,
      texto: textoRascunho,
    })
    .strict(),
  z
    .object({
      estado: z.literal('enviado'),
      paciente_id: uuidSchema,
      recibo: z.object({ id: uuidSchema, recebido_em: z.iso.datetime({ offset: true }) }).strict(),
    })
    .strict(),
]);

export type ComandoCadastroRelatoPortal = z.output<typeof comandoCadastroRelatoPortalSchema>;
export type AndamentoCadastroRelatoPortal = z.output<typeof andamentoCadastroRelatoPortalSchema>;
