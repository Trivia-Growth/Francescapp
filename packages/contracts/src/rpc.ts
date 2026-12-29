import { metadadosAadExecucaoTurnoSchema } from './turno-execucao.ts';
import { z } from 'zod';
import { eventoAuditoriaSchema } from './auditoria.ts';
import { aadCirculoSchema } from './circulo-familiar.ts';
import { aadAlteracaoCadastroFamiliaSchema } from './cadastro-familia.ts';
import { aadCadastroRelatoPortalSchema } from './cadastro-relato-portal.ts';
import { resumoCarteiraSchema, vinculoPacienteSchema } from './cadastro.ts';

import {
  base64UrlSchema,
  campoCifradoSchema,
  chaveIdempotenciaSchema,
  codigoErroSchema,
  cursorSchema,
  formatoCifraSchema,
  keyIdSchema,
  limitePaginaSchema,
  perfilSchema,
  uuidSchema,
  versaoSchema,
} from './comum.ts';
import { estadoConcessaoSchema } from './identidade.ts';
import {
  comprovanteDespesaSchema,
  linhaApuracaoSchema,
  valorCentavosSchema,
} from './financeiro.ts';
import { sinalCarteiraSchema } from './pendencia.ts';
import { aadFotoPerfilSchema } from './foto-perfil.ts';

// Reexportados de `comum.ts`: quem já importava daqui continua importando daqui. A definição
// mudou de lugar para quebrar o ciclo `identidade.ts` <-> `rpc.ts`.
export { base64UrlSchema, campoCifradoSchema, formatoCifraSchema } from './comum.ts';

const instanteSchema = z.string().datetime({ offset: true });
export const reservaReenvioFamiliarSchema = z
  .object({
    ok: z.literal(true),
    repeticao: z.boolean(),
    convite_id: uuidSchema,
    tentativa_id: uuidSchema,
    email_cifrado: campoCifradoSchema,
  })
  .strict();
const metadadosAadCamposSchema = z
  .object({
    tabela: z.enum([
      'cadastro.paciente',
      'cadastro.contato_paciente',
      'cadastro.pessoa_relacionada',
      'cadastro.relacao_paciente',
      'auditoria.evento',
    ]),
    registro_id: uuidSchema,
    campo: z.string().min(1).max(80),
    formato: formatoCifraSchema,
  })
  .strict();

/** A exceção técnica do bootstrap reutiliza o envelope de motivo da concessão. */
export const metadadosAadConcessaoSchema = z
  .object({
    tabela: z.enum(['identidade.concessao_equipe', 'identidade.convite_familiar']),
    registro_id: uuidSchema,
    campo: z.enum(['email', 'motivo']),
    formato: formatoCifraSchema,
  })
  .strict();

/** Nome da pessoa da equipe (M1b), ligado à linha da concessão. Só `concessao_equipe`: o convite
 * familiar não tem nome por este caminho. */
export const metadadosAadNomeConcessaoSchema = z
  .object({
    tabela: z.literal('identidade.concessao_equipe'),
    registro_id: uuidSchema,
    campo: z.literal('nome'),
    formato: formatoCifraSchema,
  })
  .strict();

/** Nome cifrado como as listas da Administração o devolvem quando pedido (`com_nome`): o da
 * concessão; sem ele, o da conta de Acessos (AAD da linha do acesso); `null` se não houver. */
export const nomeEquipeCifradoSchema = z
  .discriminatedUnion('origem', [
    z.object({ origem: z.literal('concessao'), cifra: campoCifradoSchema }).strict(),
    z
      .object({ origem: z.literal('acesso'), operacao_id: uuidSchema, cifra: campoCifradoSchema })
      .strict(),
  ])
  .nullable();

const metadadosAadAcessoPacienteSchema = z
  .object({
    tabela: z.literal('cadastro.acesso_paciente'),
    registro_id: uuidSchema,
    campo: z.enum(['motivo_concessao', 'motivo_revogacao']),
    formato: formatoCifraSchema,
  })
  .strict();

const metadadosAadSessaoSchema = z
  .object({
    tabela: z.literal('identidade.sessao'),
    registro_id: uuidSchema,
    usuario_id: uuidSchema,
    campo: z.literal('refresh_token'),
    formato: formatoCifraSchema,
  })
  .strict();

const metadadosAadAnamneseSchema = z
  .object({
    tabela: z.literal('cadastro.anamnese_versao'),
    paciente_id: uuidSchema,
    registro_id: uuidSchema,
    versao: z.number().int().min(1).max(2147483647),
    campo: z.literal('conteudo'),
    formato: formatoCifraSchema,
  })
  .strict();

const metadadosAadPreAnamneseSchema = metadadosAadAnamneseSchema.extend({
  tabela: z.literal('cadastro.pre_anamnese_link'),
  versao: z.literal(1),
});

const metadadosAadPlanoSchema = z
  .object({
    tabela: z.literal('cadastro.objetivo_cuidado_versao'),
    paciente_id: uuidSchema,
    objetivo_id: uuidSchema,
    registro_id: uuidSchema,
    versao: z.number().int().min(1).max(2147483647),
    campo: z.literal('conteudo'),
    formato: formatoCifraSchema,
  })
  .strict();

const metadadosAadTarefaSchema = z
  .object({
    tabela: z.literal('cadastro.tarefa_cuidado_versao'),
    paciente_id: uuidSchema,
    tarefa_id: uuidSchema,
    registro_id: uuidSchema,
    versao: z.number().int().min(1).max(2147483647),
    campo: z.literal('conteudo'),
    formato: formatoCifraSchema,
  })
  .strict();

const metadadosAadDiarioSchema = z
  .object({
    tabela: z.literal('cadastro.diario_rascunho_textual'),
    paciente_id: uuidSchema,
    autor_usuario_id: uuidSchema,
    registro_id: uuidSchema,
    versao: z.number().int().min(1).max(2147483647),
    campo: z.literal('conteudo'),
    formato: formatoCifraSchema,
  })
  .strict();

/** FR-012: cada versão do registro do diário tem dois textos cifrados — o conteúdo e, na
 * retificação, a justificativa. `campo` entra na ligação para que um não possa ser lido no
 * lugar do outro, e `diario_registro_id` prende a versão ao registro a que pertence. */
const metadadosAadDiarioRegistroSchema = z
  .object({
    tabela: z.literal('cadastro.diario_registro_versao'),
    paciente_id: uuidSchema,
    diario_registro_id: uuidSchema,
    registro_id: uuidSchema,
    versao: z.number().int().min(1).max(2147483647),
    campo: z.enum(['conteudo', 'justificativa']),
    formato: formatoCifraSchema,
  })
  .strict();

const metadadosAadEncaminhamentoSchema = z
  .object({
    tabela: z.literal('cadastro.encaminhamento_versao'),
    paciente_id: uuidSchema,
    encaminhamento_id: uuidSchema,
    registro_id: uuidSchema,
    versao: z.number().int().min(1).max(2147483647),
    campo: z.literal('conteudo'),
    formato: formatoCifraSchema,
  })
  .strict();

const metadadosAadOrientacaoSchema = z
  .object({
    tabela: z.literal('cadastro.orientacao_versao'),
    paciente_id: uuidSchema,
    orientacao_id: uuidSchema,
    registro_id: uuidSchema,
    versao: z.number().int().min(1).max(2147483647),
    campo: z.literal('conteudo'),
    formato: formatoCifraSchema,
  })
  .strict();

const metadadosAadSaudeSchema = z
  .object({
    tabela: z.literal('cadastro.saude_versao'),
    paciente_id: uuidSchema,
    registro_id: uuidSchema,
    versao: z.number().int().min(1).max(2147483647),
    campo: z.literal('conteudo'),
    formato: formatoCifraSchema,
  })
  .strict();

const metadadosAadDocumentoCasoSchema = z
  .object({
    tabela: z.literal('cadastro.documento_caso_versao'),
    paciente_id: uuidSchema,
    registro_id: uuidSchema,
    versao: z.number().int().min(1).max(2147483647),
    campo: z.literal('conteudo'),
    formato: formatoCifraSchema,
  })
  .strict();

// J11 · FR-109: texto do relatório mensal, ligado à linha da versão e ao caso.
const metadadosAadRelatorioMensalSchema = z
  .object({
    tabela: z.literal('cadastro.relatorio_mensal_familia_versao'),
    paciente_id: uuidSchema,
    registro_id: uuidSchema,
    versao: z.number().int().min(1).max(2147483647),
    campo: z.literal('conteudo'),
    formato: formatoCifraSchema,
  })
  .strict();

