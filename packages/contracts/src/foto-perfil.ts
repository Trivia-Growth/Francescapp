import { z } from 'zod';
import { campoCifradoSchema, formatoCifraSchema, uuidSchema } from './comum.ts';
import { webpValido } from './retrato-webp.ts';

export const caminhosFotoPerfil = {
  propria: '/api/perfil/foto',
  equipe: '/api/admin/concessoes-equipe/:usuario_id/foto',
  paciente: '/api/pacientes/:paciente_id/foto-identificacao',
} as const;

export type EscopoFotoPerfil = keyof typeof caminhosFotoPerfil;
export type AlvoFotoPerfil = { escopo: 'propria' } | { escopo: 'equipe' | 'paciente'; id: string };

export const limiteFotoPerfil = 18_000;
export const fotoPerfilStringSchema = z.string().max(limiteFotoPerfil).refine(webpValido);
export const gravarFotoPerfilSchema = z
  .object({
    operacao_id: uuidSchema,
    revisao_esperada: uuidSchema.nullable(),
    foto: fotoPerfilStringSchema.nullable(),
  })
  .strict();

export const fotoPerfilSchema = z
  .object({
    revisao: uuidSchema.nullable(),
    foto: fotoPerfilStringSchema.nullable(),
  })
  .strict();

export const fotoPerfilCifradaSchema = z
  .object({
    revisao: uuidSchema.nullable(),
    conteudo: campoCifradoSchema.nullable(),
  })
  .strict();

export const aadFotoPerfilSchema = z
  .object({
    tabela: z.literal('identidade.foto_perfil'),
    registro_id: uuidSchema,
    alvo_id: uuidSchema,
    campo: z.enum(['equipe', 'paciente']),
    formato: formatoCifraSchema,
  })
  .strict();

export type FotoPerfil = z.output<typeof fotoPerfilSchema>;
export type GravarFotoPerfil = z.output<typeof gravarFotoPerfilSchema>;
