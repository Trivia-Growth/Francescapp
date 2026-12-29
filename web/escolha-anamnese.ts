/** Até três alternativas cabem lado a lado na leitura de uma pergunta curta. */
export function usarLista(pergunta: { tipo: string; opcoes?: readonly string[] }) {
  return pergunta.tipo === 'unica' && (pergunta.opcoes?.length ?? 0) >= 4;
}