const metadadosAadContextoCuidadoSchema = z
  .object({
    tabela: z.literal('cadastro.contexto_cuidado_versao'),
    paciente_id: uuidSchema,
    registro_id: uuidSchema,
    versao: z.number().int().min(1).max(2147483647),
    campo: z.literal('conteudo'),
    formato: formatoCifraSchema,
  })
  .strict();

const metadadosAadRedeCuidadoSchema = z
  .object({
    tabela: z.literal('cadastro.rede_cuidado_versao'),
    paciente_id: uuidSchema,
    registro_id: uuidSchema,
    versao: z.number().int().min(1).max(2147483647),
    campo: z.literal('conteudo'),
    formato: formatoCifraSchema,
  })
  .strict();

/** FR-020. O plano de crise é documento versionado por paciente, como os demais;
 * a tabela entra na ligação para que o envelope de um não sirva para outro. */
const metadadosAadPlanoCriseSchema = z
  .object({
    tabela: z.literal('cadastro.plano_crise_versao'),
    paciente_id: uuidSchema,
    registro_id: uuidSchema,
    versao: z.number().int().min(1).max(2147483647),
    campo: z.literal('conteudo'),
    formato: formatoCifraSchema,
  })
  .strict();

/** FR-010. Um áudio não cabe num envelope só: a cifra compartilhada limita o texto
 * cifrado a 32 KiB, então o áudio viaja em partes numeradas. `parte` entra na ligação
 * para que uma parte não possa ser trocada por outra, nem reordenada, nem movida para
 * outro áudio. Campos de texto (`transcricao`, `texto_revisado`) usam `parte = 0`. */
const metadadosAadAudioTranscricaoSchema = z
  .object({
    tabela: z.literal('cadastro.audio_transcricao'),
    paciente_id: uuidSchema,
    registro_id: uuidSchema,
    parte: z.number().int().min(0).max(64),
    campo: z.enum(['audio', 'transcricao', 'texto_revisado']),
    formato: formatoCifraSchema,
  })
  .strict();

/** FR-040. Solicitação do titular. Dois campos de texto livre sobre pessoa identificada no
 * mesmo registro — o pedido e o fundamento da resposta —, por isso `campo` entra na ligação:
 * sem ele, o envelope da descrição serviria no lugar do da resposta. `versao` acompanha a
 * evolução da linha (1 no registro, 2 na resposta). */
const metadadosAadSolicitacaoTitularSchema = z
  .object({
    tabela: z.literal('cadastro.solicitacao_titular'),
    paciente_id: uuidSchema,
    registro_id: uuidSchema,
    versao: z.number().int().min(1).max(2147483647),
    campo: z.enum(['descricao', 'resposta']),
    formato: formatoCifraSchema,
  })
  .strict();

/** FR-032: destinatário e propósito da exportação são dados de terceiro; `observacao` é a
 * nota de entrega/conferência de FR-033. O `campo` entra no AAD para que um envelope não
 * possa ser remontado como se fosse outro campo da mesma exportação. */
const metadadosAadExportacaoSchema = z
  .object({
    tabela: z.enum(['cadastro.exportacao_caso', 'cadastro.exportacao_entrega']),
    paciente_id: uuidSchema,
    registro_id: uuidSchema,
    versao: z.number().int().min(1).max(2147483647),
    campo: z.enum(['destinatario', 'proposito', 'observacao']),
    formato: formatoCifraSchema,
  })
  .strict();

export const metadadosAadEscalaTurnoSchema = z
  .object({
    tabela: z.literal('cadastro.turno_escala_versao'),
    paciente_id: uuidSchema,
    escala_id: uuidSchema,
    versao: z.number().int().positive(),
    campo: z.literal('motivo'),
    formato: z.literal(1),
  })
  .strict();

export const metadadosAadAcessoGerenciadoSchema = z
  .object({
    tabela: z.literal('identidade.acesso_gerenciado'),
    registro_id: uuidSchema,
    campo: z.enum(['nome', 'email', 'motivo']),
    formato: formatoCifraSchema,
  })
  .strict();

/** Orca 27. Motivo da revogação/reativação de conta gerenciada: `registro_id` é o id da linha do
 *  histórico, o mesmo do evento de auditoria (que leva o motivo sob AAD de `auditoria.evento`). */
export const metadadosAadRevogacaoAcessoSchema = z
  .object({
    tabela: z.literal('identidade.revogacao_acesso_gerenciado'),
    registro_id: uuidSchema,
    campo: z.literal('motivo'),
    formato: formatoCifraSchema,
  })
  .strict();

/** FR-024. Observação livre do registro de realização do compromisso. `registro_id` e
 * `versao` entram na ligação porque o registro é append-only: a observação de uma versão
 * não pode ser remontada como se fosse a de outra versão do mesmo compromisso. */
export const metadadosAadRealizacaoCompromissoSchema = z
  .object({
    tabela: z.literal('cadastro.realizacao_compromisso'),
    registro_id: uuidSchema,
    versao: z.number().int().min(1).max(2147483647),
    campo: z.literal('observacao'),
    formato: formatoCifraSchema,
  })
  .strict();

/** FR-037. Motivo da substituição temporária da case manager e motivo do encerramento
 * antecipado. Mesma forma genérica do repositório — `{tabela, registro_id, campo, formato}` —,
 * com `registro_id` na chave primária da linha (`cadastro.substituicao_case_manager.id`), que
 * é conhecida antes da cifra nos dois caminhos de escrita. `campo` entra na ligação porque a
 * mesma linha guarda dois textos cifrados: sem isso o envelope do motivo do registro seria
 * aceito no lugar do motivo do encerramento. A linha é append-only com uma única transição
 * nomeada, então `versao` seria redundante com `id`. Não há convenção própria aqui. */
export const metadadosAadSubstituicaoCmSchema = z
  .object({
    tabela: z.literal('cadastro.substituicao_case_manager'),
    registro_id: uuidSchema,
    campo: z.enum(['motivo', 'motivo_encerramento']),
    formato: formatoCifraSchema,
  })
  .strict();

/** AAD do financeiro do cuidado (FR-068/FR-069). As duas tabelas usam a forma genérica do
 * repositório — `{tabela, registro_id, campo, formato}` —, com `registro_id` na chave
 * primária da linha: `valor_id` no valor acordado, `id` no lançamento de despesa. Não existe
 * segunda convenção de AAD aqui. */
export const metadadosAadFinanceiroValorSchema = z
  .object({
    tabela: z.literal('financeiro.valor_acordado_turno'),
    registro_id: uuidSchema,
    campo: z.literal('motivo'),
    formato: formatoCifraSchema,
  })
  .strict();

/** `registro_id` é o `id` da linha, não o `despesa_id` do lançamento: a tabela é append-only
 * por `(despesa_id, versao)` e cada versão é uma linha própria, então amarrar o `id` é o que
 * impede reaproveitar o envelope de uma versão como se fosse o de outra, do mesmo lançamento
 * e do mesmo campo. `api.consultar_despesas` projeta `id` justamente para isso. `campo`
 * continua na ligação porque há três campos cifrados na mesma linha. */
export const metadadosAadFinanceiroDespesaSchema = z
  .object({
    tabela: z.literal('financeiro.despesa_lancamento'),
    registro_id: uuidSchema,
    campo: z.enum(['descricao', 'autorizacao', 'motivo_retificacao']),
    formato: formatoCifraSchema,
  })
  .strict();

/** J12a (FR-110). Receita da família: as três tabelas append-only usam a mesma forma genérica,
 * com `registro_id` no `id` da LINHA (uma por versão), como a despesa. `campo` entra na
 * ligação porque a cobrança e o recebimento têm dois textos cifrados na mesma linha. */
export const metadadosAadFinanceiroContratoSchema = z
  .object({
    tabela: z.literal('financeiro.contrato_familia'),
    registro_id: uuidSchema,
    campo: z.literal('motivo_retificacao'),
    formato: formatoCifraSchema,
  })
  .strict();
export const metadadosAadFinanceiroCobrancaSchema = z
  .object({
    tabela: z.literal('financeiro.cobranca'),
    registro_id: uuidSchema,
    campo: z.enum(['descricao', 'motivo_retificacao']),
    formato: formatoCifraSchema,
  })
  .strict();
export const metadadosAadFinanceiroRecebimentoSchema = z
  .object({
    tabela: z.literal('financeiro.recebimento'),
    registro_id: uuidSchema,
    campo: z.enum(['referencia', 'motivo_retificacao']),
    formato: formatoCifraSchema,
  })
  .strict();

