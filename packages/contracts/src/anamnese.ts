import { z } from 'zod';
import { uuidSchema } from './comum.ts';
import { campoCifradoSchema } from './rpc.ts';
import {
  limiteTextoOrientadoAnamnese,
  perguntaAnamneseSchema,
  valorDasEscolhas,
  type PerguntaOrientadaAnamnese,
} from './pergunta-anamnese.ts';

export const faixaEtariaAnamneseSchema = z.enum(['infantil', 'adolescente', 'adulto']);
export type FaixaEtariaAnamnese = z.infer<typeof faixaEtariaAnamneseSchema>;

const origemPreAnamneseSchema = z
  .object({
    relato_id: uuidSchema,
    versao: z.literal(1),
  })
  .strict();
/** 2B (jornada #59): referência imutável ao relato enviado pelo Portal e incorporado pelo CM.
 * Só o servidor a grava; a gravação comum nunca a aceita do navegador. */
const origemPortalSchema = origemPreAnamneseSchema;

/** Fonte e data são preservadas como fornecidas; validação ocorre na fronteira de entrada. */
export type RespostaAnamnese = {
  sugestao_etaria?: true;
  pergunta?: PerguntaOrientadaAnamnese;
} & (
  | {
      campo: string;
      estado: 'informado';
      valor: string;
      escolhas?: number[];
      fonte: string;
      data: string;
      origem_pre_anamnese?: z.infer<typeof origemPreAnamneseSchema>;
      origem_portal?: z.infer<typeof origemPortalSchema>;
    }
  | { campo: string; estado: 'desconhecido' | 'nao_se_aplica'; fonte: string; data: string }
  | { campo: string; estado: 'pendente' }
);

export type SecaoAnamnese = {
  id: string;
  camposEsperados: readonly string[];
  respostas: readonly RespostaAnamnese[];
};

/** Valida dados externos antes de calcular pendências; não valida critérios clínicos. */
export function validarSecoesAnamnese(
  entrada: unknown,
  { incluirOrigem = true } = {},
): SecaoAnamnese[] {
  const invalida = (): never => {
    throw new Error('Anamnese inválida.');
  };
  const objeto = (valor: unknown): Record<string, unknown> => {
    if (valor === null || typeof valor !== 'object' || Array.isArray(valor)) return invalida();
    return valor as Record<string, unknown>;
  };
  const texto = (valor: unknown): string =>
    typeof valor === 'string' && valor.trim().length > 0 ? valor : invalida();
  const data = (valor: unknown): string => {
    const resultado = texto(valor);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(resultado)) return invalida();
    const instante = new Date(`${resultado}T00:00:00Z`);
    if (Number.isNaN(instante.getTime()) || instante.toISOString().slice(0, 10) !== resultado)
      return invalida();
    return resultado;
  };
  if (!Array.isArray(entrada)) return invalida();
  const ids = new Set<string>();
  return entrada.map((item): SecaoAnamnese => {
    const secao = objeto(item);
    const id = texto(secao.id);
    if (ids.has(id)) return invalida();
    ids.add(id);
    if (!Array.isArray(secao.camposEsperados) || !Array.isArray(secao.respostas)) return invalida();
    const camposEsperados = secao.camposEsperados.map(texto);
    if (new Set(camposEsperados).size !== camposEsperados.length) return invalida();
    const campos = new Set<string>();
    const respostas = secao.respostas.map((itemResposta): RespostaAnamnese => {
      const resposta = objeto(itemResposta);
      const campo = texto(resposta.campo);
      if (campos.has(campo)) return invalida();
      campos.add(campo);
      const origemRoteiro =
        resposta.sugestao_etaria === undefined
          ? {}
          : { sugestao_etaria: z.literal(true).parse(resposta.sugestao_etaria) };
      const pergunta =
        resposta.pergunta === undefined
          ? undefined
          : perguntaAnamneseSchema.parse(resposta.pergunta);
      const definicao = pergunta ? { pergunta } : {};
      if (resposta.estado !== 'informado' && resposta.escolhas !== undefined) return invalida();
      switch (resposta.estado) {
        case 'pendente':
          return { campo, estado: 'pendente', ...origemRoteiro, ...definicao };
        case 'informado': {
          const valor = texto(resposta.valor);
          let escolhas: number[] | undefined;
          if (pergunta && pergunta.tipo !== 'texto') {
            escolhas = z
              .array(
                z
                  .number()
                  .int()
                  .min(0)
                  .max(pergunta.opcoes.length - 1),
              )
              .min(1)
              .max(pergunta.tipo === 'unica' ? 1 : pergunta.opcoes.length)
              .parse(resposta.escolhas);
            if (
              new Set(escolhas).size !== escolhas.length ||
              valor !== valorDasEscolhas(pergunta, escolhas)
            )
              return invalida();
          } else if (
            resposta.escolhas !== undefined ||
            (pergunta && valor.length > limiteTextoOrientadoAnamnese)
          ) {
            return invalida();
          }
          return {
            campo,
            estado: 'informado',
            ...origemRoteiro,
            ...definicao,
            valor,
            ...(escolhas ? { escolhas } : {}),
            fonte: texto(resposta.fonte),
            data: data(resposta.data),
            ...(!incluirOrigem || resposta.origem_pre_anamnese === undefined
              ? {}
              : {
                  origem_pre_anamnese: origemPreAnamneseSchema.parse(resposta.origem_pre_anamnese),
                }),
            ...(!incluirOrigem || resposta.origem_portal === undefined
              ? {}
              : { origem_portal: origemPortalSchema.parse(resposta.origem_portal) }),
          };
        }
        case 'desconhecido':
        case 'nao_se_aplica':
          return {
            campo,
            estado: resposta.estado,
            ...origemRoteiro,
            ...definicao,
            fonte: texto(resposta.fonte),
            data: data(resposta.data),
          };
        default:
          return invalida();
      }
    });
    return { id, camposEsperados, respostas };
  });
}

