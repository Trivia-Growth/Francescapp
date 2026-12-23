import { z } from 'zod';
import { uuidSchema } from './comum.ts';
import { criarConviteFamiliarSchema } from './identidade.ts';

export const caminhoPedidos = '/api/familiar/pacientes/:paciente_id/pedidos-acesso';
export const caminhoFila = '/api/pacientes/:paciente_id/pedidos-acesso';
export const pedidoSchema = criarConviteFamiliarSchema.pick({ email: true }).strict();
export const decisaoSchema = z.strictObject({
  acao: z.enum(['aprovar', 'recusar']),
  recibo_id: uuidSchema,
});
export type Decisao = z.output<typeof decisaoSchema>;
export type Comando = Decisao | { acao: 'pedir'; email: string } | { acao: 'recibos' | 'fila' };
const criado_em = z.string().datetime({ offset: true });
export const recibosSchema = z.strictObject({
  itens: z
    .array(
      z.strictObject({
        id: uuidSchema,
        criado_em,
        estado: z.enum(['pendente', 'aprovado', 'recusado']),
      }),
    )
    .max(25),
});
export const filaSchema = z.strictObject({
  itens: z.array(pedidoSchema.extend({ recibo_id: uuidSchema, criado_em })).max(25),
});