/** Recorte do AAD financeiro: os MESMOS membros que `metadadosAadSchema` carrega, reunidos
 * para que a composição do financeiro (`compor-financeiro-nativo.ts`) possa recusar na
 * fronteira qualquer AAD de tabela de cuidado. Não é uma segunda convenção — é um
 * subconjunto da única união, e a separação de chaves do design D1 depende dele. */

/** FR-073/FR-074/FR-076/FR-077. Ficha de plantão. As três tabelas usam a MESMA forma
 * genérica do repositório — `{tabela, registro_id, campo, formato}` —, a que as tabelas
 * financeiras e a substituição de case manager já adotam. Como nas despesas, `registro_id`
 * é o `id` da LINHA, não o identificador lógico do plantão, da pendência ou do rascunho:
 * as duas primeiras são append-only por `(registro_id, versao)`, com uma linha por versão,
 * e é amarrar o `id` que impede reaproveitar o envelope de uma versão como se fosse o de
 * outra. O rascunho é mutável, e por isso recebe um `id` novo a cada gravação, o que tira
 * do envelope antigo qualquer serventia. `campo` entra na ligação porque a mesma linha
 * guarda mais de um texto cifrado. Nenhuma convenção nova de AAD é criada aqui. */
export const metadadosAadPlantaoVersaoSchema = z
  .object({
    tabela: z.literal('cadastro.turno_plantao_versao'),
    registro_id: uuidSchema,
    campo: z.enum(['atividades', 'observacoes', 'motivo']),
    formato: formatoCifraSchema,
  })
  .strict();

export const metadadosAadPlantaoPendenciaSchema = z
  .object({
    tabela: z.literal('cadastro.turno_plantao_pendencia_versao'),
    registro_id: uuidSchema,
    campo: z.enum(['conteudo', 'motivo']),
    formato: formatoCifraSchema,
  })
  .strict();

/** FR-078/FR-081. Resposta de campo acrescentado ao modelo da ficha. Mesma forma genérica,
 * mesma regra: `registro_id` é o `id` da LINHA da resposta, uma por (ficha, versão, campo),
 * de modo que o envelope de uma versão não serve para outra nem para outro campo. */
export const metadadosAadPlantaoRespostaSchema = z
  .object({
    tabela: z.literal('cadastro.turno_plantao_resposta_versao'),
    registro_id: uuidSchema,
    campo: z.literal('conteudo'),
    formato: formatoCifraSchema,
  })
  .strict();

export const metadadosAadFichaPlantaoRascunhoSchema = z
  .object({
    tabela: z.literal('cadastro.ficha_plantao_rascunho'),
    registro_id: uuidSchema,
    campo: z.literal('conteudo'),
    formato: formatoCifraSchema,
  })
  .strict();

export const metadadosAadFinanceiroSchema = z.union([
  metadadosAadFinanceiroValorSchema,
  metadadosAadFinanceiroDespesaSchema,
  metadadosAadFinanceiroContratoSchema,
  metadadosAadFinanceiroCobrancaSchema,
  metadadosAadFinanceiroRecebimentoSchema,
]);
export type MetadadosAadFinanceiro = z.infer<typeof metadadosAadFinanceiroSchema>;

const metadadosAadEtapaCasoSchema = z
  .object({
    tabela: z.literal('cadastro.etapa_caso_transicao'),
    registro_id: uuidSchema,
    campo: z.literal('motivo'),
    formato: formatoCifraSchema,
  })
  .strict();

/** FR-117. Observação do nível de alcance; `registro_id` é o `id` da linha em
 * `cadastro.nivel_objetivo`, gerado antes da cifra. */
export const metadadosAadNivelObjetivoSchema = z
  .object({
    tabela: z.literal('cadastro.nivel_objetivo'),
    registro_id: uuidSchema,
    campo: z.literal('observacao'),
    formato: formatoCifraSchema,
  })
  .strict();

// FR-104/FR-105: local do compromisso e motivos do pedido de remarcação.
const metadadosAadCompromissoCasoSchema = z.discriminatedUnion('tabela', [
  z.strictObject({
    tabela: z.literal('identidade.agenda_importacao_compromisso'),
    registro_id: uuidSchema,
    campo: z.literal('titulo'),
    formato: formatoCifraSchema,
  }),
  z
    .object({
      tabela: z.literal('cadastro.compromisso_caso_versao'),
      registro_id: uuidSchema,
      campo: z.literal('local'),
      formato: formatoCifraSchema,
    })
    .strict(),
  z
    .object({
      tabela: z.literal('cadastro.pedido_remarcacao'),
      registro_id: uuidSchema,
      campo: z.enum(['motivo', 'motivo_decisao']),
      formato: formatoCifraSchema,
    })
    .strict(),
]);

export const metadadosAadSchema = z.union([
  z
    .object({
      tabela: z.literal('operacao.anotacao_apresentacao'),
      registro_id: uuidSchema,
      campo: z.literal('conteudo'),
      formato: formatoCifraSchema,
    })
    .strict(),
  aadFotoPerfilSchema,
  metadadosAadNivelObjetivoSchema,
  metadadosAadCompromissoCasoSchema,
  z
    .object({
      tabela: z.literal('cadastro.complexidade_caso'),
      registro_id: uuidSchema,
      campo: z.literal('justificativa'),
      formato: formatoCifraSchema,
    })
    .strict(),
  z
    .object({
      tabela: z.literal('cadastro.portal_familia_publicacao'),
      registro_id: uuidSchema,
      campo: z.literal('conteudo'),
      formato: formatoCifraSchema,
    })
    .strict(),
  metadadosAadEtapaCasoSchema,
  metadadosAadFinanceiroValorSchema,
  metadadosAadFinanceiroDespesaSchema,
  metadadosAadFinanceiroContratoSchema,
  metadadosAadFinanceiroCobrancaSchema,
  metadadosAadFinanceiroRecebimentoSchema,
  metadadosAadRealizacaoCompromissoSchema,
  metadadosAadSubstituicaoCmSchema,
  metadadosAadPlantaoVersaoSchema,
  metadadosAadPlantaoPendenciaSchema,
  metadadosAadPlantaoRespostaSchema,
  metadadosAadFichaPlantaoRascunhoSchema,
  metadadosAadExecucaoTurnoSchema,
  metadadosAadAcessoGerenciadoSchema,
  metadadosAadRevogacaoAcessoSchema,
  metadadosAadEscalaTurnoSchema,
  metadadosAadExportacaoSchema,
  metadadosAadSolicitacaoTitularSchema,
  metadadosAadCamposSchema,
  metadadosAadConcessaoSchema,
  metadadosAadNomeConcessaoSchema,
  z.strictObject({
    tabela: z.literal('identidade.convite_familiar'),
    registro_id: uuidSchema,
    campo: z.literal('prova'),
    formato: formatoCifraSchema,
  }),
  metadadosAadAcessoPacienteSchema,
  metadadosAadSessaoSchema,
  metadadosAadAnamneseSchema,
  metadadosAadPreAnamneseSchema,
  metadadosAadPlanoSchema,
  metadadosAadTarefaSchema,
  metadadosAadDiarioSchema,
  metadadosAadDiarioRegistroSchema,
  metadadosAadEncaminhamentoSchema,
  metadadosAadOrientacaoSchema,
  metadadosAadSaudeSchema,
  metadadosAadContextoCuidadoSchema,
  metadadosAadRedeCuidadoSchema,
  metadadosAadPlanoCriseSchema,
  metadadosAadAudioTranscricaoSchema,
  metadadosAadDocumentoCasoSchema,
  metadadosAadRelatorioMensalSchema,
  // 2C-1 (jornada #59): antes e depois da alteração do cadastro pela família.
  aadCirculoSchema,
  aadAlteracaoCadastroFamiliaSchema,
  // Composição: manter identidade.agenda_importacao_compromisso/titulo (#335),
  // identidade.convite_familiar/prova (#348) e identidade.foto_perfil (#349)
  // em seus domínios canônicos ao reunir os membros desta união.
  aadCadastroRelatoPortalSchema,
]);

export const dadosAtestadoSchema = z
  .object({
    key_id: keyIdSchema,
    usuario_id: uuidSchema,
    session_id: uuidSchema,
    emitido_em: instanteSchema,
    expira_em: instanteSchema,
    request_id: uuidSchema,
    operacao: z.string().min(1).max(120),
    digest_entrada: base64UrlSchema,
  })
  .strict();
