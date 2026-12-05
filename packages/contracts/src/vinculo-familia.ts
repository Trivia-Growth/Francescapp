import { z } from 'zod';
import { uuidSchema } from './comum.ts';

/** Orca 27 · Acesso da família pela equipe. Domínio `vinculo-familia` da agregadora `api`
 * (exceção E12). A Administradora, ou o CM responsável pelo caso (decisão D3), vincula uma
 * conta Família já ativa ao caso pelo e-mail dela e encerra esse vínculo. Quem autoriza é a
 * RPC `api.vinculo_familia`; a conta é encontrada no banco pelo HMAC do e-mail, nunca por id
 * enviado pelo navegador. Não destrava o convite por e-mail. */

export const caminhosVinculoFamilia = Object.freeze({
  vinculos: '/api/vinculo-familia',
  revogacao: '/api/vinculo-familia/revogacao',
});

const motivo = z.string().trim().min(1).max(500);

export const consultaVinculosFamiliaSchema = z.object({ paciente_id: uuidSchema }).strict();
export type ConsultaVinculosFamilia = z.infer<typeof consultaVinculosFamiliaSchema>;

/** `acesso_id` é gerado pelo navegador por envio: repetir o mesmo pedido não duplica. */
export const vincularFamiliaSchema = z
  .object({
    paciente_id: uuidSchema,
    acesso_id: uuidSchema,
    email: z.string().trim().email().max(254),
    motivo,
  })
  .strict();
export type VincularFamilia = z.infer<typeof vincularFamiliaSchema>;

export const revogarVinculoFamiliaSchema = z
  .object({ paciente_id: uuidSchema, acesso_id: uuidSchema, motivo })
  .strict();
export type RevogarVinculoFamilia = z.infer<typeof revogarVinculoFamiliaSchema>;

const instante = z.iso.datetime({ offset: true });

export const vinculoFamiliaSchema = z
  .object({
    acesso_id: uuidSchema,
    /** Nulo quando a conta não veio da tela Acessos (conta antiga) ou não decifrou. */
    nome: z.string().min(1).max(300).nullable(),
    email: z.string().min(3).max(254).nullable(),
    concedido_em: instante,
    revogada_em: instante.nullable(),
  })
  .strict();
export type VinculoFamilia = z.infer<typeof vinculoFamiliaSchema>;

export const listaVinculosFamiliaSchema = z
  .object({ itens: z.array(vinculoFamiliaSchema).max(100) })
  .strict();

export const resultadoVinculoFamiliaSchema = z
  .object({ acesso_id: uuidSchema, repeticao: z.boolean() })
  .strict();
