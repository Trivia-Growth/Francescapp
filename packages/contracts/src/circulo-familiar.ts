import { z } from 'zod';
import { nomePreferenciaFamiliaSchema } from './cadastro-familia.ts';
import { uuidSchema } from './comum.ts';

export const caminhoCirculo = '/api/familiar/pacientes/:paciente_id/circulo';
export const caminhoCirculoEquipe = '/api/pacientes/:paciente_id/circulo';
export const relacaoSchema = z
  .object({
    nome: nomePreferenciaFamiliaSchema,
    tipo: z.enum(['escola', 'familiar', 'amigo']),
  })
  .strict();
export type Relacao = z.output<typeof relacaoSchema>;
export const circuloSchema = z.array(relacaoSchema.extend({ id: uuidSchema }));
export const circuloEquipeSchema = z.array(circuloSchema.element.extend({ autor_id: uuidSchema }));
export const aadCirculoSchema = z
  .object({
    tabela: z.literal('cadastro.circulo_familiar'),
    paciente_id: uuidSchema,
    registro_id: uuidSchema,
    autor_id: uuidSchema,
    campo: z.literal('conteudo'),
    formato: z.literal(1),
  })
  .strict();
