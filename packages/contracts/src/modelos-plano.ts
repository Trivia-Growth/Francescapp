import { z } from 'zod';
import { uuidSchema } from './comum.ts';

export const caminhosModelosPlano = {
  biblioteca: '/api/modelos-plano',
  rascunho: '/api/modelos-plano/rascunho/:paciente_id',
} as const;

const texto = (limite: number) => z.string().trim().min(1).max(limite);
const versao = z.number().int().positive().max(2147483646);

export const objetivoSugeridoSchema = z.strictObject({
  descricao: texto(300),
  area: texto(100),
  indicador: texto(500).optional(),
  /** Antiga "Linha de base sugerida" (decisão do dono, 07/12/2026; migration 20261215400000). */
  situacaoInicial: texto(500).optional(),
  medida: z.strictObject({ resultadoEsperado: texto(500) }).optional(),
});

const tarefaSugeridaSchema = z.strictObject({ descricao: texto(300) });

export const conteudoModeloPlanoSchema = z.strictObject({
  nome: texto(100),
  objetivos: objetivoSugeridoSchema.array().min(1).max(5),
  tarefas: tarefaSugeridaSchema.array().min(1).max(5),
  revisado: z.boolean(),
});

// Reserva espaço para os demais campos do comando no limite de 8 KiB da rota.
export const conteudoModeloPlanoParaGravarSchema = conteudoModeloPlanoSchema.refine(
  (modelo) => new TextEncoder().encode(JSON.stringify(modelo)).length <= 7900,
);

export const modeloPlanoSchema = conteudoModeloPlanoSchema.extend({
  id: uuidSchema,
  versao,
  arquivado: z.boolean(),
});

export const comandoModeloPlanoSchema = z.discriminatedUnion('acao', [
  z.strictObject({
    acao: z.literal('criar'),
    id: uuidSchema,
    modelo: conteudoModeloPlanoParaGravarSchema,
  }),
  z.strictObject({
    acao: z.literal('editar'),
    id: uuidSchema,
    versao,
    modelo: conteudoModeloPlanoParaGravarSchema,
  }),
  z.strictObject({ acao: z.literal('arquivar'), id: uuidSchema, versao }),
]);

export const selecionarModeloPlanoSchema = z.strictObject({ id: uuidSchema, versao });
export type ModeloPlano = z.infer<typeof modeloPlanoSchema>;
export type ConteudoModeloPlano = z.infer<typeof conteudoModeloPlanoSchema>;
export type ComandoModeloPlano = z.infer<typeof comandoModeloPlanoSchema>;
export type ObjetivoSugerido = z.infer<typeof objetivoSugeridoSchema>;
