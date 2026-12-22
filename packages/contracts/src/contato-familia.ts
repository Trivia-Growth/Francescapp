import { z } from 'zod';
import { novoContatoSchema } from './cadastro.ts';
import { uuidSchema } from './comum.ts';

/** Jornada #59, 2C-2: a família mantém os próprios contatos para a equipe (decisão do dono de
 * 14/12/2026). Cada conta vê, acrescenta e corrige só os contatos que ela mesma escreveu (telefone
 * e e-mail); os da equipe e os de outras contas não aparecem. Nada é removido pela família; quem
 * gere o caso vê o histórico e desfaz (a correção volta; a inclusão retira o contato). */
export const caminhoContatosFamilia = '/api/familiar/pacientes/:paciente_id/contatos-familia';
export const caminhoAlteracoesContatosFamilia =
  '/api/pacientes/:paciente_id/contatos-familia/alteracoes';
export const limiteContatosFamilia = 4;

const instanteSchema = z.iso.datetime({ offset: true });
const tipoContatoFamiliaSchema = z.enum(['email', 'telefone']);

export const contatoFamiliaSchema = z
  .object({
    id: uuidSchema,
    tipo: tipoContatoFamiliaSchema,
    valor: z.string(),
    versao: z.number().int().min(1).max(2_147_483_647),
    ultima_alteracao: z
      .object({ tipo: z.enum(['inclusao', 'correcao', 'reversao']), em: instanteSchema })
      .strict()
      .nullable(),
  })
  .strict();

export const contatosFamiliaSchema = z
  .object({
    paciente_id: uuidSchema,
    contatos: z.array(contatoFamiliaSchema).max(limiteContatosFamilia),
  })
  .strict();

/** O valor segue a regra do contato do cadastro (e-mail válido; telefone só com dígitos e
 * pontuação comum). `comando_id` nasce na tela e se repete nos retries do mesmo pedido. */
export const comandoContatoFamiliaSchema = z.discriminatedUnion('acao', [
  z
    .object({ acao: z.literal('incluir'), contato: novoContatoSchema, comando_id: uuidSchema })
    .strict(),
  z
    .object({
      acao: z.literal('corrigir'),
      contato_id: uuidSchema,
      contato: novoContatoSchema,
      versao_esperada: z.number().int().min(1).max(2_147_483_646),
      comando_id: uuidSchema,
    })
    .strict(),
]);

export const alteracaoContatoFamiliaSchema = z
  .object({
    id: uuidSchema,
    contato_id: uuidSchema,
    contato_tipo: tipoContatoFamiliaSchema,
    tipo: z.enum(['inclusao', 'correcao', 'reversao']),
    criado_em: instanteSchema,
    valor_anterior: z.string().nullable(),
    valor_novo: z.string().nullable(),
    desfeita: z.boolean(),
    pode_desfazer: z.boolean(),
  })
  .strict();

export const historicoContatosFamiliaSchema = z
  .object({ itens: z.array(alteracaoContatoFamiliaSchema).max(20) })
  .strict();

export const desfazerContatoFamiliaSchema = z
  .object({ alteracao_id: uuidSchema, comando_id: uuidSchema })
  .strict();

export type ContatosFamilia = z.output<typeof contatosFamiliaSchema>;
export type ContatoFamilia = z.output<typeof contatoFamiliaSchema>;
export type ComandoContatoFamilia = z.output<typeof comandoContatoFamiliaSchema>;
export type AlteracaoContatoFamilia = z.output<typeof alteracaoContatoFamiliaSchema>;
export type HistoricoContatosFamilia = z.output<typeof historicoContatosFamiliaSchema>;
export type DesfazerContatoFamilia = z.output<typeof desfazerContatoFamiliaSchema>;