export const atestadoOperacaoSchema = dadosAtestadoSchema.extend({ mac: base64UrlSchema }).strict();
/** Resultado interno do assinador. O parse é estrutural: não verifica JCS,
 * digest, MAC, identidade, autorização ou equivalência com a operação executada.
 * Não verifica conteúdo sensível nos snapshots: o chamador deve impedir texto
 * pessoal claro e chaves e nunca enviá-los ao navegador ou registrá-los em logs. */
const snapshotCanonicoSchema = z
  .string()
  .min(1)
  .max(1_048_576)
  .refine((valor) => new TextEncoder().encode(valor).byteLength <= 1_048_576);
export const resultadoAtestacaoSchema = z
  .object({
    atestado: atestadoOperacaoSchema,
    entradaCanonica: snapshotCanonicoSchema,
    dadosCanonicos: snapshotCanonicoSchema,
  })
  .strict();
export const contextoRpcUsuarioSchema = z
  .object({ request_id: uuidSchema, atestado: atestadoOperacaoSchema })
  .strict();
const mutacaoSchema = contextoRpcUsuarioSchema
  .extend({
    chave_idempotencia: chaveIdempotenciaSchema,
    digest_idempotencia: base64UrlSchema,
    auditoria_id: uuidSchema,
  })
  .strict();
const alteracaoSchema = mutacaoSchema
  .extend({ versao_esperada: versaoSchema, motivo: campoCifradoSchema })
  .strict();

const identidadeBase = { usuario_id: uuidSchema, session_id: uuidSchema };
const identidadeGoogleSchema = z
  .object({
    ...identidadeBase,
    metodo: z.literal('google_workspace'),
    subject_google: z.string().min(1).max(255),
    email_hmac: base64UrlSchema,
    desafio_id: uuidSchema,
    nonce_hash: base64UrlSchema,
  })
  .strict();
const identidadeTecnicaSchema = z
  .object({ ...identidadeBase, metodo: z.literal('tecnica') })
  .strict();
export const identidadeComprovadaServidorSchema = z.discriminatedUnion('metodo', [
  identidadeGoogleSchema,
  identidadeTecnicaSchema,
]);
export const admissaoSessaoEntradaSchema = z
  .object({
    identidade: identidadeComprovadaServidorSchema,
    request_id: uuidSchema,
    credencial_refresh: campoCifradoSchema,
  })
  .strict();
const googleAdmissaoSchema = admissaoSessaoEntradaSchema
  .extend({ identidade: identidadeGoogleSchema })
  .strict();
const tecnicaAdmissaoSchema = admissaoSessaoEntradaSchema
  .extend({ identidade: identidadeTecnicaSchema })
  .strict();
/** Refresh/logout recebem somente os claims comprovados do JWT atual,
 * sem consumir novamente um desafio de login. */
const sessaoComprovadaEntradaSchema = z
  .object({
    identidade: z.object(identidadeBase).strict(),
    request_id: uuidSchema,
  })
  .strict();
export const admissaoSessaoSaidaSchema = z
  .object({
    usuario_id: uuidSchema,
    session_id: uuidSchema,
    concessao_id: uuidSchema,
    perfil: perfilSchema,
    versao_usuario: versaoSchema,
  })
  .strict();

const contatoCifradoSchema = z
  .object({
    contato_id: uuidSchema,
    tipo: z.enum(['email', 'telefone']),
    valor: campoCifradoSchema,
    versao: versaoSchema,
  })
  .strict();
export const pacienteBasicoRpcSaidaSchema = z
  .object({
    paciente_id: uuidSchema,
    nome: campoCifradoSchema,
    nome_preferencia: campoCifradoSchema.nullable(),
    versao: versaoSchema,
  })
  .strict();
const situacaoCasoRpcSchema = z.enum(['entrada', 'ativo', 'pausado', 'encerrado', 'transferido']);
/** Item da lista; `situacao` e `responsavel_usuario_id` só vêm no ramo do Administrador da
 * função de carteira. `sinal` vem nos dois ramos: é estado operacional do acompanhamento,
 * não classificação clínica, e sempre acompanha o motivo que o produziu (FR-026/FR-028). */
export const pacienteListaRpcSaidaSchema = pacienteBasicoRpcSaidaSchema
  .extend({
    situacao: situacaoCasoRpcSchema.nullable().optional(),
    responsavel_usuario_id: uuidSchema.nullable().optional(),
    sinal: sinalCarteiraSchema.optional(),
  })
  .strict();
export const pacienteAdministrativoRpcSaidaSchema = pacienteBasicoRpcSaidaSchema
  .extend({
    data_nascimento: campoCifradoSchema.nullable(),
    contatos: z.array(contatoCifradoSchema),
  })
  .strict();
const acompanhamentoCasoRpcSchema = z
  .object({
    versao: versaoSchema,
    situacao: situacaoCasoRpcSchema.nullable(),
    responsavel_id: uuidSchema.nullable(),
    responsavel_ativo: z.boolean().nullable(),
    ator_id: uuidSchema,
    criado_em: instanteSchema,
    auditoria_id: uuidSchema,
    motivo: campoCifradoSchema.nullable(),
  })
  .strict();
/** Saída da consulta de edição (somente Administrador): cadastro e histórico do caso, motivo cifrado. */
export const pacienteEdicaoRpcSaidaSchema = pacienteAdministrativoRpcSaidaSchema
  .extend({ acompanhamento: z.array(acompanhamentoCasoRpcSchema) })
  .strict();
export const leituraProtegidaSaidaSchema = pacienteBasicoRpcSaidaSchema;
const concessaoSaidaSchema = z
  .object({
    concessao_id: uuidSchema,
    email: campoCifradoSchema,
    perfil: perfilSchema.exclude(['familia']),
    estado: estadoConcessaoSchema,
    usuario_id: uuidSchema.nullable(),
    versao: versaoSchema,
  })
  .strict();
const operacaoConcluidaSchema = z.object({ id: uuidSchema, versao: versaoSchema }).strict();
const paginaInterna = <T extends z.ZodType>(item: T) =>
  z.object({ itens: z.array(item), proximo_cursor: cursorSchema.nullable() }).strict();
const filtrosCarteiraRpcSchema = z
  .object({
    responsavel: z.union([uuidSchema, z.literal('nenhum')]).optional(),
    situacao: z.union([situacaoCasoRpcSchema, z.literal('a_completar')]).optional(),
    revisao: z.enum(['vencida', 'proxima', 'sem_data']).optional(),
    pendencia: z.enum(['abertas', 'nenhuma']).optional(),
  })
  .strict();
const paginacao = {
  cursor: cursorSchema.optional(),
  limite: limitePaginaSchema,
  filtros: filtrosCarteiraRpcSchema.optional(),
};
const aadPaciente = <C extends 'nome' | 'nome_preferencia' | 'data_nascimento'>(campo: C) =>
  z
    .object({
      tabela: z.literal('cadastro.paciente'),
      registro_id: uuidSchema,
      campo: z.literal(campo),
      formato: formatoCifraSchema,
    })
    .strict();
export const reservaCadastroSchema = z
  .object({
    reserva_id: uuidSchema,
    geracao_reserva: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  })
  .strict();

/** AAD e reserva obrigatórios tornam este contrato incompatível com entradas anteriores.
 * Validação estrutural não autentica ciphertext nem substitui verificação no banco. */
const contatoCriacaoRpcSchema = z
  .object({
    contato_id: uuidSchema,
    tipo: z.enum(['email', 'telefone']),
    valor: campoCifradoSchema,
    aad: z
      .object({
        tabela: z.literal('cadastro.contato_paciente'),
        registro_id: uuidSchema,
        campo: z.literal('valor'),
        formato: formatoCifraSchema,
      })
      .strict(),
  })
  .strict()
  .refine((v) => v.aad.registro_id === v.contato_id && v.aad.formato === v.valor.formato);
