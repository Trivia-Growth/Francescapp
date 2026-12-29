import { z } from 'zod';
import { compromissoFamiliaSchema } from './compromisso-caso.ts';
import { campoCifradoSchema, uuidSchema } from './comum.ts';

export const caminhoPortalFamilia = '/api/familiar/pacientes/:paciente_id/portal';

const tipo = z.enum(['orientacao', 'documento', 'diario']);
export const instantePortalFamiliaSchema = z.iso.datetime({ offset: true });
export const cursorPortalFamiliaSchema = z
  .object({
    corte: instantePortalFamiliaSchema,
    instante: instantePortalFamiliaSchema,
    tipo,
    id: uuidSchema,
    mac: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict();

const publicacao = z
  .object({ tipo, id: uuidSchema, publicado_em: instantePortalFamiliaSchema, novo: z.boolean() })
  .strict();

const feed = z
  .object({
    paciente_id: uuidSchema,
    itens: z.array(publicacao).max(20),
    corte: instantePortalFamiliaSchema,
    equipe: z.tuple([]),
  })
  .strict();

export const feedPortalFamiliaRpcSchema = feed.extend({
  proximo_cursor: cursorPortalFamiliaSchema.nullable(),
});
export const feedPortalFamiliaSchema = feed.extend({
  pedidos_acesso_disponiveis: z.boolean().optional(),
  proximo_cursor: z.string().min(1).max(400).nullable(),
});
export const marcaPortalFamiliaSchema = z
  .object({ paciente_id: uuidSchema, visto_ate: instantePortalFamiliaSchema })
  .strict();
export const erroPortalFamiliaRpcSchema = z
  .object({
    erro: z
      .object({
        codigo: z.enum(['nao_autenticado', 'sem_permissao', 'nao_encontrado', 'entrada_invalida']),
      })
      .strict(),
  })
  .strict();

export type FeedPortalFamilia = z.output<typeof feedPortalFamiliaSchema>;

export const caminhoAcompanhamentoFamilia = '/api/familiar/pacientes/:paciente_id/acompanhamento';
export const caminhoPublicacoesFamilia = '/api/pacientes/:paciente_id/publicacoes-familia';
export const caminhoUltimoTurnoCompartilhado =
  '/api/pacientes/:paciente_id/ultimo-turno-compartilhado';

const fotoWebp = z
  .string()
  .min(24)
  .max(18000)
  .regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/);
const texto = (limite: number) => z.string().trim().min(1).max(limite);
const identidade = z
  .object({
    foto: fotoWebp.nullable(),
    exibir_idade: z.boolean(),
    condicao: texto(80).nullable(),
    modalidade: texto(80).nullable(),
  })
  .strict();
const compromisso = z
  .object({
    titulo: texto(120),
    inicio: instantePortalFamiliaSchema,
    fim: instantePortalFamiliaSchema.nullable(),
    profissional: texto(100).nullable(),
  })
  .strict();
const recado = z.object({ texto: texto(1000) }).strict();
const tipos = z.enum(['identidade', 'compromisso', 'recado']);
const versaoPublicacao = z.number().int().min(1).max(2_147_483_647);
const comandoPublicacao = {
  id: uuidSchema,
  comando_id: uuidSchema,
  // 0 cria a publicação; a RPC confere a versão vigente sob a trava do caso.
  versao_esperada: z.number().int().min(0).max(2_147_483_646),
};
const operacao = { ...comandoPublicacao, visivel: z.boolean().default(false) };
const versaoVigentePublicacao = z.number().int().min(0).max(2_147_483_647);
/** O 409 de versão traz a versão vigente para quem já passou pela alçada da publicação. */
export const erroGravarPublicacaoFamiliaRpcSchema = z
  .object({
    erro: z.union([
      z
        .object({ codigo: z.literal('conflito_versao'), versao_atual: versaoVigentePublicacao })
        .strict(),
      z.object({ codigo: z.literal('conflito_idempotencia') }).strict(),
    ]),
  })
  .strict();
export const conflitoVersaoPublicacaoFamiliaSchema = z
  .object({
    erro: z
      .object({
        codigo: z.literal('conflito_versao'),
        mensagem: z.string(),
        versao_atual: versaoVigentePublicacao,
      })
      .strict(),
    request_id: uuidSchema,
  })
  .strict();
export const gravarPublicacaoFamiliaSchema = z.discriminatedUnion('tipo', [
  z.object({ ...operacao, tipo: z.literal('identidade'), dados: identidade }).strict(),
  z.object({ ...operacao, tipo: z.literal('compromisso'), dados: compromisso }).strict(),
  z.object({ ...operacao, tipo: z.literal('recado'), dados: recado }).strict(),
  z.object({ ...comandoPublicacao, tipo: z.literal('retirar') }).strict(),
]);
export const publicacaoFamiliaConfirmadaSchema = z
  .object({ id: uuidSchema, versao: versaoPublicacao })
  .strict();
export const dadosPublicacaoFamilia = { identidade, compromisso, recado };
const registroCifrado = z
  .object({
    id: uuidSchema,
    revisao_id: uuidSchema,
    tipo: tipos,
    publicado_em: instantePortalFamiliaSchema,
    conteudo: campoCifradoSchema,
  })
  .strict();
export const acompanhamentoFamiliaRpcSchema = z
  .object({
    paciente_id: uuidSchema,
    nascimento: campoCifradoSchema.nullable(),
    publicacoes: z.array(registroCifrado).max(96),
    retorno: z
      .object({
        instante: instantePortalFamiliaSchema,
        diario_registro_id: uuidSchema,
        registro_id: uuidSchema,
        versao: versaoPublicacao,
        conteudo: campoCifradoSchema,
      })
      .strict()
      .nullable(),
  })
  .strict();

export const acompanhamentoFamiliaSchema = z
  .object({
    paciente_id: uuidSchema,
    identidade: identidade
      .omit({ exibir_idade: true })
      .extend({
        idade: z.number().int().min(0).max(130).nullable(),
      })
      .nullable(),
    // J5: os compromissos do caso visíveis à família entram junto das publicações manuais antigas.
    compromissos: z
      .array(compromisso.extend({ id: uuidSchema, caso: compromissoFamiliaSchema.optional() }))
      .max(120),
    recados: z
      .array(recado.extend({ id: uuidSchema, instante: instantePortalFamiliaSchema }))
      .max(35),
    retorno: z
      .object({
        instante: instantePortalFamiliaSchema,
        diario_registro_id: uuidSchema,
        trecho: texto(240),
      })
      .strict()
      .nullable(),
  })
  .strict();

export const ultimoTurnoCompartilhadoSchema = z
  .object({
    profissional: texto(300).nullable(),
    instante: instantePortalFamiliaSchema,
    descricao: texto(12000),
  })
  .strict()
  .nullable();

export type AcompanhamentoFamilia = z.output<typeof acompanhamentoFamiliaSchema>;
export type UltimoTurnoCompartilhado = z.output<typeof ultimoTurnoCompartilhadoSchema>;
