import { z } from 'zod';

import { campoCifradoSchema, perfilSchema, uuidSchema, versaoSchema } from './comum.ts';
import { funcaoContaSchema } from './acessos.ts';

const emailSchema = z.string().trim().email().max(254);
const motivoSchema = z.string().trim().min(1).max(500);

/** Contratos de entrada, sem concessão de acesso ou ativação de rota. */
export const criarConviteFamiliarSchema = z
  .object({
    convite_id: uuidSchema,
    tentativa_id: uuidSchema,
    acesso_id: uuidSchema,
    autorizar_acesso: z.literal(true),
    paciente_id: uuidSchema,
    email: emailSchema,
    motivo: motivoSchema,
    /** `caixa`: e-mail da bancada (padrão). `link`: link copiável mostrado uma vez. */
    canal: z.enum(['caixa', 'link']).optional(),
  })
  .strict();

export const reenviarConviteFamiliarSchema = z.strictObject({
  reenviar: z.literal(true),
  convite_id: uuidSchema,
  tentativa_id: uuidSchema,
  canal: z.enum(['caixa', 'link']).optional(),
});

/** Revoga o link vigente do convite (a pré-autorização continua; gerar outro link é possível). */
export const revogarLinkConviteFamiliarSchema = z.strictObject({
  revogar_link: z.literal(true),
  convite_id: uuidSchema,
});

export const disponibilidadeConviteFamiliarSchema = z.strictObject({
  disponivel: z.literal(true),
  canais: z
    .array(z.enum(['caixa', 'link']))
    .min(1)
    .max(2),
});