/** Caso novo atômico: todos os campos, de 1 a 10 contatos com AAD próprio, situação e responsável. */
export const criarPacienteRpcEntradaSchema = mutacaoSchema
  .extend({
    ...reservaCadastroSchema.shape,
    paciente_id: uuidSchema,
    nome: campoCifradoSchema,
    nome_preferencia: campoCifradoSchema,
    data_nascimento: campoCifradoSchema,
    contatos: z.array(contatoCriacaoRpcSchema).min(1).max(10),
    situacao: situacaoCasoRpcSchema,
    responsavel_id: uuidSchema,
    cadastro_guiado: z
      .object({
        acesso_id: uuidSchema,
        registro_tarefa_id: uuidSchema,
        motivo_cifrado: campoCifradoSchema,
        tarefa_cifrada: campoCifradoSchema,
      })
      .strict()
      .optional(),
    aad: z
      .object({
        nome: aadPaciente('nome'),
        nome_preferencia: aadPaciente('nome_preferencia'),
        data_nascimento: aadPaciente('data_nascimento'),
      })
      .strict(),
  })
  .strict()
  .superRefine((valor, ctx) => {
    if (
      new Set(valor.contatos.map((contato) => contato.contato_id)).size !== valor.contatos.length
    ) {
      ctx.addIssue({ code: 'custom', message: 'Contato repetido.', path: ['contatos'] });
    }
    for (const campo of ['nome', 'nome_preferencia', 'data_nascimento'] as const) {
      const envelope = valor[campo];
      const aad = valor.aad[campo];
      if (
        (envelope === undefined) !== (aad === undefined) ||
        (aad &&
          envelope &&
          (aad.registro_id !== valor.paciente_id || aad.formato !== envelope.formato))
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'AAD incompatível com o campo cifrado.',
          path: ['aad', campo],
        });
      }
    }
  });
const atualizarPacienteEntrada = alteracaoSchema
  .extend({
    paciente_id: uuidSchema,
    nome: campoCifradoSchema.optional(),
    nome_preferencia: campoCifradoSchema.nullable().optional(),
    data_nascimento: campoCifradoSchema.nullable().optional(),
    aad: z
      .object({
        nome: aadPaciente('nome').optional(),
        nome_preferencia: aadPaciente('nome_preferencia').optional(),
        data_nascimento: aadPaciente('data_nascimento').optional(),
      })
      .strict(),
  })
  .strict()
  .refine(
    (v) =>
      v.nome !== undefined || v.nome_preferencia !== undefined || v.data_nascimento !== undefined,
  )
  .superRefine((valor, ctx) => {
    for (const campo of ['nome', 'nome_preferencia', 'data_nascimento'] as const) {
      const envelope = valor[campo];
      const aad = valor.aad[campo];
      if (
        (envelope != null) !== (aad !== undefined) ||
        (envelope != null &&
          aad &&
          (aad.registro_id !== valor.paciente_id || aad.formato !== envelope.formato))
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'AAD incompatível com o campo cifrado.',
          path: ['aad', campo],
        });
      }
    }
  });
const novoContatoInternoSchema = z
  .object({
    contato_id: uuidSchema,
    tipo: z.enum(['email', 'telefone']),
    valor: campoCifradoSchema,
  })
  .strict();

/** Negativas esperadas retornam erro após persistir auditoria, sem RAISE/rollback. */
export const erroRpcSchema = z.object({ codigo: codigoErroSchema }).strict();
export const resultadoRpcSchema = <T extends z.ZodType>(dados: T) =>
  z.discriminatedUnion('ok', [
    z.object({ ok: z.literal(true), dados, request_id: uuidSchema }).strict(),
    z.object({ ok: z.literal(false), erro: erroRpcSchema, request_id: uuidSchema }).strict(),
  ]);

/** Contrato da função privada local; não representa uma rota pública. */
export const respostaEdicaoPacientePrivadaSchema = z.discriminatedUnion('ok', [
  z
    .object({
      ok: z.literal(true),
      dados: z.object({ paciente_id: uuidSchema, versao: versaoSchema }).strict(),
      request_id: uuidSchema,
      repeticao: z.boolean(),
    })
    .strict(),
  z
    .object({
      ok: z.literal(false),
      erro: z
        .object({
          codigo: z.enum([
            'sem_permissao',
            'conflito',
            'conflito_idempotencia',
            'responsavel_invalido',
          ]),
        })
        .strict(),
      request_id: uuidSchema,
    })
    .strict(),
]);

export type ExecutorOperacao = 'jwt-do-solicitante' | 'somente-servidor';
export type TransacaoOperacao =
  | 'leitura-auditada'
  | 'mutacao-auditada'
  | 'admissao-sessao'
  | 'sessao';
export type MapeamentoOperacao = {
  rota: string;
  rpc: string;
  executor: ExecutorOperacao;
  transacao: TransacaoOperacao;
  perfilExigido: 'administrador' | 'financeiro' | 'sessao-admitida' | 'servidor';
};

/** Uma função SQL recebe exclusivamente p_entrada jsonb. Ator vem do JWT;
 * usuario_id/session_id do atestado são comparados com o JWT e a autoridade viva.
 * digest_entrada cobre a representação canônica de TODO p_entrada sem atestado:
 * inclui request, IDs pré-gerados/path, versões, chave idempotente, envelopes
 * e digest_idempotencia. Protege a integridade desta tentativa específica.
 * digest_idempotencia tem outro propósito: comparar o comando lógico no ledger.
 * É HMAC com chave separada e secreta no servidor sobre a entrada HTTP validada
 * canônica, parâmetros alvo/versão, operação e ator comprovado. Exclui request_id,
 * IDs novos (inclusive auditoria_id) e envelopes aleatórios. Duas tentativas do
 * mesmo comando mantêm esse HMAC, mesmo com request/nonce/ciphertext distintos.
 * MAC cobre dadosAtestadoSchema inteiro; tempos, operação e digest são verificados
 * no servidor/banco. Parse estrutural não verifica assinatura, prova Google ou JWT.
 */
const assinatura = <E extends z.ZodType, S extends z.ZodType>(
  rpc: string,
  executor: ExecutorOperacao,
  transacao: TransacaoOperacao,
  perfilExigido: MapeamentoOperacao['perfilExigido'],
  entrada: E,
  dados: S,
) => ({
  rpc,
  nome: rpc,
  executor,
  contexto: executor,
  transacao,
  perfilExigido,
  argumentoSql: 'p_entrada' as const,
  /** O objeto de `entrada` SEM o refinamento que vincula o atestado à operação e ao
   * `request_id`. Não valida atestado: serve só para derivar (`.omit`/`.pick`) omitindo
   * `atestado` — desde o zod 4.5 essas derivações recusam objeto refinado, e o zod 4.1
   * descartava o refinamento em silêncio. Quem mantiver `atestado` valida com `entrada`.
   * Refinamentos próprios do contrato (ex.: `criarPaciente`) continuam aqui, e derivar deles
   * lança de propósito. */
  entradaSemVinculoDoAtestado: entrada,
  entrada: entrada.superRefine((valor, ctx) => {
    const v = valor as { request_id?: string; atestado?: z.infer<typeof atestadoOperacaoSchema> };
    if (v.atestado && (v.atestado.operacao !== rpc || v.atestado.request_id !== v.request_id)) {
      ctx.addIssue({ code: 'custom', message: 'Atestado incompatível com operação ou request.' });
    }
  }),
  saida: resultadoRpcSchema(dados),
});

// --- Financeiro do cuidado (FR-068, FR-069, FR-070) ------------------------------------
//
// Os quatro wrappers públicos são `api.financeiro_concessao_privado`,
// `api.financeiro_valor_privado`, `api.financeiro_despesa_privado` e
// `api.financeiro_apuracao_privado`, e todos recebem `p_transporte`. O catálogo registra a
// AÇÃO atestada, não o wrapper: é a ação que viaja em `atestado.operacao`, é ela que o
// `array[...]` de cada `operacao.financeiro_*_privada` aceita, e é ela que o `superRefine`
// de `assinatura` confere. O mapeamento ação -> wrapper está em `wrapperFinanceiro` abaixo.
/** `habilitacao_financeira_versao` nasce em 0 (default da coluna em
 * `20261126200000_financeiro_concessao.sql`) e só cresce a cada gravação, então NÃO é
 * `versaoSchema`, que é `positive()` e recusaria toda concessão nunca marcada. O teto é o
 * do CHECK da coluna. `usuario_id` é nulo enquanto a concessão está `pendente` — a coluna
 * é anulável desde `20261017113000_fundacao_identidade_cadastro.sql` —, como já descreve
 * `itemHabilitacaoSchema` para a mesma tabela. */
export const versaoHabilitacaoFinanceiraSchema = z.number().int().min(0).max(2_147_483_647);

export const financeiroConcessaoSaidaSchema = z
  .object({
    concessao_id: uuidSchema,
    usuario_id: uuidSchema.nullable(),
    email: campoCifradoSchema,
    nome: nomeEquipeCifradoSchema.optional(),
    perfil: perfilSchema,
    estado: estadoConcessaoSchema,
    habilitado: z.boolean(),
    versao: versaoHabilitacaoFinanceiraSchema,
  })
  .strict();

