import { z } from 'zod';
import { uuidSchema } from './comum.ts';

export const areaContatoCoordenacao = 'Coordenação do caso';
export const modeloContatoCoordenacao = 'Contato de coordenação';
export const caminhoContatoCoordenacao = '/api/contatos-coordenacao/:paciente_id';

export const rotulosMeioContato = {
  ligacao: 'Ligação',
  mensagem: 'Mensagem',
  visita: 'Visita',
  reuniao: 'Reunião',
  email: 'E-mail',
  outro: 'Outro',
} as const;

const texto = (limite: number) => z.string().trim().min(1).max(limite);

export const detalhesContatoSchema = z
  .object({
    quando: z.iso.datetime({ offset: true }),
    comQuem: texto(200),
    pessoaRedeId: texto(64).optional(),
    meio: z.enum(['ligacao', 'mensagem', 'visita', 'reuniao', 'email', 'outro']),
    duracaoMinutos: z.number().int().min(1).max(1440).optional(),
  })
  .strict();

export const entradaContatoSchema = detalhesContatoSchema
  .extend({
    resumo: texto(1000),
    proximoPasso: texto(400).optional(),
    tarefa: z
      .object({
        tarefaId: uuidSchema,
        reservaId: uuidSchema,
        geracaoReserva: z.number().int().positive().safe(),
        responsavel: texto(200),
        prazo: z.iso.date(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine((valor) => !valor.tarefa || Boolean(valor.proximoPasso));

export const reciboContatoSchema = z
  .object({
    diario_registro_id: uuidSchema,
    tarefa_id: uuidSchema.nullable(),
  })
  .strict();

export type EntradaContato = z.infer<typeof entradaContatoSchema>;
