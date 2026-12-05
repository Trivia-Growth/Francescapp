import { z } from 'zod';
import { uuidSchema } from './comum.ts';

/** J11 · FR-109. Relatório mensal à família, escrito como rascunho e publicado pelo CM. */
export const caminhosRelatorioMensal = {
  lembretes: '/api/relatorios-mensais/lembretes',
  familia: '/api/relatorios-mensais/:paciente_id/familia',
  equipe: '/api/relatorios-mensais/:paciente_id',
} as const;

export const LIMITE_TEXTO_RELATORIO = 6000;

const competencia = z.iso.date().refine((valor) => valor.endsWith('-01'), 'Primeiro dia do mês.');
const versao = z.number().int().min(0).max(2147483646);
const texto = z.string().trim().min(1).max(LIMITE_TEXTO_RELATORIO);
const instante = z.iso.datetime({ offset: true });

export const comandoRelatorioMensalSchema = z.discriminatedUnion('acao', [
  z.object({ acao: z.literal('gerar'), competencia, versao }).strict(),
  z.object({ acao: z.literal('revisar'), competencia, versao, texto }).strict(),
  z.object({ acao: z.literal('publicar'), competencia, versao }).strict(),
]);

export const estadoRelatorioSchema = z.enum(['rascunho', 'revisado', 'publicado']);

export const relatorioMensalEquipeSchema = z
  .object({
    relatorio_id: uuidSchema,
    competencia: z.iso.date(),
    versao: z.number().int().positive(),
    estado: estadoRelatorioSchema,
    origem: z.enum(['ia', 'compilacao']),
    modelo: z.string().max(160).nullable(),
    itens: z.number().int().min(0).nullable(),
    atualizado_em: instante,
    texto: z.string().max(LIMITE_TEXTO_RELATORIO),
  })
  .strict();

export const listaRelatorioMensalSchema = z
  .object({
    pode_gerar: z.boolean(),
    competencia_atual: z.iso.date(),
    relatorios: relatorioMensalEquipeSchema.array().max(24),
  })
  .strict();

export const relatorioMensalFamiliaSchema = z
  .object({
    relatorio_id: uuidSchema,
    competencia: z.iso.date(),
    publicado_em: instante,
    texto: z.string().max(LIMITE_TEXTO_RELATORIO),
  })
  .strict();

export const gravacaoRelatorioMensalSchema = z
  .object({
    relatorio_id: uuidSchema,
    competencia: z.iso.date(),
    versao: z.number().int().positive(),
    estado: estadoRelatorioSchema,
  })
  .strict();

/** Seu dia e Meus casos do CM: o relatório do mês anterior pronto para gerar ou a publicar. */
export const lembreteRelatorioMensalSchema = z
  .object({
    paciente_id: uuidSchema,
    nome: z.string().min(1).max(200),
    competencia: z.iso.date(),
    estado: z.enum(['rascunho', 'revisado']).nullable(),
  })
  .strict();

export type LembreteRelatorioMensal = z.infer<typeof lembreteRelatorioMensalSchema>;
export type ComandoRelatorioMensal = z.infer<typeof comandoRelatorioMensalSchema>;
export type RelatorioMensalEquipe = z.infer<typeof relatorioMensalEquipeSchema>;
export type ListaRelatorioMensal = z.infer<typeof listaRelatorioMensalSchema>;
export type RelatorioMensalFamilia = z.infer<typeof relatorioMensalFamiliaSchema>;
