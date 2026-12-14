import { z } from 'zod';
import { formatoCifraSchema, uuidSchema } from './comum.ts';

/** Jornada #59, 2C-1: a família corrige o nome de preferência (decisão do dono de 14/12/2026).
 *
 * Só este campo entra no primeiro corte. Nome civil, nascimento, situação, responsável, vínculos
 * e contatos da equipe continuam no fluxo da equipe. Endereço não existe no cadastro (lacuna).
 * A edição é direta, com histórico (antes e depois cifrados), aviso ao CM titular e "Desfazer"
 * por quem gere o caso. */
export const caminhoCadastroFamilia = '/api/familiar/pacientes/:paciente_id/cadastro';
export const caminhoAlteracoesCadastroFamilia = '/api/pacientes/:paciente_id/alteracoes-familia';

export const campoCadastroFamiliaSchema = z.literal('nome_preferencia');
const instanteSchema = z.iso.datetime({ offset: true });
const versaoPacienteSchema = z.number().int().min(1).max(2_147_483_646);

/** O que a conta de família vê do próprio cadastro editável. */
export const cadastroFamiliaSchema = z
  .object({
    paciente_id: uuidSchema,
    versao: z.number().int().min(1).max(2_147_483_647),
    nome_preferencia: z.string().nullable(),
    ultima_alteracao: z
      .object({
        tipo: z.enum(['familia', 'reversao']),
        em: instanteSchema,
        por_voce: z.boolean(),
      })
      .strict()
      .nullable(),
  })
  .strict();

/** Nome de preferência escrito pela família (revisão do #368, 14/12/2026): mesma regra do nome da
 * equipe (#355). Caractere de controle, de formatação (inclusive direção bidi e largura zero) e
 * separador de linha ou parágrafo (U+2028/U+2029) é recusado; só os espaços são normalizados. */
export const nomePreferenciaFamiliaSchema = z
  .string()
  .max(400)
  .regex(/^[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]*$/u)
  .transform((valor) => valor.replace(/\p{Zs}+/gu, ' ').trim())
  .pipe(z.string().min(1).max(200));

/** Pedido da família. `comando_id` nasce na tela e se repete nos retries do mesmo pedido. */
export const alterarCadastroFamiliaSchema = z
  .object({
    campo: campoCadastroFamiliaSchema,
    valor: nomePreferenciaFamiliaSchema,
    versao_esperada: versaoPacienteSchema,
    comando_id: uuidSchema,
  })
  .strict();

export const alteracaoCadastroFamiliaSchema = z
  .object({
    id: uuidSchema,
    campo: campoCadastroFamiliaSchema,
    /** `familia`: feita pelo Portal. `reversao`: a equipe restaurou o valor anterior. */
    tipo: z.enum(['familia', 'reversao']),
    criado_em: instanteSchema,
    valor_anterior: z.string().nullable(),
    valor_novo: z.string().nullable(),
    desfeita: z.boolean(),
    pode_desfazer: z.boolean(),
  })
  .strict();

export const historicoCadastroFamiliaSchema = z
  .object({ itens: z.array(alteracaoCadastroFamiliaSchema).max(20) })
  .strict();

export const desfazerAlteracaoFamiliaSchema = z
  .object({ alteracao_id: uuidSchema, comando_id: uuidSchema })
  .strict();

export type CadastroFamilia = z.output<typeof cadastroFamiliaSchema>;
export type AlterarCadastroFamilia = z.output<typeof alterarCadastroFamiliaSchema>;
export type AlteracaoCadastroFamilia = z.output<typeof alteracaoCadastroFamiliaSchema>;
export type HistoricoCadastroFamilia = z.output<typeof historicoCadastroFamiliaSchema>;
export type DesfazerAlteracaoFamilia = z.output<typeof desfazerAlteracaoFamiliaSchema>;

/** Domínio AAD do histórico: o antes e o depois de cada linha, separados por `campo`. */
export const aadAlteracaoCadastroFamiliaSchema = z
  .object({
    // 2C-2: o histórico dos contatos usa a mesma forma; a tabela entra na ligação e separa os domínios.
    tabela: z.enum(['cadastro.alteracao_cadastro_familia', 'cadastro.alteracao_contato_familia']),
    paciente_id: uuidSchema,
    registro_id: uuidSchema,
    campo: z.enum(['valor_anterior', 'valor_novo']),
    formato: formatoCifraSchema,
  })
  .strict();
export type AadAlteracaoCadastroFamilia = z.output<typeof aadAlteracaoCadastroFamiliaSchema>;
