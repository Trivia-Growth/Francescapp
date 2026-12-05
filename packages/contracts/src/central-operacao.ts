import { z } from 'zod';
import { uuidSchema } from './comum.ts';
import { etapaCasoSchema } from './etapas-caso.ts';

/** J3 (FR-100, FR-101): casos que pedem atenção e indicadores de operação da Central. As duas
 * leituras são domínio `operacao` da agregadora `api` (exceção E12). Nenhum valor financeiro
 * entra aqui, e os motivos são operacionais, não avaliação clínica. */

export const caminhosCentralOperacao = Object.freeze({
  atencao: '/api/operacao/atencao',
  indicadores: '/api/operacao/indicadores',
});

/** `plano_vencido` chega com J9; até lá o motivo fica ausente, não falso. */
export const motivoAtencaoSchema = z.enum([
  'pendencia_vencida',
  'plano_vencido',
  'familia_sem_retorno',
  'sem_registro',
]);
export type MotivoAtencao = z.infer<typeof motivoAtencaoSchema>;

const dataCivil = z.iso.date();
const limite = z
  .string()
  .regex(/^[1-9]\d{0,1}$/)
  .transform(Number)
  .pipe(z.number().int().min(1).max(50));
/** Deslocamento opaco da página seguinte, devolvido pelo servidor. */
const cursor = z.string().regex(/^(?:0|[1-9]\d{0,3})$/);

export const consultaAtencaoSchema = z
  .object({
    limite: limite.optional(),
    cursor: cursor.optional(),
    paciente_id: uuidSchema.optional(),
  })
  .strict();
export type ConsultaAtencao = z.input<typeof consultaAtencaoSchema>;

export const motivoAtencaoItemSchema = z
  .object({ motivo: motivoAtencaoSchema, desde: dataCivil.nullable() })
  .strict();

const casoAtencaoBase = z.object({
  paciente_id: uuidSchema,
  motivos: z.array(motivoAtencaoItemSchema).min(1).max(4),
});

/** Saída da RPC: o nome segue cifrado e só é projetado no servidor. */
export const casoAtencaoRpcSchema = casoAtencaoBase.strict();

export const casoAtencaoSchema = casoAtencaoBase
  .extend({ paciente_nome: z.string().min(1).max(300) })
  .strict();
export type CasoAtencao = z.infer<typeof casoAtencaoSchema>;

export const atencaoOperacaoSchema = z
  .object({
    dias_sem_registro: z.number().int().min(1).max(365),
    total: z.number().int().min(0),
    proximo_cursor: cursor.nullable(),
    casos: z.array(casoAtencaoSchema).max(50),
  })
  .strict();
export type AtencaoOperacao = z.infer<typeof atencaoOperacaoSchema>;

const contagem = z.number().int().min(0);
const situacaoIndicador = z.enum(['entrada', 'ativo', 'pausado', 'encerrado', 'transferido']);

export const indicadoresOperacaoSchema = z
  .object({
    data: dataCivil,
    casos: z
      .object({
        total: contagem,
        por_situacao: z.partialRecord(situacaoIndicador, contagem),
        sem_situacao: contagem,
        /** `null` quando as etapas do Case Management estão desligadas. */
        por_etapa: z.partialRecord(etapaCasoSchema, contagem).nullable(),
      })
      .strict(),
    turnos: z
      .object({
        previstos_hoje: contagem,
        em_andamento: contagem,
        encerrados_hoje: contagem,
        nao_encerrados: contagem,
      })
      .strict(),
    /** FR-115: relatos aguardando retorno e mediana, em dias, do tempo de retorno em 30 dias. */
    familia: z
      .object({
        aguardando: contagem,
        mais_antigo: dataCivil.nullable(),
        respondidos_30d: contagem,
        mediana_dias_30d: z.number().min(0).nullable(),
      })
      .strict(),
  })
  .strict();

const cargaResponsavelBase = z.object({
  responsavel_id: uuidSchema,
  casos: contagem,
  em_atencao: contagem,
  com_pendencia_vencida: contagem,
  carga_ponderada: z.number().min(0).optional(),
});

const pesoComplexidade = z.number().min(1).max(100);
const pesosComplexidade = z
  .object({ baixa: pesoComplexidade, moderada: pesoComplexidade, intensiva: pesoComplexidade })
  .strict();

/** FR-114: carga por Case Manager responsável; o nome sai cifrado do banco. */
export const indicadoresOperacaoRpcSchema = indicadoresOperacaoSchema
  .extend({
    carteira: z
      .object({
        casos_sem_responsavel: contagem,
        carga_sem_responsavel: z.number().min(0).optional(),
        pesos_complexidade: pesosComplexidade.optional(),
        sem_responsavel_em_atencao: contagem,
        responsaveis: z
          .array(
            cargaResponsavelBase
              .extend({
                nome: z
                  .object({
                    id: uuidSchema,
                    campo: z.enum(['nome', 'email']),
                    conteudo: z.unknown(),
                  })
                  .strict()
                  .nullable(),
              })
              .strict(),
          )
          .max(100),
      })
      .strict(),
  })
  .strict();

export const indicadoresOperacaoProjetadosSchema = indicadoresOperacaoSchema
  .extend({
    carteira: z
      .object({
        casos_sem_responsavel: contagem,
        carga_sem_responsavel: z.number().min(0).optional(),
        pesos_complexidade: pesosComplexidade.optional(),
        sem_responsavel_em_atencao: contagem,
        responsaveis: z
          .array(
            cargaResponsavelBase.extend({ nome: z.string().min(1).max(300).nullable() }).strict(),
          )
          .max(100),
      })
      .strict(),
  })
  .strict();
export type IndicadoresOperacao = z.infer<typeof indicadoresOperacaoProjetadosSchema>;

export const rotulosMotivoAtencao: Readonly<Record<MotivoAtencao, string>> = Object.freeze({
  pendencia_vencida: 'Pendência vencida',
  plano_vencido: 'Revisão do plano vencida',
  familia_sem_retorno: 'Família aguardando retorno',
  sem_registro: 'Sem registro recente',
});

/** Seção da ficha que resolve cada motivo: o caso abre direto no ponto que pede atenção. */
export const secaoMotivoAtencao: Readonly<Record<MotivoAtencao, string>> = Object.freeze({
  pendencia_vencida: 'pendencias',
  plano_vencido: 'plano',
  familia_sem_retorno: 'diario',
  sem_registro: 'diario',
});
