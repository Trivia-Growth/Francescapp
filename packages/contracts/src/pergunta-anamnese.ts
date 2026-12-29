import { z } from 'zod';

export const limiteTextoOrientadoAnamnese = 2_000;

function normalizarRotulo(texto: string) {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

const opcoesSchema = z
  .array(
    z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[^\r\n]+$/),
  )
  .min(2)
  .max(8)
  .refine((opcoes) => new Set(opcoes.map(normalizarRotulo)).size === opcoes.length);

export const perguntaAnamneseSchema = z.discriminatedUnion('tipo', [
  z
    .object({
      versao: z.literal(1),
      tipo: z.literal('texto'),
      exemplo: z.string().trim().min(1).max(160),
    })
    .strict(),
  z
    .object({
      versao: z.literal(1),
      tipo: z.enum(['unica', 'multipla']),
      opcoes: opcoesSchema,
    })
    .strict(),
]);

export type PerguntaOrientadaAnamnese = z.output<typeof perguntaAnamneseSchema>;

/** As posições apontam para a definição salva, inclusive depois de editar o roteiro. */
export function valorDasEscolhas(
  pergunta: Extract<PerguntaOrientadaAnamnese, { opcoes: string[] }>,
  escolhas: readonly number[],
): string {
  return escolhas.map((posicao) => pergunta.opcoes[posicao]).join('\n');
}

export function mesmaPerguntaOrientada(
  a: PerguntaOrientadaAnamnese | undefined,
  b: PerguntaOrientadaAnamnese | undefined,
): boolean {
  // Ambas as definições foram lidas pelo schema, que fixa a ordem das chaves.
  return JSON.stringify(a) === JSON.stringify(b);
}
