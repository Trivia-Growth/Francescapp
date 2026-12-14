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

export const caminhoCadastroRelatoPortal = '/api/familiar/pacientes/:paciente_id/cadastro-relato';
export const caminhoOriginalRelatoPortal =
  '/api/anamnese/pacientes/:paciente_id/relatos-portal/:relato_id';

export const comandoCadastroRelatoPortalHttpSchema = z.discriminatedUnion('acao', [
  comandoCadastroRelatoPortalSchema.options[0].extend({ comando_id: uuidSchema }),
  comandoCadastroRelatoPortalSchema.options[1],
]);

export const referenciaRelatoPortalSchema = z
  .object({ origem: z.literal('portal'), id: uuidSchema, versao: z.literal(1) })
  .strict();

export const originalRelatoPortalSchema = referenciaRelatoPortalSchema
  .extend({
    paciente_id: uuidSchema,
    autor_id: uuidSchema,
    recebido_em: z.iso.datetime({ offset: true }),
    texto: textoRelatoPortalSchema,
  })
  .strict();
