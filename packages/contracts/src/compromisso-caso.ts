import { z } from 'zod';
import { campoCifradoSchema, uuidSchema } from './comum.ts';

/** J5 e J6 (FR-104, FR-105): compromissos do caso nascidos no sistema e remarcação pela família.
 * Domínio exclusivo da agregadora `api` (E12). */
export const caminhosCompromissosCaso = Object.freeze({
  lista: '/api/agenda/compromissos',
  item: '/api/agenda/compromissos/:compromisso_id',
  remarcacoes: '/api/agenda/remarcacoes',
  decisao: '/api/agenda/remarcacoes/:pedido_id',
  pedidoFamilia: '/api/familiar/pacientes/:paciente_id/compromissos/:compromisso_id/remarcacao',
});

const instante = z.iso.datetime({ offset: true });
const texto = (limite: number) => z.string().trim().min(1).max(limite);

export const tiposCompromisso = ['sessao', 'consulta', 'visita', 'reuniao'] as const;
export const modalidadesCompromisso = ['presencial', 'online', 'telefone'] as const;
export const tipoCompromissoSchema = z.enum(tiposCompromisso);
export const modalidadeCompromissoSchema = z.enum(modalidadesCompromisso);
export const audienciaCompromissoSchema = z.enum(['equipe', 'equipe_e_familia']);
export const situacaoCompromissoSchema = z.enum(['previsto', 'cancelado']);

export const rotuloTipoCompromisso: Readonly<Record<TipoCompromisso, string>> = Object.freeze({
  sessao: 'Sessão',
  consulta: 'Consulta',
  visita: 'Visita',
  reuniao: 'Reunião',
});
export const rotuloModalidadeCompromisso: Readonly<Record<ModalidadeCompromisso, string>> =
  Object.freeze({ presencial: 'Presencial', online: 'Online', telefone: 'Por telefone' });

const duracaoValida = ({ inicio, fim }: { inicio: string; fim: string }) => {
  const duracao = Date.parse(fim) - Date.parse(inicio);
  return duracao > 0 && duracao <= 24 * 60 * 60 * 1000;
};

export const filtrosCompromissosCasoSchema = z
  .object({ inicio: instante, fim: instante, paciente_id: uuidSchema.optional() })
  .strict()
  .refine(({ inicio, fim }) => {
    const duracao = Date.parse(fim) - Date.parse(inicio);
    return duracao > 0 && duracao <= 32 * 24 * 60 * 60 * 1000;
  });

const camposCompromisso = {
  tipo: tipoCompromissoSchema,
  profissional_id: uuidSchema,
  inicio: instante,
  fim: instante,
  modalidade: modalidadeCompromissoSchema,
  local: texto(160).nullable(),
  audiencia: audienciaCompromissoSchema,
};

export const criarCompromissoCasoSchema = z
  .object({ id: uuidSchema, versao_id: uuidSchema, paciente_id: uuidSchema, ...camposCompromisso })
  .strict()
  .refine(duracaoValida);

export const alterarCompromissoCasoSchema = z
  .object({
    versao_id: uuidSchema,
    versao_esperada: z.number().int().min(1).max(100_000),
    situacao: situacaoCompromissoSchema,
    ...camposCompromisso,
  })
  .strict()
  .refine(duracaoValida);

export const decidirRemarcacaoSchema = z.discriminatedUnion('decisao', [
  z
    .object({
      decisao: z.literal('aceitar'),
      versao_id: uuidSchema,
      inicio: instante,
      fim: instante,
    })
    .strict()
    .refine(duracaoValida),
  z.object({ decisao: z.literal('recusar'), motivo: texto(500) }).strict(),
]);

export const pedirRemarcacaoSchema = z
  .object({
    pedido_id: uuidSchema,
    versao: z.number().int().min(1).max(100_000),
    motivo: texto(500),
    sugestao_inicio: instante.nullable(),
  })
  .strict();

export const confirmacaoCompromissoSchema = z
  .object({ id: uuidSchema, paciente_id: uuidSchema, versao: z.number().int().positive() })
  .strict();
export const confirmacaoDecisaoSchema = z
  .object({
    id: uuidSchema,
    estado: z.enum(['aceito', 'recusado']),
    versao: z.number().int().positive().nullable(),
    paciente_id: uuidSchema,
  })
  .strict();
export const confirmacaoPedidoSchema = z
  .object({ id: uuidSchema, compromisso_id: uuidSchema })
  .strict();

