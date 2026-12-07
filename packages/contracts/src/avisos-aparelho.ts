import { z } from 'zod';

export const caminhoAvisosAparelho = '/api/avisos/aparelho';

/** Tipos fixos por perfil (decisão do dono, 06/12/2026). O texto de cada um vive no service
 * worker (`web/public/avisos-aparelho-sw.js`); a mensagem leva só o tipo e a rota. */
export const tipoAvisoAparelhoSchema = z.enum([
  'equipe_respondeu',
  'relatorio_mes',
  'compromisso_confirmado',
  'compromisso_remarcado',
  'remarcacao_expirada',
  'familia_relatou',
  'caso_atencao',
  'tarefa_atribuida',
  'turno_aberto',
  'resumo_atencao',
]);

/** Rota interna do app, sem nome nem texto: `#home` ou `#paciente/<uuid>/<seção>[/<uuid>]`. */
export const rotaAvisoAparelhoSchema = z
  .string()
  .regex(/^#(home|paciente\/[0-9a-f-]{36}\/[a-z-]{1,24}(\/[0-9a-f-]{36})?)$/);

const endpointSchema = z.string().min(1).max(1024);
/** Chave pública do aparelho (P-256 não comprimida) e segredo, em base64url. */
export const inscricaoAparelhoSchema = z
  .object({
    endpoint: endpointSchema,
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}$/),
    segredo: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  })
  .strict();

export const pedidoAvisosAparelhoSchema = z.discriminatedUnion('acao', [
  z.object({ acao: z.literal('consultar'), endpoint: endpointSchema.optional() }).strict(),
  z.object({ acao: z.literal('inscrever'), inscricao: inscricaoAparelhoSchema }).strict(),
  z.object({ acao: z.literal('remover'), endpoint: endpointSchema }).strict(),
]);

export const estadoAvisosAparelhoSchema = z
  .object({ ativo: z.boolean(), inscrito: z.boolean(), chave_publica: z.string().nullable() })
  .strict();

export type TipoAvisoAparelho = z.output<typeof tipoAvisoAparelhoSchema>;
export type PedidoAvisosAparelho = z.output<typeof pedidoAvisosAparelhoSchema>;
export type EstadoAvisosAparelho = z.output<typeof estadoAvisosAparelhoSchema>;