const esquemaSecoesAnamnese = (incluirOrigem: boolean) =>
  z.unknown().transform((entrada, ctx) => {
    try {
      return validarSecoesAnamnese(entrada, { incluirOrigem });
    } catch {
      ctx.addIssue({ code: 'custom', message: 'Anamnese inválida.' });
      return z.NEVER;
    }
  });

export const secoesAnamneseSchema = esquemaSecoesAnamnese(true);

const versaoAnamneseSchema = z.number().int().min(0).max(2_147_483_647);

/** Cursor exclusivo; ausência inicia pela versão mais recente. */
export const consultarHistoricoAnamneseSchema = z
  .object({ antes_versao: versaoAnamneseSchema.min(1).optional() })
  .strict();

export const salvarAnamneseSchema = z
  .object({
    versao_esperada: versaoAnamneseSchema.max(2_147_483_646),
    // A origem persistida é derivada pelo servidor.
    secoes: esquemaSecoesAnamnese(false),
  })
  .strict();

export const anamneseSchema = z
  .object({
    versao: versaoAnamneseSchema,
    secoes: secoesAnamneseSchema,
    criado_por_usuario_id: uuidSchema.optional(),
    criado_em: z.iso.datetime({ offset: true }).optional(),
  })
  .strict();

export type SalvarAnamnese = z.output<typeof salvarAnamneseSchema>;
export type Anamnese = z.output<typeof anamneseSchema>;

/** Resposta privada do banco; não constitui rota HTTP pública. */
export const respostaAnamnesePrivadaSchema = z.discriminatedUnion('ok', [
  z
    .object({
      ok: z.literal(true),
      repeticao: z.boolean(),
      pode_editar: z.boolean().optional(),
      nascimento_cifrado: campoCifradoSchema.nullable().optional(),
      dados: z
        .object({
          registro_id: uuidSchema,
          paciente_id: uuidSchema,
          versao: versaoAnamneseSchema.min(1),
          conteudo: campoCifradoSchema,
          criado_por_usuario_id: uuidSchema.optional(),
          criado_em: z.iso.datetime({ offset: true }).optional(),
        })
        .strict()
        .nullable(),
      request_id: uuidSchema,
    })
    .strict(),
  z
    .object({
      ok: z.literal(false),
      erro: z
        .object({ codigo: z.enum(['sem_permissao', 'conflito', 'conflito_idempotencia']) })
        .strict(),
      request_id: uuidSchema,
    })
    .strict(),
]);
