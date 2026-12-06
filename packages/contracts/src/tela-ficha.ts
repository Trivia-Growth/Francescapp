import { z } from 'zod';
import { anamneseSchema } from './anamnese.ts';
import { pacienteBasicoSchema, pacienteEdicaoSchema, situacaoCasoSchema } from './cadastro.ts';
import { uuidSchema } from './comum.ts';
import { documentoCasoSchema } from './documento-caso.ts';
import { andamentoCasoSchema, etapaCasoAtualSchema } from './etapas-caso.ts';
import { relatosEquipeSchema, retratoEquipeSchema } from './ficha-equipe.ts';
import { linhaTempoSchema } from './linha-tempo.ts';
import { sinalOperacionalSchema } from './pendencia.ts';
import { registroObjetivoPlanoSchema } from './plano-http.ts';
import { documentoRedeCuidadoSchema } from './rede-cuidado.ts';
import { conteudoTarefaSchema } from './tarefa-cuidado.ts';

/** bff-ficha (fatia 1): a ficha do caso montada num pedido por tela. A primeira dobra vem de
 * `ficha`; os blocos de baixo, e a conferência de compartilhamento dos documentos no Drive,
 * de `blocos`, sob demanda. Cada bloco carrega o próprio estado: a falha de um não derruba os
 * outros. `gere_caso` e a lista de blocos orientam a interface; não autorizam nada. */
export { caminhosTelaFicha } from './tela-ficha-caminhos.ts';

export const nomesBlocosSobDemanda = [
  'plano',
  'rede',
  'tarefas',
  'anamnese',
  'relatos',
  'documentos',
] as const;
export const nomeBlocoSobDemandaSchema = z.enum(nomesBlocosSobDemanda);
export type NomeBlocoSobDemanda = z.output<typeof nomeBlocoSobDemandaSchema>;

/** `?nomes=plano,rede`: de 1 a 6 nomes conhecidos, sem repetição. */
export const consultaBlocosFichaSchema = z
  .object({
    nomes: z
      .string()
      .max(80)
      .transform((valor) => valor.split(','))
      .pipe(
        z
          .array(nomeBlocoSobDemandaSchema)
          .min(1)
          .max(nomesBlocosSobDemanda.length)
          .refine((nomes) => new Set(nomes).size === nomes.length),
      ),
  })
  .strict();

function bloco<T extends z.ZodType>(dados: T) {
  return z.discriminatedUnion('estado', [
    z.object({ estado: z.literal('ok'), dados }).strict(),
    z.object({ estado: z.literal('sem_permissao') }).strict(),
    z.object({ estado: z.literal('indisponivel') }).strict(),
    z.object({ estado: z.literal('erro') }).strict(),
  ]);
}

/** Na primeira dobra o compartilhamento no Drive ainda não foi conferido (`carregando`); o
 * pedido de blocos com `documentos` traz a lista conferida. */
export const documentoTelaFichaSchema = documentoCasoSchema.extend({
  compartilhamento: z
    .enum(['carregando', 'divergente', 'revisao_necessaria', 'indisponivel'])
    .optional(),
});

export const tarefaTelaFichaSchema = conteudoTarefaSchema
  .extend({ tarefa_id: uuidSchema, versao: z.number().int().positive() })
  .strict();

export const blocosTelaFichaSchemas = {
  retrato: bloco(retratoEquipeSchema),
  etapa: bloco(etapaCasoAtualSchema),
  andamento: bloco(andamentoCasoSchema),
  pendencias: bloco(sinalOperacionalSchema),
  linha_tempo: bloco(linhaTempoSchema),
  documentos: bloco(z.array(documentoTelaFichaSchema)),
  situacao: bloco(pacienteEdicaoSchema),
  plano: bloco(
    z.object({ itens: z.array(registroObjetivoPlanoSchema).max(20), mais: z.boolean() }).strict(),
  ),
  rede: bloco(documentoRedeCuidadoSchema),
  tarefas: bloco(z.array(tarefaTelaFichaSchema)),
  /** `pode_editar: false` na leitura administrativa sem vínculo (D5). */
  anamnese: z.discriminatedUnion('estado', [
    z
      .object({
        estado: z.literal('ok'),
        dados: anamneseSchema.nullable(),
        pode_editar: z.literal(false).optional(),
      })
      .strict(),
    z.object({ estado: z.literal('sem_permissao') }).strict(),
    z.object({ estado: z.literal('indisponivel') }).strict(),
    z.object({ estado: z.literal('erro') }).strict(),
  ]),
  relatos: bloco(relatosEquipeSchema),
} as const;

export const telaFichaSchema = z
  .object({
    versao: z.literal(1),
    paciente_id: uuidSchema,
    perfil: z.enum(['administrador', 'profissional']),
    gere_caso: z.boolean(),
    cabecalho: pacienteBasicoSchema
      .pick({ nome: true, nome_preferencia: true })
      .extend({ situacao: situacaoCasoSchema.nullable().optional() })
      .strict(),
    blocos: z
      .object({
        retrato: blocosTelaFichaSchemas.retrato,
        etapa: blocosTelaFichaSchemas.etapa,
        andamento: blocosTelaFichaSchemas.andamento,
        pendencias: blocosTelaFichaSchemas.pendencias,
        linha_tempo: blocosTelaFichaSchemas.linha_tempo,
        documentos: blocosTelaFichaSchemas.documentos,
        situacao: blocosTelaFichaSchemas.situacao.optional(),
      })
      .strict(),
    sob_demanda: z.array(nomeBlocoSobDemandaSchema),
  })
  .strict();
export type TelaFicha = z.output<typeof telaFichaSchema>;

export const blocosFichaSchema = z
  .object({
    versao: z.literal(1),
    paciente_id: uuidSchema,
    blocos: z
      .object({
        plano: blocosTelaFichaSchemas.plano.optional(),
        rede: blocosTelaFichaSchemas.rede.optional(),
        tarefas: blocosTelaFichaSchemas.tarefas.optional(),
        anamnese: blocosTelaFichaSchemas.anamnese.optional(),
        relatos: blocosTelaFichaSchemas.relatos.optional(),
        documentos: blocosTelaFichaSchemas.documentos.optional(),
      })
      .strict(),
  })
  .strict();
export type BlocosFicha = z.output<typeof blocosFichaSchema>;
