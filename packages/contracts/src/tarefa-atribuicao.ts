import { z } from 'zod';
import { uuidSchema } from './comum.ts';

/** Tarefas atribuídas por conta (decisões de 06/12/2026). O responsável é uma conta da equipe com
 * vínculo vigente ao caso, escolhida pelo CM responsável vigente ou pela Administradora; tarefas
 * antigas mantêm o responsável em texto dentro do conteúdo da tarefa. */
export const caminhoResponsaveisTarefas = '/api/pacientes/:paciente_id/tarefas/responsaveis';
export const caminhoMinhasTarefas = '/api/meus-casos/tarefas';

const versao = z.number().int().min(0).max(2_147_483_647);

export const atribuirTarefaSchema = z
  .object({
    tarefa_id: uuidSchema,
    versao: versao.max(2_147_483_646),
    responsavel_usuario_id: uuidSchema,
  })
  .strict();

export const atribuicaoTarefaSchema = z
  .object({
    tarefa_id: uuidSchema,
    versao: versao.min(1),
    responsavel_usuario_id: uuidSchema,
    atribuida_em: z.iso.datetime({ offset: true }),
    /** Falso quando a conta perdeu o vínculo ao caso (ou deixou a equipe): o CM reatribui. */
    com_acesso: z.boolean(),
  })
  .strict();

export const contaResponsavelSchema = z
  .object({
    id: uuidSchema,
    nome: z.string().max(300).nullable(),
    /** Só quem gere o caso recebe contas elegíveis; os demais veem só os nomes atribuídos. */
    elegivel: z.boolean(),
  })
  .strict();

export const responsaveisTarefasSchema = z
  .object({
    pode_atribuir: z.boolean(),
    atribuicoes: z.array(atribuicaoTarefaSchema).max(5000),
    contas: z.array(contaResponsavelSchema).max(1000),
  })
  .strict();

export const minhasTarefasSchema = z
  .object({
    tarefas: z
      .array(z.object({ paciente_id: uuidSchema, tarefa_id: uuidSchema }).strict())
      .max(500),
  })
  .strict();

export type AtribuirTarefa = z.infer<typeof atribuirTarefaSchema>;
export type AtribuicaoTarefa = z.infer<typeof atribuicaoTarefaSchema>;
export type ContaResponsavel = z.infer<typeof contaResponsavelSchema>;
export type ResponsaveisTarefas = z.infer<typeof responsaveisTarefasSchema>;
export type MinhasTarefas = z.infer<typeof minhasTarefasSchema>;
