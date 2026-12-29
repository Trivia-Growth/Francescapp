import { z } from 'zod';
import { uuidSchema } from './comum.ts';

export const caminhoAnotacoes = '/api/perfil/anotacoes-ajustes';
export const limiteTextoAnotacao = 2000;
export const destinos = {
  home: 'Seu dia',
  agenda: 'Agenda',
  carteira: 'Casos',
  administracao: 'Administração',
  regras: 'Como funciona',
} as const;

export const secoes = {
  visao: 'Visão do caso',
  'linha-tempo': 'Linha do tempo',
  anamnese: 'Anamnese',
  saude: 'Saúde',
  crise: 'Plano de crise',
  contexto: 'Rotina e recursos',
  encaminhamentos: 'Encaminhamentos',
  'escala-turnos': 'Escala de turnos',
  'gestao-caso': 'Complexidade e responsável',
  dados: 'Dados da pessoa acompanhada',
  'agenda-familiar': 'Agenda',
  'falar-com-equipe': 'Pedir retorno',
  'mensagens-familia': 'Mensagens',
  diario: 'Diário',
  pendencias: 'Pendências',
  tarefas: 'Tarefas',
  documentos: 'Documentos',
  plano: 'Plano de cuidado',
  orientacoes: 'Orientações',
  'relatorios-turno': 'Relatórios do cuidado',
  'relatorio-mensal': 'Relatório à família',
  'meu-turno': 'Meu turno',
  'execucao-cuidado': 'Execução e relatórios',
  rede: 'Rede de cuidado',
  cadastro: 'Cadastro',
  'acesso-familia': 'Acesso da família',
  equipe: 'Equipe com acesso',
  exportacao: 'Exportação',
} as const;

export const areasAdministrativas = {
  configuracao: 'Configuração',
  acessos: 'Acessos',
  equipe: 'Equipe',
  'dar-acesso': 'Dar acesso a alguém',
  'convidar-equipe': 'Convidar alguém',
  'plano-cuidado': 'Plano de cuidado',
  'modelo-ficha-plantao': 'Ficha de plantão — modelo',
  'papel-declarado': 'Papéis na rede de cuidado',
  'estado-emocional': 'Opções de estado emocional',
  'plano-de-crise': 'Quem aprova plano de crise',
  'financeiro-concessao': 'Quem vê o financeiro',
  integracoes: 'Integrações',
  auditoria: 'Histórico de ações',
  solicitacoes: 'Pedidos de dados pessoais',
} as const;

export const telas = [
  ...Object.values(destinos),
  ...Object.values(secoes),
  ...Object.values(areasAdministrativas),
  'Cadastro guiado',
  'Ficha do caso',
  'Meu acompanhamento',
  'Financeiro',
  'Instalar o app',
] as const;

export const conteudoAnotacaoSchema = z
  .object({
    tela: z.enum(telas),
    texto: z
      .string()
      .trim()
      .min(1)
      .max(limiteTextoAnotacao)
      .refine((texto) => !texto.includes('\0')),
  })
  .strict();
export const novaAnotacaoSchema = conteudoAnotacaoSchema.extend({ id: uuidSchema }).strict();
export type NovaAnotacao = z.infer<typeof novaAnotacaoSchema>;
export const reciboAnotacaoSchema = z.object({ id: uuidSchema }).strict();
export const cursorAnotacoesSchema = z.number().int().positive().safe();
export const metadadosAnotacaoSchema = z
  .object({
    ordem: cursorAnotacoesSchema,
    id: uuidSchema,
    data: z.string().datetime({ offset: true }),
    autor: z.string().min(1).max(64),
  })
  .strict();
export const paginaAnotacoesSchema = z
  .object({
    itens: z.array(metadadosAnotacaoSchema.merge(conteudoAnotacaoSchema)).max(30),
    proxima: cursorAnotacoesSchema.nullable(),
  })
  .strict();
export type PaginaAnotacoes = z.infer<typeof paginaAnotacoesSchema>;
