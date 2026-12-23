import { z } from 'zod';

const instante = z.iso.datetime({ offset: true });
const periodo = { inicio: instante, fim: instante };
const comprovante = z.string().min(1).max(4096);

export const pedidoImportacaoAgendaSchema = z.discriminatedUnion('acao', [
  z.strictObject({ acao: z.literal('listar'), ...periodo }),
  z.strictObject({ acao: z.literal('previa'), ...periodo }),
  z.strictObject({ acao: z.literal('conferir'), id: z.uuid() }),
  z.strictObject({ acao: z.literal('aceitar'), comprovante }),
  z.strictObject({ acao: z.literal('desconectar') }),
  z.strictObject({ acao: z.literal('retirar'), id: z.uuid() }),
]);

const evento = { titulo: z.string().min(1).max(200), ...periodo };
export const listaImportacaoAgendaSchema = z.strictObject({
  disponivel: z.boolean().default(false),
  conectada: z.boolean(),
  itens: z.array(
    z.strictObject({
      id: z.uuid(),
      ...evento,
      atualizadoEm: instante,
      conferivel: z.boolean().nullable(),
    }),
  ),
});
export const previaImportacaoAgendaSchema = z.strictObject({
  itens: z.array(z.strictObject({ ...evento, comprovante })),
});
export const conferenciaImportacaoAgendaSchema = z.discriminatedUnion('estado', [
  z.strictObject({ estado: z.enum(['igual', 'indisponivel']) }),
  z.strictObject({ estado: z.literal('cancelar'), comprovante }),
  z.strictObject({ estado: z.literal('atualizar'), ...evento, comprovante }),
]);
export const respostaImportacaoAgendaSchema = z.union([
  listaImportacaoAgendaSchema,
  previaImportacaoAgendaSchema,
  conferenciaImportacaoAgendaSchema,
  z.strictObject({ ok: z.literal(true) }),
]);

export type PedidoImportacaoAgenda = z.infer<typeof pedidoImportacaoAgendaSchema>;