export const linkConviteFamiliarSchema = z.strictObject({
  url: z
    .string()
    .max(512)
    .regex(/^https?:\/\/[^/?#]+\/convite-familiar\/#c=[A-Za-z0-9_-]{43}$/),
  expira_em: z.iso.datetime({ offset: true }),
});

export const envioConviteFamiliarSchema = z.enum(['enviado', 'falha', 'resultado_incerto']);
export const resultadoEnvioConviteFamiliarSchema = z.strictObject({
  convite_id: uuidSchema,
  envio: envioConviteFamiliarSchema,
  link: linkConviteFamiliarSchema.optional(),
});
export const resultadoRevogarLinkConviteFamiliarSchema = z.strictObject({
  convite_id: uuidSchema,
  revogado: z.boolean(),
});
export const conviteAdministrativoFamiliarSchema = z.strictObject({
  convite_id: uuidSchema,
  estado: z.enum(['pendente', 'enviado', 'falha', 'ativado']),
  email: emailSchema,
  envio_em_andamento: z.boolean(),
  reenvio_disponivel: z.boolean(),
  acesso_preautorizado_id: uuidSchema.nullable(),
  acesso_revogado_em: z.string().nullable(),
  /** Validade do link vigente, quando o convite tem um (canal de link). */
  link_expira_em: z.string().nullable().optional(),
});
export const listaConvitesAdministrativosFamiliarSchema = z.strictObject({
  itens: z.array(conviteAdministrativoFamiliarSchema),
});

export const estadoConviteFamiliarSchema = z.enum(['pendente', 'enviado', 'falha', 'ativado']);
export const ativarConviteFamiliarSchema = z
  .object({
    convite_id: uuidSchema,
    tipo: z.enum(['invite', 'recovery']),
    token_hash: z.string().regex(/^[a-f0-9]{64}$/i),
    senha: z.string().min(1).max(1024),
  })
  .strict();
// GoTrue gera o hexadecimal de SHA-224. Preserva também o formato de 64 do contrato preparado.
export const tokenHashConviteFamiliarSchema = z.string().regex(/^(?:[a-f0-9]{56}|[a-f0-9]{64})$/);

/** Prova de tentativa. O token Auth fica dentro do ticket cifrado. */
const identidadeDaTentativaFamiliar = z.strictObject({
  convite_id: uuidSchema,
  tentativa_id: uuidSchema,
  usuario_id: uuidSchema,
  expira_em: z.iso.datetime(),
});
const entradaFamiliarSchema = z.enum(['familiar', 'interno']);
export const dadosProvaConviteFamiliarSchema = z.discriminatedUnion('modo', [
  identidadeDaTentativaFamiliar.extend({
    modo: z.literal('nova'),
    token_hash: tokenHashConviteFamiliarSchema,
    token_tipo: z.enum(['invite', 'recovery']),
  }),
  identidadeDaTentativaFamiliar.extend({
    modo: z.literal('existente'),
    entrada: entradaFamiliarSchema,
  }),
]);
export const provaConviteFamiliarSchema = z.strictObject({
  convite_id: uuidSchema,
  modo: z.enum(['nova', 'existente']),
  entrada: entradaFamiliarSchema.optional(),
  selo: campoCifradoSchema,
});
export type DadosProvaConviteFamiliar = z.infer<typeof dadosProvaConviteFamiliarSchema>;
export type ProvaConviteFamiliar = z.infer<typeof provaConviteFamiliarSchema>;

export const ativarTentativaFamiliarSchema = z
  .strictObject({
    prova: provaConviteFamiliarSchema,
    senha: z.string().min(6).max(1024),
  })
  .refine(({ prova }) => prova.modo === 'nova');

export const destinoConviteFamiliarSchema = z.strictObject({
  paciente_id: uuidSchema,
  entrada: z.enum(['familiar', 'interno']),
});

export const resultadoAtivacaoFamiliarSchema = z
  .object({ ok: z.literal(true), usuario_id: uuidSchema })
  .strict();
// Recusa da ativação: link inválido, expirado, já usado, ou sem pré-autorização
// vigente da equipe. O motivo não é detalhado para não revelar o que existe.
export const recusaAtivacaoFamiliarSchema = z.object({ ok: z.literal(false) }).strict();

// Pré-autorizações familiares de um caso, para a tela administrativa. O e-mail viaja
// cifrado; decifrar é do servidor, como nas demais listas administrativas.
export const preautorizacaoFamiliarSchema = z
  .object({
    convite_id: uuidSchema,
    paciente_id: uuidSchema,
    estado: z.enum(['pendente', 'enviado', 'falha', 'ativado']),
    email: campoCifradoSchema,
    envio_em_andamento: z.boolean().optional(),
    reenvio_disponivel: z.boolean().optional(),
    criado_em: z.string().min(1),
    acesso_preautorizado_id: uuidSchema.nullable(),
    acesso_autorizado_em: z.string().min(1).nullable(),
    acesso_revogado_em: z.string().min(1).nullable(),
  })
  .strict();
export const listaPreautorizacoesFamiliaresSchema = z
  .object({ itens: z.array(preautorizacaoFamiliarSchema) })
  .strict();
// `acesso_id` é o `acesso_preautorizado_id` devolvido pela listagem: o motivo de
// revogação é cifrado com AAD ligada a esse registro, como toda revogação de acesso.
export const cancelarPreautorizacaoFamiliarSchema = z
  .object({ convite_id: uuidSchema, acesso_id: uuidSchema, motivo: motivoSchema })
  .strict();
export const respostaListaPreautorizacoesPrivadaSchema = z.union([
  z
    .object({
      ok: z.literal(true),
      dados: listaPreautorizacoesFamiliaresSchema,
      request_id: uuidSchema,
    })
    .strict(),
  z
    .object({
      ok: z.literal(false),
      erro: z.object({ codigo: z.string().min(1) }).strict(),
      request_id: uuidSchema,
    })
    .strict(),
]);
export const respostaCancelamentoPreautorizacaoPrivadaSchema = z.union([
  z
    .object({
      ok: z.literal(true),
      repeticao: z.boolean(),
      convite_id: uuidSchema,
      acessos_fechados: z.number().int().min(0).optional(),
      request_id: uuidSchema,
    })
    .strict(),
  z
    .object({
      ok: z.literal(false),
      erro: z.object({ codigo: z.string().min(1) }).strict(),
      request_id: uuidSchema,
    })
    .strict(),
]);

export const entradaVinculoFamiliarPrivadoSchema = z
  .object({
    operacao_id: uuidSchema,
    request_id: uuidSchema,
    paciente_id: uuidSchema,
    familiar_id: uuidSchema,
    motivo: motivoSchema,
  })
  .strict();

export const metodoConcessaoSchema = z.literal('google_workspace');
export const estadoConcessaoSchema = z.enum(['pendente', 'vinculada', 'revogada']);
export type EstadoConcessao = z.infer<typeof estadoConcessaoSchema>;

/** Nome da pessoa convidada para a equipe (M1b, decisão do dono de 13/12/2026): obrigatório no
 * convite novo. Caractere de controle ou de formatação (inclusive tab e quebra de linha) é
 * recusado; só os espaços são normalizados (bordas e repetidos). É o nome que a pessoa usa;
 * nunca é derivado do e-mail. */
export const nomePessoaEquipeSchema = z
  .string()
  .max(400)
  .regex(/^[^\p{Cc}\p{Cf}]*$/u)
  .transform((valor) => valor.replace(/\p{Zs}+/gu, ' ').trim())
  .pipe(z.string().min(2).max(120));

export const criarConcessaoEquipeSchema = z
  .object({
    nome: nomePessoaEquipeSchema,
    email: emailSchema,
    perfil: perfilSchema.exclude(['familia']),
    metodo: metodoConcessaoSchema,
    motivo: motivoSchema,
  })
  .strict();

/** Envelope da rota reservada; o contrato público de dados permanece independente. */
export const criarConcessaoEquipeReservadaSchema = z
  .object({
    entrada: criarConcessaoEquipeSchema,
    reserva_id: uuidSchema,
    geracao_reserva: z.number().int().positive().safe(),
  })
  .strict();

export const revogarConcessaoEquipeSchema = z
  .object({
    versao_esperada: versaoSchema,
    motivo: motivoSchema,
  })
  .strict();

export const atualizarAcessoUsuarioSchema = z
  .object({
    perfil: perfilSchema.exclude(['familia']).optional(),
    ativo: z.boolean().optional(),
    versao_esperada: versaoSchema,
    motivo: motivoSchema,
  })
  .strict()
  .refine(({ perfil, ativo }) => perfil !== undefined || ativo !== undefined, {
    message: 'Informe perfil ou estado ativo para alterar.',
  });

export const concessaoEquipeSchema = z
  .object({
    id: uuidSchema,
    perfil: perfilSchema.exclude(['familia']),
    metodo: metodoConcessaoSchema,
    estado: estadoConcessaoSchema,
    usuario_id: uuidSchema.nullable(),
    versao: versaoSchema,
  })
  .strict();

export const usuarioSessaoSchema = z
  .object({
    id: uuidSchema,
    perfil: perfilSchema,
    funcao: funcaoContaSchema.optional(),
    ativo: z.boolean(),
    versao: versaoSchema,
  })
  .strict();

export const capacidadeSchema = z.enum([
  'administrar_concessoes',
  'administrar_cadastro',
  'consultar_carteira_integral',
  'consultar_pacientes_vinculados',
  'consultar_auditoria',
]);

export const sessaoAtualSchema = z
  .object({
    usuario: usuarioSessaoSchema,
    capacidades: z.array(capacidadeSchema),
  })
  .strict();

/** Contexto nativo, não credencial: permite rejeitar mutações/saída de uma aba
 * antiga quando os cookies já pertencem a outro login. Autoridade fica no banco. */
export const sessaoNativaSchema = sessaoAtualSchema.extend({ session_id: uuidSchema }).strict();

/** Resposta de `POST /api/auth/renovar` (item 32). Nunca carrega token: o acesso e a
 * renovação ficam só no cookie HttpOnly. `expira_em` é o `exp` (segundos Unix) do token
 * de acesso vigente depois da chamada; serve apenas para a aba agendar a próxima renovação. */
export const renovacaoAcessoSchema = z
  .object({
    expira_em: z.number().int().positive(),
    renovado: z.boolean(),
  })
  .strict();

export const entradaSessaoRespostaSchema = z
  .object({
    sessao: sessaoAtualSchema,
    access_token: z.string().min(1).max(16_384),
    csrf: z.string().min(32).max(512),
    seletor_sessao: z
      .string()
      .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
  })
  .strict();

/** A prova é credencial temporária: só em memória, jamais em URL/cookie/log. */
export const entradaSessaoComProvaRespostaSchema = entradaSessaoRespostaSchema
  .extend({
    prova_sessao: z.string().regex(/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/),
    geracao_sessao: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  })
  .strict();

export const desafioGoogleRespostaSchema = z
  .object({
    desafio_id: uuidSchema,
    nonce_hash: z.string().min(32).max(256),
    csrf: z.string().min(32).max(512),
    seletor_desafio: z
      .string()
      .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
    expira_em: z.string().datetime({ offset: true }),
  })
  .strict();

export const entrarGoogleSchema = z
  .object({
    desafio_id: uuidSchema,
    credencial: z.string().min(1).max(16_384),
  })
  .strict();

export const solicitarRecuperacaoSchema = z.object({ email: emailSchema }).strict();

export const entrarTecnicoSchema = z
  .object({
    email: emailSchema,
    senha: z.string().min(1).max(1_024),
  })
  .strict();

export const entrarFamiliarSchema = entrarTecnicoSchema;

export const csrfSchema = z.string().min(32).max(512);

// CSRF via cabeçalho x-csrf, comparado com o cookie selado no servidor.
export const comandoSessaoSchema = z.object({}).strict();

export const saidaSessaoSchema = z
  .object({
    encerrada_localmente: z.literal(true),
    pendencia_externa: z.boolean(),
  })
  .strict();

/**
 * Fonte de autoridade: `usuario` determina o perfil atual. A concessão
 * vinculada espelha esse perfil na mesma transação e preserva a trilha.
 */
export const transicoesConcessao = {
  criar: { de: [], para: 'pendente' },
  vincular: { de: ['pendente'], para: 'vinculada' },
  alterarAcesso: { de: ['vinculada'], para: 'vinculada' },
  revogar: { de: ['pendente', 'vinculada'], para: 'revogada' },
  reconceder: { de: ['revogada'], para: 'pendente' },
} as const;

export type CriarConcessaoEquipe = z.infer<typeof criarConcessaoEquipeSchema>;
export type AtualizarAcessoUsuario = z.infer<typeof atualizarAcessoUsuarioSchema>;