/** Catálogo do financeiro (fatia 7) como o banco devolve: e-mail e nome ainda cifrados. */
export const financeiroCatalogoSaidaSchema = z
  .object({
    equipe: z
      .array(
        z
          .object({
            usuario_id: uuidSchema,
            concessao_id: uuidSchema,
            perfil: z.enum(['administrador', 'profissional', 'financeiro']),
            ativo: z.boolean(),
            tem_historico_profissional: z.boolean().optional(),
            email_cifrado: campoCifradoSchema,
          })
          .strict(),
      )
      .max(500),
    casos: z
      .array(z.object({ paciente_id: uuidSchema, nome_cifrado: campoCifradoSchema }).strict())
      .max(1000),
  })
  .strict();

export const financeiroConversaoSaidaSchema = z
  .object({
    concessao_id: uuidSchema,
    usuario_id: uuidSchema,
    perfil: z.literal('financeiro'),
    versao: versaoHabilitacaoFinanceiraSchema,
  })
  .strict();

export const financeiroValorSaidaSchema = z
  .object({
    valor_id: uuidSchema,
    profissional_usuario_id: uuidSchema,
    valor_turno_centavos: valorCentavosSchema,
    vigencia: z.object({ inicio: z.iso.date(), fim: z.iso.date().nullable() }).strict(),
    motivo_cifrado: campoCifradoSchema,
    autor_usuario_id: uuidSchema,
    registrado_em: z.iso.datetime({ offset: true }),
  })
  .strict();

export const financeiroDespesaSaidaSchema = z
  .object({
    /** Chave primária da LINHA (uma por versão), distinta do `despesa_id` do lançamento. É o
     * `registro_id` do AAD da despesa; sem ela na listagem o texto cifrado não é decifrável. */
    id: uuidSchema,
    despesa_id: uuidSchema,
    versao: versaoSchema,
    paciente_id: uuidSchema,
    descricao_cifrada: campoCifradoSchema,
    valor_centavos: valorCentavosSchema,
    data: z.iso.date(),
    responsavel_usuario_id: uuidSchema,
    autorizacao_cifrada: campoCifradoSchema,
    comprovante_objeto_nome: z.string().min(1).max(512).nullable(),
    motivo_retificacao_cifrado: campoCifradoSchema.nullable(),
    autor_usuario_id: uuidSchema,
    registrado_em: z.iso.datetime({ offset: true }),
  })
  .strict();

export const financeiroApuracaoSaidaSchema = z
  .object({
    origem: z.literal('consulta_aberta'),
    consultado_em: z.iso.datetime({ offset: true }),
    profissional_usuario_id: uuidSchema,
    periodo_inicio: z.iso.date(),
    periodo_fim: z.iso.date(),
    linhas: z.array(linhaApuracaoSchema).max(1000),
    total_centavos: z.number().int().min(0),
    pendentes: z.number().int().min(0).max(1000),
  })
  .strict();

/** Envelope das RPCs financeiras privadas. Difere de `resultadoRpcSchema` em dois pontos
 * reais do banco: as mutações devolvem `repeticao`, e os códigos de erro possíveis são
 * apenas os três que `operacao.financeiro_*_privada` retorna. `.strict()` em ambos os
 * membros impede que um campo novo do banco passe silenciosamente para a borda HTTP. */
export const respostaFinanceiraPrivadaSchema = <T extends z.ZodType>(dados: T) =>
  z.discriminatedUnion('ok', [
    z
      .object({
        ok: z.literal(true),
        dados,
        repeticao: z.boolean().optional(),
        request_id: uuidSchema,
      })
      .strict(),
    z
      .object({
        ok: z.literal(false),
        erro: z
          .object({
            // `vinculo_ativo`: só a conversão de conta (fatia 7) devolve.
            codigo: z.enum(['sem_permissao', 'conflito', 'conflito_idempotencia', 'vinculo_ativo']),
          })
          .strict(),
        request_id: uuidSchema,
      })
      .strict(),
  ]);

const periodoApuracaoEntradaSchema = contextoRpcUsuarioSchema
  .extend({
    profissional_usuario_id: uuidSchema,
    periodo_inicio: z.iso.date(),
    periodo_fim: z.iso.date(),
  })
  .strict();

/** Ação atestada -> função `api.*` que a executa. Falhar fechado: uma ação ausente daqui
 * não tem wrapper e não pode ser despachada. */
export const wrapperFinanceiro = Object.freeze({
  'api.listar_concessao_financeira': 'financeiro_concessao_privado',
  'api.gravar_concessao_financeira': 'financeiro_concessao_privado',
  'api.registrar_valor_acordado': 'financeiro_valor_privado',
  'api.alterar_valor_acordado': 'financeiro_valor_privado',
  'api.consultar_valor_acordado': 'financeiro_valor_privado',
  'api.registrar_despesa': 'financeiro_despesa_privado',
  'api.retificar_despesa': 'financeiro_despesa_privado',
  'api.consultar_despesas': 'financeiro_despesa_privado',
  'api.executar_apuracao_repasse': 'financeiro_apuracao_privado',
  'api.consultar_apuracao_repasse': 'financeiro_apuracao_privado',
  'api.exportar_apuracao_repasse': 'financeiro_apuracao_privado',
  'api.listar_catalogo_financeiro': 'financeiro_catalogo_privado',
  'api.converter_conta_financeiro': 'financeiro_conversao_privado',
  // J12a: contrato, cobrança e recebimento da família, num wrapper só.
  'api.listar_notas_fiscais': 'financeiro_nota_fiscal_privado',
  'api.consultar_anexo_nota_fiscal': 'financeiro_nota_fiscal_privado',
  'api.preautorizar_nota_fiscal': 'financeiro_nota_fiscal_privado',
  'api.reservar_anexo_nota_fiscal': 'financeiro_nota_fiscal_privado',
  'api.registrar_nota_fiscal': 'financeiro_nota_fiscal_privado',
  'api.consultar_receita_caso': 'financeiro_receita_privado',
  'api.consultar_extrato_receita': 'financeiro_receita_privado',
  'api.sugerir_avulsos': 'financeiro_receita_privado',
  'api.registrar_contrato_familia': 'financeiro_receita_privado',
  'api.retificar_contrato_familia': 'financeiro_receita_privado',
  'api.registrar_cobranca': 'financeiro_receita_privado',
  'api.retificar_cobranca': 'financeiro_receita_privado',
  'api.registrar_recebimento': 'financeiro_receita_privado',
  'api.retificar_recebimento': 'financeiro_receita_privado',
} as const);
export type AcaoFinanceira = keyof typeof wrapperFinanceiro;

