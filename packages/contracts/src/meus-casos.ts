import { z } from 'zod';
import { uuidSchema } from './comum.ts';

/** J4a (FR-102): "Meus casos" do Case Manager. Domínio `meus-casos` da agregadora `api`
 * (exceção E12). Os casos sob responsabilidade (titular ou substituto vigente) vêm primeiro,
 * na ordem da regra única de atenção de J3; os casos em que só atua vêm depois, à parte. */

export const caminhoMeusCasos = '/api/meus-casos';

export const consultaMeusCasosSchema = z.object({ paciente_id: uuidSchema.optional() }).strict();
export type ConsultaMeusCasos = z.infer<typeof consultaMeusCasosSchema>;

const instante = z.iso.datetime({ offset: true });
const dataCivil = z.iso.date();

export const papelMeuCasoSchema = z.enum(['titular', 'substituto', 'atuo']);
export type PapelMeuCaso = z.infer<typeof papelMeuCasoSchema>;

/** Mesmos motivos de J3. Não é avaliação clínica. */
export const motivoMeuCasoSchema = z
  .object({
    motivo: z.enum(['pendencia_vencida', 'plano_vencido', 'familia_sem_retorno', 'sem_registro']),
    desde: dataCivil.nullable(),
  })
  .strict();

const casoBase = z.object({
  paciente_id: uuidSchema,
  papel: papelMeuCasoSchema,
  /** Ausente enquanto a regra de atenção (J3) não estiver instalada: ausente, nunca falso. */
  motivos: z.array(motivoMeuCasoSchema).max(4).optional(),
  /** Ausente enquanto a cadência de revisão (J9) não estiver instalada. */
  proxima_revisao: z
    .object({ data: dataCivil, estado: z.enum(['em_dia', 'proxima', 'vencida']) })
    .strict()
    .optional(),
  proximo_turno: z
    .object({ inicio: instante, fim: instante, profissional_id: uuidSchema })
    .strict()
    .optional(),
  turno_aberto: z.object({ aberto_em: instante, profissional_id: uuidSchema }).strict().optional(),
});

export const meuCasoRpcSchema = casoBase.strict();

export const meuCasoSchema = casoBase
  .extend({
    paciente_nome: z.string().min(1).max(300),
    proximo_turno: z
      .object({
        inicio: instante,
        fim: instante,
        profissional_id: uuidSchema,
        profissional_nome: z.string().min(1).nullable(),
      })
      .strict()
      .optional(),
    turno_aberto: z
      .object({
        aberto_em: instante,
        profissional_id: uuidSchema,
        profissional_nome: z.string().min(1).nullable(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type MeuCaso = z.infer<typeof meuCasoSchema>;

export const meusCasosSchema = z
  .object({
    motivos_disponiveis: z.boolean(),
    revisao_disponivel: z.boolean(),
    casos: z.array(meuCasoSchema).max(200),
  })
  .strict();
export type MeusCasos = z.infer<typeof meusCasosSchema>;

/** Gestão do caso (FR-103) liberada pelo servidor: titular ou substituto vigente. */
export function gereOCaso(caso: Pick<MeuCaso, 'papel'> | undefined): boolean {
  return caso?.papel === 'titular' || caso?.papel === 'substituto';
}

/** Rótulos e destino de cada motivo, os mesmos da Central (J3). */
export const rotulosMotivoMeuCaso: Readonly<Record<MotivoMeuCaso['motivo'], string>> =
  Object.freeze({
    pendencia_vencida: 'Pendência vencida',
    plano_vencido: 'Revisão do plano vencida',
    familia_sem_retorno: 'Família aguardando retorno',
    sem_registro: 'Sem registro recente',
  });

export const secaoMotivoMeuCaso: Readonly<Record<MotivoMeuCaso['motivo'], string>> = Object.freeze({
  pendencia_vencida: 'pendencias',
  plano_vencido: 'plano',
  familia_sem_retorno: 'diario',
  sem_registro: 'diario',
});

export type MotivoMeuCaso = z.infer<typeof motivoMeuCasoSchema>;
