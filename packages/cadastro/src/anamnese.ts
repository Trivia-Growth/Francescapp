import type { SecaoAnamnese } from '../../contracts/src/anamnese.ts';

export { validarSecoesAnamnese } from '../../contracts/src/anamnese.ts';
export type { RespostaAnamnese, SecaoAnamnese } from '../../contracts/src/anamnese.ts';

/** Identifica somente ausência e pendência explícita; não define completude clínica. */
export function localizarPendencias(secoes: readonly SecaoAnamnese[]) {
  return secoes.flatMap(({ id, camposEsperados, respostas }) => {
    const camposAusentes = camposEsperados.filter(
      (campo) => !respostas.some((resposta) => resposta.campo === campo),
    );
    const camposPendentes = camposEsperados.filter((campo) =>
      respostas.some((resposta) => resposta.campo === campo && resposta.estado === 'pendente'),
    );
    return camposAusentes.length || camposPendentes.length
      ? [{ secao: id, camposAusentes, camposPendentes }]
      : [];
  });
}
