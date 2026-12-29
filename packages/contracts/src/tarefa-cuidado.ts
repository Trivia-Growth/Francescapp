import { z } from 'zod';
import { uuidSchema } from './comum.ts';
import { campoCifradoSchema } from './rpc.ts';

const reserva = { reserva_id: uuidSchema, geracao_reserva: z.number().int().positive().safe() };
const texto = z.string().trim().min(1).max(4000);
export const tarefaCuidadoSchema = z
  .object({
    descricao: texto,
    objetivo_id: uuidSchema.optional(),
    /** Texto das tarefas antigas (antes de 06/12/2026). Tarefas novas não o têm: o responsável
     * é uma conta da equipe, em `tarefa-atribuicao`. */
    responsavel: texto.optional(),
    prazo: z.iso.date(),
    prioridade: z.enum(['baixa', 'media', 'alta']),
    estado: z.enum(['pendente', 'em_andamento', 'concluida', 'cancelada']),
    acaoRealizada: texto.optional(),
    justificativa: texto.optional(),
  })
  .strict()
  .refine(
    (tarefa) => tarefa.estado !== 'concluida' || !!tarefa.acaoRealizada || !!tarefa.justificativa,
  );
export type TarefaCuidado = z.infer<typeof tarefaCuidadoSchema>;
export const criacaoTarefaCuidadoSchema = z
  .object({ tarefa_id: uuidSchema, tarefa: tarefaCuidadoSchema, ...reserva })
  .strict();
export const atualizacaoTarefaCuidadoSchema = z
  .object({
    tarefa_id: uuidSchema,
    versao_esperada: z.number().int().positive().max(2147483646),
    ...reserva,
    tarefa: tarefaCuidadoSchema,
  })
  .strict();
export const conteudoTarefaSchema = z
  .object({ tarefa: tarefaCuidadoSchema, ator_usuario_id: uuidSchema, data: z.iso.datetime() })
  .strict();
export const registroTarefaCuidadoSchema = conteudoTarefaSchema
  .extend({ tarefa_id: uuidSchema, versao: z.number().int().positive().max(2147483647) })
  .strict();
export type RegistroTarefaCuidado = z.infer<typeof registroTarefaCuidadoSchema>;
const registro = z
  .object({
    registro_id: uuidSchema,
    tarefa_id: uuidSchema,
    paciente_id: uuidSchema,
    versao: z.number().int().positive().max(2147483647),
    conteudo: campoCifradoSchema,
  })
  .strict();
export const respostaTarefaPrivadaSchema = z.discriminatedUnion('ok', [
  z
    .object({
      ok: z.literal(true),
      dados: z.union([registro, z.array(registro)]),
      request_id: uuidSchema,
    })
    .strict(),
  z
    .object({
      ok: z.literal(false),
      erro: z
        .object({ codigo: z.enum(['sem_permissao', 'conflito', 'conflito_idempotencia']) })
        .strict(),
      request_id: uuidSchema,
    })
    .strict(),
]);
