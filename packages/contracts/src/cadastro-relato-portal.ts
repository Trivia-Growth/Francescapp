import { z } from 'zod';
import { uuidSchema } from './comum.ts';

export const limiteTextoCadastroPortal = 1000;
const textoRascunho = z.string().max(limiteTextoCadastroPortal);
export const textoRelatoPortalSchema = textoRascunho.refine((texto) => texto.trim().length > 0);

export const versaoRascunhoCadastroPortalSchema = z.number().int().min(1).max(2_147_483_647);
const revisaoRascunho = z
  .object({ id: uuidSchema, versao: versaoRascunhoCadastroPortalSchema })
  .strict();

export const comandoCadastroRelatoPortalSchema = z.discriminatedUnion('acao', [
  z
    .object({
      acao: z.literal('salvar'),
      revisao: revisaoRascunho.nullable(),
      texto: textoRascunho,
      comando_id: uuidSchema,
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
/** Sondagem da Edge antes de montar qualquer interface da 2A (Portal e painel do CM): 404 com
 * a entrada desligada, `{ disponivel: true }` com ela ligada, sem sessão nem I/O. Fora de
 * `/api/anamnese`, que a família nunca toca; o rewrite exato reusa a assinatura do prefixo
 * familiar (nenhuma variável nova). */
export const caminhoDisponibilidadeRelatoPortal = '/api/familiar/cadastro-relato/disponibilidade';
export const disponibilidadeRelatoPortalSchema = z.object({ disponivel: z.literal(true) }).strict();

// A composição HTTP encaminha a chave criada pela tela, inclusive em retries.
export const comandoCadastroRelatoPortalHttpSchema = comandoCadastroRelatoPortalSchema;

const baseAadCadastroPortal = z
  .object({
    paciente_id: uuidSchema,
    autor_id: uuidSchema,
    registro_id: uuidSchema,
    vinculo_id: uuidSchema,
    campo: z.literal('conteudo'),
    formato: z.literal(1),
  })
  .strict();

export const aadCadastroRelatoPortalSchema = z.discriminatedUnion('tabela', [
  baseAadCadastroPortal.extend({
    tabela: z.literal('cadastro.cadastro_relato_portal_rascunho'),
    versao: versaoRascunhoCadastroPortalSchema,
  }),
  baseAadCadastroPortal.extend({
    tabela: z.literal('cadastro.cadastro_relato_portal_original'),
    versao: z.literal(1),
    rascunho_versao: versaoRascunhoCadastroPortalSchema,
  }),
]);

export type AadCadastroRelatoPortal = z.output<typeof aadCadastroRelatoPortalSchema>;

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
