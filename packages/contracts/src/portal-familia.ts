import { z } from 'zod';
import { campoCifradoSchema, uuidSchema } from './comum.ts';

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

export const caminhoAcompanhamentoFamilia = '/api/familiar/pacientes/:paciente_id/acompanhamento';
export const caminhoPublicacoesFamilia = '/api/pacientes/:paciente_id/publicacoes-familia';
export const caminhoUltimoTurnoCompartilhado =
  '/api/pacientes/:paciente_id/ultimo-turno-compartilhado';

const fotoWebp = z
  .string()
  .min(24)
  .max(18000)
  .regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/);
const texto = (limite: number) => z.string().trim().min(1).max(limite);
const identidade = z
  .object({
    foto: fotoWebp.nullable(),
    exibir_idade: z.boolean(),
    condicao: texto(80).nullable(),
    modalidade: texto(80).nullable(),
  })
  .strict();
const compromisso = z
  .object({
    titulo: texto(120),
    inicio: instantePortalFamiliaSchema,
    fim: instantePortalFamiliaSchema.nullable(),
    profissional: texto(100).nullable(),
  })
  .strict();
const recado = z.object({ texto: texto(1000) }).strict();
const tipos = z.enum(['identidade', 'compromisso', 'recado']);
const operacao = { id: uuidSchema, visivel: z.boolean().default(false) };
export const gravarPublicacaoFamiliaSchema = z.discriminatedUnion('tipo', [
  z.object({ ...operacao, tipo: z.literal('identidade'), dados: identidade }).strict(),
  z.object({ ...operacao, tipo: z.literal('compromisso'), dados: compromisso }).strict(),
  z.object({ ...operacao, tipo: z.literal('recado'), dados: recado }).strict(),
  z.object({ id: uuidSchema, tipo: z.literal('retirar') }).strict(),
]);
export const publicacaoFamiliaConfirmadaSchema = z.object({ id: uuidSchema }).strict();
export const dadosPublicacaoFamilia = { identidade, compromisso, recado };
const registroCifrado = z
  .object({
    id: uuidSchema,
    revisao_id: uuidSchema,
    tipo: tipos,
    publicado_em: instantePortalFamiliaSchema,
    conteudo: campoCifradoSchema,
  })
  .strict();
export const acompanhamentoFamiliaRpcSchema = z
  .object({
    paciente_id: uuidSchema,
    nascimento: campoCifradoSchema.nullable(),
    publicacoes: z.array(registroCifrado).max(96),
    retorno: z
      .object({
        instante: instantePortalFamiliaSchema,
      })
      .strict()
      .nullable(),
  })
  .strict();

export const acompanhamentoFamiliaSchema = z
  .object({
    paciente_id: uuidSchema,
    identidade: identidade
      .omit({ exibir_idade: true })
      .extend({
        idade: z.number().int().min(0).max(130).nullable(),
      })
      .nullable(),
    compromissos: z.array(compromisso.extend({ id: uuidSchema })).max(60),
    recados: z
      .array(recado.extend({ id: uuidSchema, instante: instantePortalFamiliaSchema }))
      .max(35),
    retorno: acompanhamentoFamiliaRpcSchema.shape.retorno,
  })
  .strict();

export const ultimoTurnoCompartilhadoSchema = z
  .object({
    profissional: texto(300).nullable(),
    instante: instantePortalFamiliaSchema,
    descricao: texto(12000),
  })
  .strict()
  .nullable();

export type AcompanhamentoFamilia = z.output<typeof acompanhamentoFamiliaSchema>;
export type UltimoTurnoCompartilhado = z.output<typeof ultimoTurnoCompartilhadoSchema>;