export const assinaturasRpc = {
  desafioGoogle: assinatura(
    'identidade.criar_desafio_login',
    'somente-servidor',
    'sessao',
    'servidor',
    z
      .object({
        desafio_id: uuidSchema,
        nonce_hash: base64UrlSchema,
        expira_em: instanteSchema,
        request_id: uuidSchema,
      })
      .strict(),
    z
      .object({ desafio_id: uuidSchema, nonce_hash: base64UrlSchema, expira_em: instanteSchema })
      .strict(),
  ),
  entrarGoogle: assinatura(
    'identidade.admitir_sessao',
    'somente-servidor',
    'admissao-sessao',
    'servidor',
    googleAdmissaoSchema,
    admissaoSessaoSaidaSchema,
  ),
  entrarTecnico: assinatura(
    'identidade.admitir_sessao_tecnica',
    'somente-servidor',
    'admissao-sessao',
    'servidor',
    tecnicaAdmissaoSchema,
    admissaoSessaoSaidaSchema,
  ),
  renovarSessao: assinatura(
    'identidade.revalidar_sessao',
    'somente-servidor',
    'sessao',
    'servidor',
    sessaoComprovadaEntradaSchema,
    admissaoSessaoSaidaSchema,
  ),
  sairSessao: assinatura(
    'identidade.revogar_sessao',
    'somente-servidor',
    'sessao',
    'servidor',
    sessaoComprovadaEntradaSchema,
    z.object({ encerrada_localmente: z.literal(true), pendencia_externa: z.boolean() }).strict(),
  ),
  sessaoAtual: assinatura(
    'api.consultar_sessao_atual',
    'jwt-do-solicitante',
    'leitura-auditada',
    'sessao-admitida',
    contextoRpcUsuarioSchema,
    admissaoSessaoSaidaSchema,
  ),
  listarConcessoes: assinatura(
    'api.listar_concessoes_equipe',
    'jwt-do-solicitante',
    'leitura-auditada',
    'administrador',
    contextoRpcUsuarioSchema
      .extend({
        ...paginacao,
        estado: estadoConcessaoSchema.optional(),
        com_nome: z.literal(true).optional(),
      })
      .strict(),
    paginaInterna(
      concessaoSaidaSchema.extend({
        ativo: z.boolean().nullable(),
        nome: nomeEquipeCifradoSchema.optional(),
      }),
    ),
  ),
  criarConcessao: assinatura(
    'api.criar_concessao_equipe',
    'jwt-do-solicitante',
    'mutacao-auditada',
    'administrador',
    mutacaoSchema
      .extend({
        reserva_id: uuidSchema,
        geracao_reserva: z.number().int().positive().safe(),
        concessao_id: uuidSchema,
        versao_idempotencia: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/),
        candidatos_idempotencia: z
          .record(
            z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/),
            z.object({ concessao_id: uuidSchema, digest_idempotencia: base64UrlSchema }).strict(),
          )
          .refine((valor) => Object.keys(valor).length >= 1 && Object.keys(valor).length <= 16),
        email: campoCifradoSchema,
        email_hmac: base64UrlSchema,
        perfil: perfilSchema.exclude(['familia']),
        metodo: z.literal('google_workspace'),
        motivo: campoCifradoSchema,
        nome: campoCifradoSchema,
      })
      .strict(),
    concessaoSaidaSchema,
  ),
  revogarConcessao: assinatura(
    'api.revogar_concessao_equipe',
    'jwt-do-solicitante',
    'mutacao-auditada',
    'administrador',
    alteracaoSchema.extend({ concessao_id: uuidSchema }).strict(),
    concessaoSaidaSchema,
  ),
  atualizarAcessoUsuario: assinatura(
    'api.atualizar_acesso_usuario',
    'jwt-do-solicitante',
    'mutacao-auditada',
    'administrador',
    alteracaoSchema
      .extend({
        usuario_id: uuidSchema,
        perfil: perfilSchema.exclude(['familia']).optional(),
        ativo: z.boolean().optional(),
      })
      .strict()
      .refine((v) => v.perfil !== undefined || v.ativo !== undefined),
    z
      .object({
        usuario_id: uuidSchema,
        perfil: perfilSchema,
        ativo: z.boolean(),
        versao: versaoSchema,
      })
      .strict(),
  ),
  listarPacientes: assinatura(
    'api.listar_pacientes',
    'jwt-do-solicitante',
    'leitura-auditada',
    'sessao-admitida',
    contextoRpcUsuarioSchema.extend(paginacao).strict(),
    paginaInterna(pacienteListaRpcSaidaSchema),
  ),
  criarPaciente: assinatura(
    'api.criar_paciente',
    'jwt-do-solicitante',
    'mutacao-auditada',
    'administrador',
    criarPacienteRpcEntradaSchema,
    pacienteAdministrativoRpcSaidaSchema,
  ),
  consultarPaciente: assinatura(
    'api.consultar_paciente',
    'jwt-do-solicitante',
    'leitura-auditada',
    'sessao-admitida',
    contextoRpcUsuarioSchema.extend({ paciente_id: uuidSchema }).strict(),
    z.union([pacienteBasicoRpcSaidaSchema, pacienteAdministrativoRpcSaidaSchema]),
  ),
  atualizarPaciente: assinatura(
    'api.atualizar_paciente',
    'jwt-do-solicitante',
    'mutacao-auditada',
    'administrador',
    atualizarPacienteEntrada,
    pacienteAdministrativoRpcSaidaSchema,
  ),
  criarContato: assinatura(
    'api.criar_contato_paciente',
    'jwt-do-solicitante',
    'mutacao-auditada',
    'administrador',
    mutacaoSchema
      .extend({
        paciente_id: uuidSchema,
        contato_id: uuidSchema,
        reserva_id: uuidSchema,
        geracao_reserva: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
        tipo: z.enum(['email', 'telefone']),
        valor: campoCifradoSchema,
        aad: z
          .object({
            tabela: z.literal('cadastro.contato_paciente'),
            registro_id: uuidSchema,
            campo: z.literal('valor'),
            formato: formatoCifraSchema,
          })
          .strict(),
      })
      .strict()
      .refine((v) => v.aad.registro_id === v.contato_id && v.aad.formato === v.valor.formato),
    pacienteAdministrativoRpcSaidaSchema,
  ),
  atualizarContato: assinatura(
    'api.atualizar_contato_paciente',
    'jwt-do-solicitante',
    'mutacao-auditada',
    'administrador',
    alteracaoSchema
      .extend({
        paciente_id: uuidSchema,
        contato_id: uuidSchema,
        tipo: z.enum(['email', 'telefone']),
        valor: campoCifradoSchema,
      })
      .strict(),
    pacienteAdministrativoRpcSaidaSchema,
  ),
  criarRelacao: assinatura(
    'api.criar_relacao_paciente',
    'jwt-do-solicitante',
    'mutacao-auditada',
    'administrador',
    mutacaoSchema
      .extend({
        paciente_id: uuidSchema,
        pessoa_id: uuidSchema,
        relacao_id: uuidSchema,
        nome: campoCifradoSchema,
        contatos: z.array(novoContatoInternoSchema).max(10).optional(),
        descricao_relacao: campoCifradoSchema,
        responsabilidade: campoCifradoSchema.optional(),
      })
      .strict(),
    operacaoConcluidaSchema,
  ),
  atualizarRelacao: assinatura(
    'api.atualizar_relacao_paciente',
    'jwt-do-solicitante',
    'mutacao-auditada',
    'administrador',
    alteracaoSchema
      .extend({
        paciente_id: uuidSchema,
        relacao_id: uuidSchema,
        descricao_relacao: campoCifradoSchema.optional(),
        responsabilidade: campoCifradoSchema.nullable().optional(),
      })
      .strict()
      .refine((v) => v.descricao_relacao !== undefined || v.responsabilidade !== undefined),
    operacaoConcluidaSchema,
  ),
  criarAcessoPaciente: assinatura(
    'api.conceder_acesso_paciente',
    'jwt-do-solicitante',
    'mutacao-auditada',
    'administrador',
    mutacaoSchema
      .extend({
        paciente_id: uuidSchema,
        acesso_id: uuidSchema,
        usuario_id: uuidSchema,
        reserva_id: uuidSchema,
        geracao_reserva: z.number().int().positive().safe(),
        motivo: campoCifradoSchema,
      })
      .strict(),
    operacaoConcluidaSchema,
  ),
  revogarAcessoPaciente: assinatura(
    'api.revogar_acesso_paciente',
    'jwt-do-solicitante',
    'mutacao-auditada',
    'administrador',
    alteracaoSchema
      .extend({
        paciente_id: uuidSchema,
        acesso_id: uuidSchema,
        motivo_auditoria: campoCifradoSchema,
        reserva_id: uuidSchema,
        geracao_reserva: z.number().int().positive().safe(),
      })
      .strict(),
    operacaoConcluidaSchema,
  ),
  consultarAuditoria: assinatura(
    'api.consultar_auditoria',
    'jwt-do-solicitante',
    'leitura-auditada',
    'administrador',
    contextoRpcUsuarioSchema
      .extend({
        ...paginacao,
        ator_id: uuidSchema.optional(),
        objeto_id: uuidSchema.optional(),
        acao: z.string().min(1).max(120).optional(),
        resultado: z.enum(['permitido', 'negado', 'falhou']).optional(),
        instante_de: z.iso.datetime({ offset: true }).optional(),
        instante_ate: z.iso.datetime({ offset: true }).optional(),
      })
      .strict(),
    paginaInterna(eventoAuditoriaSchema),
  ),
} as const;

const contextoLeiturasCarteiraRpcSchema = z.strictObject({
  p_sessao_id: uuidSchema,
  p_request_id: uuidSchema,
});
const recusaLeiturasCarteiraRpcSchema = z.strictObject({
  erro: z.strictObject({ codigo: z.enum(['nao_autenticado', 'sem_permissao']) }),
});

/** RPCs com argumentos nomeados do PostgREST e identidade do JWT da sessão. */
export const assinaturasLeiturasCarteiraRpc = {
  consultarResumoCarteira: {
    nome: 'consultar_resumo_carteira',
    entrada: contextoLeiturasCarteiraRpcSchema,
    saida: z.union([resumoCarteiraSchema, recusaLeiturasCarteiraRpcSchema]),
  },
  confirmarVinculoPaciente: {
    nome: 'confirmar_vinculo_paciente',
    entrada: contextoLeiturasCarteiraRpcSchema.extend({ p_paciente_id: uuidSchema }),
    saida: z.union([vinculoPacienteSchema.nullable(), recusaLeiturasCarteiraRpcSchema]),
  },
} as const;

