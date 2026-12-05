import { z } from 'zod';
import { campoCifradoSchema, uuidSchema, versaoSchema } from './comum.ts';
import { motivoSchema, valorCentavosSchema } from './financeiro.ts';

/** J12a (FR-110): contrato, cobranças e recebimentos da família.
 *
 * Modelo misto decidido pelo dono em 04/12/2026: mensalidade do acompanhamento mais avulsos
 * (turnos ou sessões extras). O Financeiro lança os avulsos, com sugestão a partir do turno
 * encerrado. Só o perfil Financeiro e a Administradora leem e escrevem; família, CM e
 * profissional são negados no banco.
 *
 * Os três registros são append-only: retificar grava uma versão nova com motivo, e a versão
 * anterior continua consultável com autor e data. Cancelar é retificar com `cancelada` /
 * `cancelado`. Valores em centavos de BRL, como o resto do financeiro. */

/** Primeiro dia do mês: a competência de uma cobrança. */
export const competenciaSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-01$/);

export const FORMAS_RECEBIMENTO = [
  'pix',
  'boleto',
  'transferencia',
  'cartao',
  'dinheiro',
  'outro',
] as const;
export const formaRecebimentoSchema = z.enum(FORMAS_RECEBIMENTO);
export const TIPOS_COBRANCA = ['mensalidade', 'avulso'] as const;
export const tipoCobrancaSchema = z.enum(TIPOS_COBRANCA);

/** Texto curto e opcional (descrição do avulso, referência do recebimento). Cifrado no banco. */
const textoCurto = z.string().trim().min(1).max(300).nullable();
const diaVencimentoSchema = z.number().int().min(1).max(28);

const camposContrato = {
  valor_mensal_centavos: valorCentavosSchema,
  valor_turno_avulso_centavos: valorCentavosSchema.nullable(),
  vigencia_inicio: z.iso.date(),
  vigencia_fim: z.iso.date().nullable(),
  dia_vencimento: diaVencimentoSchema,
};
const vigenciaEmOrdem = (c: { vigencia_inicio: string; vigencia_fim: string | null }) =>
  c.vigencia_fim === null || c.vigencia_fim >= c.vigencia_inicio;
const mensagemVigencia = { message: 'O fim da vigência não pode vir antes do início.' };

export const registrarContratoFamiliaSchema = z
  .object({ contrato_id: uuidSchema, paciente_id: uuidSchema, ...camposContrato })
  .strict()
  .refine(vigenciaEmOrdem, mensagemVigencia);
export type RegistrarContratoFamilia = z.infer<typeof registrarContratoFamiliaSchema>;

export const retificarContratoFamiliaSchema = z
  .object({
    contrato_id: uuidSchema,
    retificacao_id: uuidSchema,
    ...camposContrato,
    motivo: motivoSchema,
  })
  .strict()
  .refine(vigenciaEmOrdem, mensagemVigencia);
export type RetificarContratoFamilia = z.infer<typeof retificarContratoFamiliaSchema>;

/** Origem do avulso: o turno encerrado que o sugeriu. `compromisso` (sessão realizada) fica
 * para a J5/J12c; o banco já reserva o tipo. */
export const origemCobrancaSchema = z
  .object({ tipo: z.literal('turno'), id: uuidSchema })
  .strict()
  .nullable();

export const registrarCobrancaSchema = z
  .object({
    cobranca_id: uuidSchema,
    paciente_id: uuidSchema,
    competencia: competenciaSchema,
    tipo: tipoCobrancaSchema,
    contrato_id: uuidSchema.nullable(),
    origem: origemCobrancaSchema,
    descricao: textoCurto,
    valor_centavos: valorCentavosSchema,
    vencimento: z.iso.date(),
  })
  .strict()
  .refine((c) => (c.tipo === 'mensalidade') === (c.contrato_id !== null), {
    message: 'A mensalidade é do contrato; o avulso não leva contrato.',
  })
  .refine((c) => c.tipo === 'avulso' || c.origem === null, {
    message: 'Só o avulso tem origem.',
  });
export type RegistrarCobranca = z.infer<typeof registrarCobrancaSchema>;

export const retificarCobrancaSchema = z
  .object({
    cobranca_id: uuidSchema,
    retificacao_id: uuidSchema,
    descricao: textoCurto,
    valor_centavos: valorCentavosSchema,
    vencimento: z.iso.date(),
    cancelada: z.boolean(),
    motivo: motivoSchema,
  })
  .strict();
export type RetificarCobranca = z.infer<typeof retificarCobrancaSchema>;

const camposRecebimento = {
  cobranca_id: uuidSchema.nullable(),
  valor_centavos: valorCentavosSchema,
  data: z.iso.date(),
  forma: formaRecebimentoSchema,
  referencia: textoCurto,
};

export const registrarRecebimentoSchema = z
  .object({ recebimento_id: uuidSchema, paciente_id: uuidSchema, ...camposRecebimento })
  .strict();
export type RegistrarRecebimento = z.infer<typeof registrarRecebimentoSchema>;

export const retificarRecebimentoSchema = z
  .object({
    recebimento_id: uuidSchema,
    retificacao_id: uuidSchema,
    ...camposRecebimento,
    cancelado: z.boolean(),
    motivo: motivoSchema,
  })
  .strict();
export type RetificarRecebimento = z.infer<typeof retificarRecebimentoSchema>;

// --- Apresentação (textos já decifrados) ------------------------------------------------

const autoria = {
  versao: versaoSchema,
  motivo_retificacao: z.string().nullable(),
  autor_usuario_id: uuidSchema,
  registrado_em: z.iso.datetime({ offset: true }),
};