// Respostas cifradas da RPC (lado servidor).
const envelope = campoCifradoSchema;
const baseItemRpc = {
  id: uuidSchema,
  paciente_id: uuidSchema,
  versao: z.number().int().positive(),
  inicio: instante,
  fim: instante,
  tipo: tipoCompromissoSchema,
  situacao: situacaoCompromissoSchema,
};
export const itemCompromissoRpcSchema = z.discriminatedUnion('completo', [
  z
    .object({
      ...baseItemRpc,
      completo: z.literal(true),
      versao_id: uuidSchema,
      profissional_id: uuidSchema,
      modalidade: modalidadeCompromissoSchema,
      local: envelope.nullable(),
      audiencia: audienciaCompromissoSchema,
      remarcacao_aberta: z.boolean(),
    })
    .strict(),
  z.object({ ...baseItemRpc, completo: z.literal(false) }).strict(),
]);
export const nomeEquipeRpcSchema = z
  .object({
    id: uuidSchema,
    nome: z
      .object({ id: uuidSchema, campo: z.enum(['nome', 'email']), conteudo: z.unknown() })
      .nullable(),
  })
  .strict();

// Projeções entregues ao navegador.
export const itemCompromissoCasoSchema = z.discriminatedUnion('completo', [
  z
    .object({
      ...baseItemRpc,
      paciente_nome: texto(300),
      completo: z.literal(true),
      profissional_id: uuidSchema,
      profissional_nome: texto(300).nullable(),
      modalidade: modalidadeCompromissoSchema,
      local: texto(160).nullable(),
      audiencia: audienciaCompromissoSchema,
      remarcacao_aberta: z.boolean(),
    })
    .strict(),
  z.object({ ...baseItemRpc, paciente_nome: texto(300), completo: z.literal(false) }).strict(),
]);
export const compromissosCasoSchema = z
  .object({
    itens: z.array(itemCompromissoCasoSchema).max(500),
    casos: z
      .array(
        z
          .object({
            paciente_id: uuidSchema,
            nome: texto(300),
            gere: z.boolean(),
            equipe: z
              .array(z.object({ id: uuidSchema, nome: texto(300).nullable() }).strict())
              .max(200),
          })
          .strict(),
      )
      .max(500),
  })
  .strict();

export const remarcacoesCasoSchema = z
  .object({
    itens: z
      .array(
        z
          .object({
            id: uuidSchema,
            compromisso_id: uuidSchema,
            paciente_id: uuidSchema,
            paciente_nome: texto(300),
            versao_compromisso: z.number().int().positive(),
            inicio: instante,
            fim: instante,
            tipo: tipoCompromissoSchema,
            sugestao_inicio: instante.nullable(),
            motivo: texto(500).nullable(),
            criado_em: instante,
          })
          .strict(),
      )
      .max(100),
    /** Pedidos que chegaram ao início do compromisso sem resposta, nos últimos 7 dias
     * (decisão de 07/12/2026). Só leitura, sem motivo. */
    expirados: z
      .array(
        z
          .object({
            id: uuidSchema,
            compromisso_id: uuidSchema,
            paciente_id: uuidSchema,
            paciente_nome: texto(300),
            inicio: instante,
            tipo: tipoCompromissoSchema,
            criado_em: instante,
            expirado_em: instante,
          })
          .strict(),
      )
      .max(50)
      // Netlify anterior não manda a chave: a web nova pode sair antes.
      .default([]),
  })
  .strict();

/** Compromisso do caso na Agenda da família: horário, tipo, modalidade e local, sem profissional. */
export const compromissoFamiliaSchema = z
  .object({
    id: uuidSchema,
    versao: z.number().int().positive(),
    inicio: instante,
    fim: instante,
    tipo: tipoCompromissoSchema,
    modalidade: modalidadeCompromissoSchema,
    local: texto(160).nullable(),
    situacao: situacaoCompromissoSchema,
    pode_pedir: z.boolean(),
    pedido: z
      .object({
        estado: z.enum(['aberto', 'aceito', 'recusado', 'expirado', 'sem_resposta']),
        motivo_decisao: texto(500).nullable(),
      })
      .strict()
      .nullable(),
  })
  .strict();

export type TipoCompromisso = z.infer<typeof tipoCompromissoSchema>;
export type ModalidadeCompromisso = z.infer<typeof modalidadeCompromissoSchema>;
export type FiltrosCompromissosCaso = z.infer<typeof filtrosCompromissosCasoSchema>;
export type CriarCompromissoCaso = z.infer<typeof criarCompromissoCasoSchema>;
export type AlterarCompromissoCaso = z.infer<typeof alterarCompromissoCasoSchema>;
export type DecidirRemarcacao = z.infer<typeof decidirRemarcacaoSchema>;
export type PedirRemarcacao = z.infer<typeof pedirRemarcacaoSchema>;
export type ItemCompromissoCaso = z.infer<typeof itemCompromissoCasoSchema>;
export type CompromissosCaso = z.infer<typeof compromissosCasoSchema>;
export type RemarcacoesCaso = z.infer<typeof remarcacoesCasoSchema>;
export type CompromissoFamilia = z.infer<typeof compromissoFamiliaSchema>;