/** Catálogo das operações financeiras, montado pelo mesmo `assinatura(...)` das vizinhas.
 *
 * Fica em constante própria, e não dentro de `assinaturasRpc`, por um motivo concreto:
 * `test/contratos-internos.test.ts` exige fixtures exaustivas por chave de `assinaturasRpc`,
 * e ampliá-la quebraria aquele teste — que é a prova de cobertura das operações de
 * identidade e cadastro, não um obstáculo a contornar editando-o. Mantendo o catálogo
 * separado, nenhuma trilha existente muda de forma e `mapeamentoOperacoes` continua
 * descrevendo exatamente o mesmo conjunto de antes. */
export const assinaturasFinanceiroRpc = {
  // Conceder a audiência financeira é ato de Administrador; exercê-la é da audiência
  // financeira. Por isso os dois primeiros exigem 'administrador' e os demais 'financeiro'.
  listarConcessaoFinanceira: assinatura(
    'api.listar_concessao_financeira',
    'jwt-do-solicitante',
    'leitura-auditada',
    'administrador',
    contextoRpcUsuarioSchema,
    z.array(financeiroConcessaoSaidaSchema),
  ),
  gravarConcessaoFinanceira: assinatura(
    'api.gravar_concessao_financeira',
    'jwt-do-solicitante',
    'mutacao-auditada',
    'administrador',
    mutacaoSchema
      .extend({
        concessao_id: uuidSchema,
        habilitado: z.boolean(),
        versao_esperada: versaoHabilitacaoFinanceiraSchema.max(2_147_483_646),
      })
      .strict(),
    financeiroConcessaoSaidaSchema,
  ),
  registrarValorAcordado: assinatura(
    'api.registrar_valor_acordado',
    'jwt-do-solicitante',
    'mutacao-auditada',
    'financeiro',
    mutacaoSchema
      .extend({
        valor_id: uuidSchema,
        profissional_usuario_id: uuidSchema,
        valor_turno_centavos: valorCentavosSchema,
        vigencia_inicio: z.iso.date(),
        vigencia_fim: z.iso.date().nullable(),
        motivo_cifrado: campoCifradoSchema,
      })
      .strict(),
    financeiroValorSaidaSchema,
  ),
  alterarValorAcordado: assinatura(
    'api.alterar_valor_acordado',
    'jwt-do-solicitante',
    'mutacao-auditada',
    'financeiro',
    mutacaoSchema
      .extend({
        valor_id: uuidSchema,
        profissional_usuario_id: uuidSchema,
        valor_turno_centavos: valorCentavosSchema,
        vigencia_anterior_id: uuidSchema,
        vigente_a_partir_de: z.iso.date(),
        motivo_cifrado: campoCifradoSchema,
      })
      .strict(),
    financeiroValorSaidaSchema,
  ),
  consultarValorAcordado: assinatura(
    'api.consultar_valor_acordado',
    'jwt-do-solicitante',
    'leitura-auditada',
    'financeiro',
    contextoRpcUsuarioSchema.extend({ profissional_usuario_id: uuidSchema }).strict(),
    z.array(financeiroValorSaidaSchema),
  ),
  registrarDespesa: assinatura(
    'api.registrar_despesa',
    'jwt-do-solicitante',
    'mutacao-auditada',
    'financeiro',
    mutacaoSchema
      .extend({
        despesa_id: uuidSchema,
        paciente_id: uuidSchema,
        descricao_cifrada: campoCifradoSchema,
        valor_centavos: valorCentavosSchema,
        data: z.iso.date(),
        responsavel_usuario_id: uuidSchema,
        autorizacao_cifrada: campoCifradoSchema,
        comprovante: comprovanteDespesaSchema,
      })
      .strict(),
    financeiroDespesaSaidaSchema,
  ),
  retificarDespesa: assinatura(
    'api.retificar_despesa',
    'jwt-do-solicitante',
    'mutacao-auditada',
    'financeiro',
    mutacaoSchema
      .extend({
        despesa_id: uuidSchema,
        retificacao_id: uuidSchema,
        descricao_cifrada: campoCifradoSchema,
        valor_centavos: valorCentavosSchema,
        data: z.iso.date(),
        responsavel_usuario_id: uuidSchema,
        autorizacao_cifrada: campoCifradoSchema,
        motivo_retificacao_cifrado: campoCifradoSchema,
      })
      .strict(),
    financeiroDespesaSaidaSchema,
  ),
  consultarDespesas: assinatura(
    'api.consultar_despesas',
    'jwt-do-solicitante',
    'leitura-auditada',
    'financeiro',
    contextoRpcUsuarioSchema.extend({ paciente_id: uuidSchema }).strict(),
    z.array(financeiroDespesaSaidaSchema),
  ),
  executarApuracaoRepasse: assinatura(
    'api.executar_apuracao_repasse',
    'jwt-do-solicitante',
    'leitura-auditada',
    'financeiro',
    periodoApuracaoEntradaSchema,
    financeiroApuracaoSaidaSchema,
  ),
  consultarApuracaoRepasse: assinatura(
    'api.consultar_apuracao_repasse',
    'jwt-do-solicitante',
    'leitura-auditada',
    'financeiro',
    periodoApuracaoEntradaSchema,
    financeiroApuracaoSaidaSchema,
  ),
  exportarApuracaoRepasse: assinatura(
    'api.exportar_apuracao_repasse',
    'jwt-do-solicitante',
    'leitura-auditada',
    'financeiro',
    periodoApuracaoEntradaSchema,
    financeiroApuracaoSaidaSchema,
  ),
} as const;

/** Transporte experimental exclusivamente interno, ainda incompatível com o
 * formato atual das RPCs. Não usar em runtime antes da revisão S-02 e da prova
 * de verificação dos bytes, equivalência semântica e autorização no banco.
 * O schema só valida estrutura: não autentica nem inspeciona os snapshots. */
export function criarTransporteRpcAtestadaSchema<R extends keyof typeof assinaturasRpc>(rota: R) {
  const contrato = assinaturasRpc[rota];
  if (contrato.executor !== 'jwt-do-solicitante') {
    throw new Error('A RPC não utiliza transporte atestado de usuário.');
  }
  return z
    .object({
      p_entrada: z
        .object({
          entrada: contrato.entrada,
          entrada_canonica: snapshotCanonicoSchema,
          dados_canonicos: snapshotCanonicoSchema,
        })
        .strict(),
    })
    .strict();
}

export const mapeamentoOperacoesFinanceiro = Object.entries(assinaturasFinanceiroRpc).map(
  ([rota, contrato]) => ({
    rota,
    rpc: contrato.rpc,
    wrapper: wrapperFinanceiro[contrato.rpc as AcaoFinanceira],
    executor: contrato.executor,
    transacao: contrato.transacao,
    perfilExigido: contrato.perfilExigido,
  }),
);

export const mapeamentoOperacoes = Object.entries(assinaturasRpc).map(([rota, contrato]) => ({
  rota,
  rpc: contrato.rpc,
  executor: contrato.executor,
  transacao: contrato.transacao,
  perfilExigido: contrato.perfilExigido,
}));
export const contratosRpc = { ...assinaturasRpc, admitirSessao: assinaturasRpc.entrarGoogle };
export type CampoCifrado = z.infer<typeof campoCifradoSchema>;
export type MetadadosAad = z.infer<typeof metadadosAadSchema>;
export type AtestadoOperacao = z.infer<typeof atestadoOperacaoSchema>;
export type ResultadoAtestacao = z.infer<typeof resultadoAtestacaoSchema>;
export type AdaptadorCifra = {
  cifrar(valor: string, aad: MetadadosAad): Promise<CampoCifrado>;
  decifrar(campo: CampoCifrado, aad: MetadadosAad): Promise<string>;
  /** Recebe os metadados e p_entrada sem atestado (incluindo IDs, versão e chave).
   * Deve conferir digest_entrada contra a representação canônica antes de assinar.
   * O consumidor futuro deve transportar os snapshots imutáveis e comprovar sua
   * equivalência à operação executada antes de autorizar qualquer escrita. */
  atestar(
    dados: z.infer<typeof dadosAtestadoSchema>,
    entrada: Record<string, unknown>,
  ): Promise<ResultadoAtestacao>;
};
export const invariantesCifra = [
  'O HTTP valida o DTO em texto claro antes de qualquer cifra.',
  'O servidor gera o UUID do registro antes de montar AAD.',
  'A RPC só aceita envelopes atestados, confere JWT, atestado e metadados AAD.',
  'A RPC autoriza e audita antes de devolver envelopes cifrados.',
  'A descriptografia ocorre somente no servidor após a autorização da RPC.',
] as const;
