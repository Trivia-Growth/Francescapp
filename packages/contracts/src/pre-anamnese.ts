import { z } from 'zod';
import { anamneseSchema, type RespostaAnamnese, type SecaoAnamnese } from './anamnese.ts';
import { uuidSchema } from './comum.ts';

export const caminhoPreAnamnesePublica = '/api/anamnese/pre-anamnese';
export const caminhoPreAnamneseCm = '/api/anamnese/pre-anamnese/:paciente_id';
export const paginaPreAnamnese = '/pre-anamnese/';
export const secaoRelatoFamiliar = 'Relatos da família';
export const secaoRelatoPaciente = 'Relatos do paciente';
export const destinatarioPreAnamneseSchema = z.enum(['familia', 'paciente']);
export type DestinatarioPreAnamnese = z.infer<typeof destinatarioPreAnamneseSchema>;

export function secaoDoRelato(destinatario: DestinatarioPreAnamnese): string {
  return destinatario === 'paciente' ? secaoRelatoPaciente : secaoRelatoFamiliar;
}

export function secaoDePreAnamnese(secao: string): boolean {
  return secao === secaoRelatoFamiliar || secao === secaoRelatoPaciente;
}

export const camposPreAnamnese = [
  'identificacao',
  'motivo',
  'encaminhamento',
  'historia',
  'potencialidades',
  'rotina',
  'saude',
  'relacoes',
  'rede',
  'expectativas',
] as const;
export const campoPreAnamneseSchema = z.enum(camposPreAnamnese);
export type CampoPreAnamnese = z.infer<typeof campoPreAnamneseSchema>;

export const rotulosPreAnamnese: Readonly<Record<CampoPreAnamnese, string>> = {
  identificacao: 'Identificação',
  motivo: 'Motivo da procura',
  encaminhamento: 'Quem encaminhou',
  historia: 'História da demanda',
  potencialidades: 'Potencialidades, interesses e recursos',
  rotina: 'Rotina',
  saude: 'Saúde e tratamentos',
  relacoes: 'Relações familiares',
  rede: 'Rede de apoio',
  expectativas: 'Expectativas e objetivos',
};

/** Mantém o rótulo original nos registros legados e identifica cópias com origem numa colisão. */
export function destinoIncorporacaoPreAnamnese(
  secao: SecaoAnamnese | undefined,
  campo: CampoPreAnamnese,
): { rotulo: string; vigente?: RespostaAnamnese } {
  const rotulo = rotulosPreAnamnese[campo];
  const canonica = secao?.respostas.find((resposta) => resposta.campo === rotulo);
  if (!secao || !canonica?.pergunta) return { rotulo, vigente: canonica };

  const alternativo = `${rotulo} (pré-anamnese)`;
  const vigente = secao.respostas.find(
    (resposta) =>
      resposta.estado === 'informado' &&
      resposta.origem_pre_anamnese &&
      !resposta.pergunta &&
      resposta.campo.startsWith(alternativo) &&
      /^(?: [1-9]\d*)?$/.test(resposta.campo.slice(alternativo.length)),
  );
  if (vigente) return { rotulo: vigente.campo, vigente };

  const reservados = new Set([
    ...secao.camposEsperados,
    ...secao.respostas.map((resposta) => resposta.campo),
  ]);
  let livre = alternativo;
  for (let numero = 2; reservados.has(livre); numero += 1) livre = `${alternativo} ${numero}`;
  return { rotulo: livre };
}

export const limiteRespostaPreAnamnese = 1000;
const resposta = z.string().trim().min(1).max(limiteRespostaPreAnamnese);
const informante = z
  .object({
    nome: z.string().trim().min(1).max(100),
    vinculo: z.enum(['familiar', 'responsavel', 'paciente']),
  })
  .strict();

export const relatoPreAnamneseSchema = z
  .object({
    informante,
    respostas: z
      .partialRecord(campoPreAnamneseSchema, resposta)
      .refine((respostas) => Boolean(respostas.identificacao)),
  })
  .strict();
export type RelatoPreAnamnese = z.infer<typeof relatoPreAnamneseSchema>;

export function destinatarioDoRelato(relato: RelatoPreAnamnese): DestinatarioPreAnamnese {
  return relato.informante.vinculo === 'paciente' ? 'paciente' : 'familia';
}

export const disponibilidadePreAnamneseSchema = z
  .object({ disponivel: z.literal(true), destinatario: z.literal('paciente').optional() })
  .strict();

export const tokenPreAnamneseSchema = z.string().regex(/^[0-9a-f]{64}$/);
export const pedidoPreAnamnesePublicaSchema = z.discriminatedUnion('acao', [
  z.object({ acao: z.literal('validar'), token: tokenPreAnamneseSchema }).strict(),
  z
    .object({
      acao: z.literal('enviar'),
      token: tokenPreAnamneseSchema,
      relato: relatoPreAnamneseSchema,
    })
    .strict(),
]);

export const pedidoPreAnamneseCmSchema = z.discriminatedUnion('acao', [
  z.object({ acao: z.literal('listar') }).strict(),
  z.object({ acao: z.literal('emitir') }).strict(),
  z.object({ acao: z.literal('emitir_paciente'), autorizar: z.literal(true) }).strict(),
  z.object({ acao: z.literal('ler'), id: uuidSchema }).strict(),
  z.object({ acao: z.literal('revogar'), id: uuidSchema }).strict(),
  z
    .object({
      acao: z.literal('revisar'),
      id: uuidSchema,
      campo: campoPreAnamneseSchema,
      texto: resposta.optional(),
      versao_esperada: z.number().int().min(0).max(2147483646),
    })
    .strict(),
]);
export type PedidoPreAnamneseCm = z.infer<typeof pedidoPreAnamneseCmSchema>;

const instante = z.iso.datetime({ offset: true });
const link = z
  .object({
    id: uuidSchema,
    emitido_em: instante,
    expira_em: instante,
    recebido_em: instante.nullable(),
    revogado_em: instante.nullable(),
    destinatario: destinatarioPreAnamneseSchema,
  })
  .strict();

export const listaPreAnamneseSchema = z.object({ links: z.array(link).max(20) }).strict();
export const emissaoPreAnamneseSchema = z
  .object({
    id: uuidSchema,
    expira_em: instante,
    token: tokenPreAnamneseSchema,
    destinatario: destinatarioPreAnamneseSchema,
  })
  .strict();
export const relatoParaRevisaoSchema = z
  .object({
    id: uuidSchema,
    recebido_em: instante,
    versao: z.literal(1),
    relato: relatoPreAnamneseSchema,
    campos_revisados: z.array(campoPreAnamneseSchema).max(camposPreAnamnese.length),
  })
  .strict();
export type RelatoParaRevisao = z.infer<typeof relatoParaRevisaoSchema>;

export const revisaoPreAnamneseSchema = z
  .object({
    revisado: z.literal(true),
    anamnese: anamneseSchema,
  })
  .strict();
export const revogacaoPreAnamneseSchema = z.object({ revogado: z.literal(true) }).strict();
export const respostaPreAnamneseCmSchema = z.union([
  listaPreAnamneseSchema,
  emissaoPreAnamneseSchema,
  relatoParaRevisaoSchema,
  revisaoPreAnamneseSchema,
  revogacaoPreAnamneseSchema,
]);
