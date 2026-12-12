import { normalizarTermoBusca } from '../packages/contracts/src/busca-global.js';

export const PERFIS_MANUAL = {
  administracao: 'Administração',
  cm: 'Case Manager (CM)',
  profissional: 'Profissional',
  familia: 'Família',
  financeiro: 'Financeiro',
} as const;

export type PerfilManual = keyof typeof PERFIS_MANUAL;

export type TarefaManual = {
  id: string;
  titulo: string;
  perfis: readonly PerfilManual[];
  resumo: string;
  quando: string;
  caminho: string;
  passos: readonly string[];
  configurar?: readonly string[];
  conferir: readonly string[];
  duvidas?: readonly { pergunta: string; resposta: string }[];
  palavrasChave?: readonly string[];
  relacionados?: readonly string[];
};

export type CapituloManual = {
  id: string;
  titulo: string;
  tarefas: readonly TarefaManual[];
};

export function normalizarBuscaManual(texto: string): string {
  return normalizarTermoBusca(texto)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function indexarManual(capitulos: readonly CapituloManual[]) {
  return capitulos.flatMap((capitulo) =>
    capitulo.tarefas.map((tarefa) => ({
      capitulo: capitulo.id,
      tarefa,
      termos: normalizarBuscaManual(
        [
          tarefa.titulo,
          tarefa.resumo,
          tarefa.caminho,
          capitulo.titulo,
          ...tarefa.passos,
          ...tarefa.conferir,
          ...tarefa.perfis.map((perfil) => PERFIS_MANUAL[perfil]),
          ...(tarefa.palavrasChave ?? []),
        ].join(' '),
      ),
    })),
  );
}
