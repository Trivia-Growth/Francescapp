import { z } from 'zod';
import { uuidSchema } from './comum.ts';

export const caminhoBuscaGlobal = '/api/busca';
export const tipoBuscaSchema = z.enum(['caso', 'pessoa', 'documento', 'compromisso']);
export const consultaBuscaSchema = z.strictObject({
  q: z.string().trim().min(2).max(100),
  tipo: tipoBuscaSchema.optional(),
});

export const limiteResultadosBusca = 6;
const identificador = z.string().min(1).max(64);
const resultadoBase = z.strictObject({
  paciente_id: uuidSchema,
  id: identificador,
  rotulo: z.string().min(1).max(300),
});

export const resultadoBuscaSchema = z.discriminatedUnion('tipo', [
  resultadoBase.extend({
    tipo: z.enum(['caso', 'pessoa', 'documento']),
    secao: z.enum(['visao', 'dados', 'rede', 'equipe', 'documentos']),
  }),
  resultadoBase.extend({
    tipo: z.literal('compromisso'),
    id: uuidSchema,
    dia: z.iso.date(),
  }),
]);

export const respostaBuscaSchema = z.strictObject({
  itens: resultadoBuscaSchema.array().max(limiteResultadosBusca * tipoBuscaSchema.options.length),
  parcial: tipoBuscaSchema.array().max(tipoBuscaSchema.options.length),
  compromissosDisponiveis: z.boolean(),
});

export type TipoBusca = z.infer<typeof tipoBuscaSchema>;
export type ConsultaBusca = z.infer<typeof consultaBuscaSchema>;
export type RespostaBusca = z.infer<typeof respostaBuscaSchema>;

export function normalizarTermoBusca(texto: string): string {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR').trim();
}
