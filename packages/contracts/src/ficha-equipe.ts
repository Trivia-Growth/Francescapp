import { z } from 'zod';
import { campoCifradoSchema, uuidSchema } from './comum.ts';
import { dadosPublicacaoFamilia, instantePortalFamiliaSchema } from './portal-familia.ts';

export const caminhosFichaEquipe = {
  retrato: '/api/pacientes/:paciente_id/retrato-equipe',
  relatos: '/api/pacientes/:paciente_id/previa-relatos',
} as const;

export const retratoEquipeSchema = dadosPublicacaoFamilia.identidade.pick({ foto: true });

const nomeAutor = z.string().trim().min(1).max(300);
export const relatosEquipeSchema = z
  .array(
    z
      .object({
        diario_registro_id: uuidSchema,
        instante: instantePortalFamiliaSchema,
        autor: z.object({ id: uuidSchema, nome: nomeAutor.nullable() }).strict(),
        trecho: z.string().min(1).max(240),
      })
      .strict(),
  )
  .max(3);

const dadosRetratoRpc = z
  .object({
    revisao_id: uuidSchema,
    conteudo: campoCifradoSchema,
  })
  .strict()
  .nullable();

const dadosRelatosRpc = z
  .array(
    z
      .object({
        diario_registro_id: uuidSchema,
        registro_id: uuidSchema,
        instante: instantePortalFamiliaSchema,
        versao: z.number().int().positive(),
        autor_id: uuidSchema,
        // Uma identidade legada sem envelope conserva a autoria do relato pelo ID.
        autor: z
          .object({ operacao_id: uuidSchema, nome: campoCifradoSchema })
          .strict()
          .nullable()
          .catch(null),
        conteudo: campoCifradoSchema,
      })
      .strict(),
  )
  .max(3);

export const fichaEquipeRpcSchemas = {
  retrato: z.object({ paciente_id: uuidSchema, dados: dadosRetratoRpc }).strict(),
  relatos: z.object({ paciente_id: uuidSchema, dados: dadosRelatosRpc }).strict(),
};

export type RelatosEquipe = z.output<typeof relatosEquipeSchema>;
