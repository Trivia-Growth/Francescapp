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
// Mesmo tamanho da carteira. Mesmo com nomes de 200 unidades UTF-16 e escapes
// JSON (até 6 bytes por unidade), a página fica abaixo de 40 KiB do 1 MiB do cliente.
export const tamanhoPaginaCirculo = 25;
export const consultaCirculoSchema = z.object({ cursor: uuidSchema.optional() }).strict();
const itemSchema = relacaoSchema.extend({ id: uuidSchema });
export const circuloSchema = z
  .object({
    itens: z.array(itemSchema).max(tamanhoPaginaCirculo),
    proximo_cursor: uuidSchema.nullable(),
  })
  .strict();
export const circuloEquipeSchema = circuloSchema.extend({
  itens: z.array(itemSchema.extend({ autor_id: uuidSchema })).max(tamanhoPaginaCirculo),
});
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
