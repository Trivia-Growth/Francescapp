/** Caminhos das telas do BFF (sem dependências, para a tabela de encaminhamento). */
export const caminhosTelaFicha = {
  ficha: '/api/telas/ficha/:paciente_id',
  blocos: '/api/telas/ficha/:paciente_id/blocos',
} as const;