export const contratoFamiliaVersaoSchema = z
  .object({ contrato_id: uuidSchema, paciente_id: uuidSchema, ...camposContrato, ...autoria })
  .strict();
export type ContratoFamiliaVersao = z.infer<typeof contratoFamiliaVersaoSchema>;

export const cobrancaVersaoSchema = z
  .object({
    cobranca_id: uuidSchema,
    paciente_id: uuidSchema,
    competencia: competenciaSchema,
    tipo: tipoCobrancaSchema,
    contrato_id: uuidSchema.nullable(),
    origem: z
      .object({ tipo: z.enum(['turno', 'compromisso']), id: uuidSchema })
      .strict()
      .nullable(),
    descricao: z.string().nullable(),
    valor_centavos: valorCentavosSchema,
    vencimento: z.iso.date(),
    cancelada: z.boolean(),
    ...autoria,
  })
  .strict();
export type CobrancaVersao = z.infer<typeof cobrancaVersaoSchema>;

export const recebimentoVersaoSchema = z
  .object({
    recebimento_id: uuidSchema,
    paciente_id: uuidSchema,
    cobranca_id: uuidSchema.nullable(),
    valor_centavos: valorCentavosSchema,
    data: z.iso.date(),
    forma: formaRecebimentoSchema,
    referencia: z.string().nullable(),
    cancelado: z.boolean(),
    ...autoria,
  })
  .strict();
export type RecebimentoVersao = z.infer<typeof recebimentoVersaoSchema>;

/** Tudo do caso, todas as versões: a tela monta o extrato mês a mês e o histórico. */
export const receitaCasoSchema = z
  .object({
    contratos: z.array(contratoFamiliaVersaoSchema).max(500),
    cobrancas: z.array(cobrancaVersaoSchema).max(2000),
    recebimentos: z.array(recebimentoVersaoSchema).max(2000),
  })
  .strict();
export type ReceitaCaso = z.infer<typeof receitaCasoSchema>;

/** Turno encerrado no mês, candidato a avulso. Só horário e período: nada da ficha e nem quem
 * fez o turno (o repasse com nomes é a J12c). */
export const avulsoSugeridoSchema = z
  .object({
    turno_id: uuidSchema,
    aberto_em: z.iso.datetime({ offset: true }),
    encerrado_em: z.iso.datetime({ offset: true }),
    periodo: z.string().max(80).nullable(),
    cobranca_id: uuidSchema.nullable(),
  })
  .strict();
export const avulsosSugeridosSchema = z.array(avulsoSugeridoSchema).max(500);
export type AvulsoSugerido = z.infer<typeof avulsoSugeridoSchema>;

export const extratoCasoSchema = z
  .object({
    paciente_id: uuidSchema,
    contrato: z
      .object({
        contrato_id: uuidSchema,
        valor_mensal_centavos: valorCentavosSchema,
        valor_turno_avulso_centavos: valorCentavosSchema.nullable(),
        dia_vencimento: diaVencimentoSchema,
      })
      .strict()
      .nullable(),
    mensalidade_lancada: z.boolean(),
    cobrado_centavos: z.number().int().min(0),
    recebido_centavos: z.number().int().min(0),
    turnos_sem_cobranca: z.number().int().min(0),
  })
  .strict();
export const extratoReceitaSchema = z
  .object({ competencia: competenciaSchema, casos: z.array(extratoCasoSchema).max(1000) })
  .strict();
export type ExtratoReceita = z.infer<typeof extratoReceitaSchema>;
export type ExtratoCaso = z.infer<typeof extratoCasoSchema>;

export const consultarExtratoReceitaSchema = z.object({ competencia: competenciaSchema }).strict();

// --- Linhas como o banco devolve (textos cifrados) --------------------------------------

const autoriaBanco = {
  id: uuidSchema,
  versao: versaoSchema,
  motivo_retificacao_cifrado: campoCifradoSchema.nullable(),
  autor_usuario_id: uuidSchema,
  registrado_em: z.iso.datetime({ offset: true }),
};

export const contratoFamiliaLinhaSchema = z
  .object({
    contrato_id: uuidSchema,
    paciente_id: uuidSchema,
    ...camposContrato,
    ...autoriaBanco,
  })
  .strict();
export const cobrancaLinhaSchema = z
  .object({
    cobranca_id: uuidSchema,
    paciente_id: uuidSchema,
    competencia: competenciaSchema,
    tipo: tipoCobrancaSchema,
    contrato_id: uuidSchema.nullable(),
    origem_tipo: z.enum(['turno', 'compromisso']).nullable(),
    origem_id: uuidSchema.nullable(),
    descricao_cifrada: campoCifradoSchema.nullable(),
    valor_centavos: valorCentavosSchema,
    vencimento: z.iso.date(),
    cancelada: z.boolean(),
    ...autoriaBanco,
  })
  .strict();
export const recebimentoLinhaSchema = z
  .object({
    recebimento_id: uuidSchema,
    paciente_id: uuidSchema,
    cobranca_id: uuidSchema.nullable(),
    valor_centavos: valorCentavosSchema,
    data: z.iso.date(),
    forma: formaRecebimentoSchema,
    referencia_cifrada: campoCifradoSchema.nullable(),
    cancelado: z.boolean(),
    ...autoriaBanco,
  })
  .strict();
export const receitaCasoLinhasSchema = z
  .object({
    contratos: z.array(contratoFamiliaLinhaSchema).max(500),
    cobrancas: z.array(cobrancaLinhaSchema).max(2000),
    recebimentos: z.array(recebimentoLinhaSchema).max(2000),
  })
  .strict();
