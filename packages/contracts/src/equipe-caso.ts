import { z } from 'zod';
import { uuidSchema } from './comum.ts';

/** J4b (FR-103): catálogo de profissionais para o Case Manager responsável escolher a quem
 * conceder acesso ao caso. Domínio `equipe-caso` da agregadora `api` (exceção E12). O banco
 * confere a alçada (`cadastro.gere_caso`) a cada leitura; a lista de vínculos e as operações de
 * conceder e revogar seguem nas rotas existentes, com o mesmo gate. */

export const caminhoEquipeCatalogo = '/api/pacientes/:paciente_id/equipe-catalogo';

export function caminhoEquipeCatalogoDe(pacienteId: string): string {
  return caminhoEquipeCatalogo.replace(':paciente_id', encodeURIComponent(pacienteId));
}

/** Nome exibível (o nome gerenciado ou a parte local do e-mail institucional); `null` quando
 * não decifra: a tela mostra a identificação como indisponível, nunca o identificador. */
export const profissionalCatalogoSchema = z
  .object({
    id: uuidSchema,
    nome: z.string().min(1).max(300).nullable(),
    /** Ativo com concessão vinculada: pode receber acesso agora. */
    elegivel: z.boolean(),
    /** Gere o caso (titular ou substituto vigente): o vínculo dele fica com a Administradora. */
    gestor: z.boolean(),
  })
  .strict();

export const equipeCatalogoSchema = z
  .object({ profissionais: z.array(profissionalCatalogoSchema).max(500) })
  .strict();
export type EquipeCatalogo = z.infer<typeof equipeCatalogoSchema>;
