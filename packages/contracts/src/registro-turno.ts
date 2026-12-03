import { z } from 'zod';
import { uuidSchema } from './comum.ts';

export const caminhoRegistroTurno = '/api/pacientes/:paciente_id/turnos/:turno_id/registro';
export const caminhoUltimoTurnoCompartilhado =
  '/api/pacientes/:paciente_id/ultimo-turno-compartilhado';

export const atividadesTurno = {
  reuniao_com_cliente: 'Reunião com o cliente',
  atendimento: 'Atendimento',
  acompanhamento_domiciliar: 'Acompanhamento domiciliar',
  atendimento_individual: 'Atendimento individual',
  analise_documentos_minuta: 'Análise de documentos e minuta',
  reuniao_interna: 'Reunião interna',
} as const;

export const limiteDescricaoTurno = 1600;
const camposRegistro = z
  .object({
    tipo_atividade: z.enum(Object.keys(atividadesTurno) as (keyof typeof atividadesTurno)[]),
    descricao: z.string().trim().min(1).max(limiteDescricaoTurno),
    compartilhar_com_familia: z.boolean(),
  })
  .strict();
export const versaoRegistroTurnoSchema = z.number().int().min(1).max(2147483647);
export const registroTurnoSchema = camposRegistro.extend({ versao: versaoRegistroTurnoSchema });
export const salvarRegistroTurnoSchema = camposRegistro.extend({
  comando_id: uuidSchema,
  versao_esperada: z.number().int().min(0).max(2147483646),
});
export type RegistroTurno = z.infer<typeof registroTurnoSchema>;
export type SalvarRegistroTurno = z.infer<typeof salvarRegistroTurnoSchema>;
