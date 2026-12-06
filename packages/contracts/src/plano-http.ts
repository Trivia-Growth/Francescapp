import { z } from 'zod';
import { cursorSchema, uuidSchema } from './comum.ts';
import {
  conteudoPlanoSchema,
  aprovacaoObjetivoPlanoSchema,
  objetivoSchema,
  motivoPlanoSchema,
  visibilidadeObjetivoSchema,
} from './plano-cuidado.ts';
import {
  consultaBarreiraPlanoResultadoSchema,
  estadoReservaPlanoSchema,
  estadoEncerramentoPlanoSchema,
  estadoReconhecimentoPlanoSchema,
} from './barreira-plano.ts';

const epoca = z.number().int().positive().safe();
/** Objetivo do plano como a rota o devolve (também a tela da ficha). */
export const registroObjetivoPlanoSchema = conteudoPlanoSchema
  .extend({
    registro_id: uuidSchema.optional(),
    aprovacoes: z.array(aprovacaoObjetivoPlanoSchema).optional(),
    objetivo_id: uuidSchema,
    versao: z.number().int().positive().max(2147483647),
    visibilidade: visibilidadeObjetivoSchema,
  })
  .strict();
const paginacao = z
  .object({
    cursor: cursorSchema.optional(),
    limite: z.coerce.number().int().min(1).max(20).default(20),
  })
  .strict();
const pagina = z
  .object({
    itens: z.array(registroObjetivoPlanoSchema).max(20),
    proximo_cursor: cursorSchema.nullable(),
  })
  .strict();
const vazio = z.object({}).strict();
/** Contrato preparado, sem registrar rota pública. */
export const planoHttp = {
  consultar: {
    metodo: 'GET',
    caminho: '/api/pacientes/:paciente_id/plano',
    entrada: paginacao,
    saida: pagina,
  },
  historico: {
    metodo: 'GET',
    caminho: '/api/pacientes/:paciente_id/plano/:objetivo_id/historico',
    entrada: paginacao,
    saida: pagina,
  },
  criar: {
    metodo: 'POST',
    caminho: '/api/pacientes/:paciente_id/plano',
    entrada: z
      .object({
        objetivo_id: uuidSchema,
        objetivo: objetivoSchema,
        visibilidade: visibilidadeObjetivoSchema,
        reserva_id: uuidSchema,
        geracao_reserva: epoca,
      })
      .strict(),
    saida: registroObjetivoPlanoSchema,
  },
  revisar: {
    metodo: 'PATCH',
    caminho: '/api/pacientes/:paciente_id/plano/:objetivo_id',
    entrada: z
      .object({
        versao_esperada: z.number().int().positive().max(2147483646),
        objetivo: objetivoSchema,
        motivo: motivoPlanoSchema,
        visibilidade: visibilidadeObjetivoSchema,
      })
      .strict(),
    saida: registroObjetivoPlanoSchema,
  },
  consultarReserva: {
    metodo: 'POST',
    caminho: '/api/plano/reserva/consultar',
    entrada: vazio,
    saida: consultaBarreiraPlanoResultadoSchema,
  },
  reservar: {
    metodo: 'POST',
    caminho: '/api/plano/reserva',
    entrada: z.object({ epoca, reserva_id: uuidSchema, paciente_id: uuidSchema }).strict(),
    saida: z.object({ estado: estadoReservaPlanoSchema }).strict(),
  },
  encerrar: {
    metodo: 'POST',
    caminho: '/api/plano/reserva/encerrar',
    entrada: z
      .object({ epoca, reserva_id: uuidSchema.nullable(), comando_id: uuidSchema })
      .strict(),
    saida: z.object({ estado: estadoEncerramentoPlanoSchema }).strict(),
  },
  reconhecer: {
    metodo: 'POST',
    caminho: '/api/plano/reserva/reconhecer',
    entrada: z.object({ comando_id: uuidSchema }).strict(),
    saida: z.object({ estado: estadoReconhecimentoPlanoSchema }).strict(),
  },
} as const;
