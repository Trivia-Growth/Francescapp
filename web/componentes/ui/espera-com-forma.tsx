/** Espera no formato do conteúdo que vai chegar (carregamento progressivo, Orca 29; proposta 3
 *  do relatório de UI de 05/12/2026). Substitui a frase "Carregando…" que ocupava uma linha e,
 *  quando o conteúdo chegava, empurrava tudo abaixo: o salto de layout medido no build de
 *  produção (CLS de 0,16 a 0,34 em Seu dia e Casos).
 *
 *  A frase continua, só para o leitor de tela, num `<output>` (papel `status`). A forma é
 *  decorativa, em CSS (`web/estilos/espera-com-forma.css`): blocos parados no tom `--soft`, com o
 *  mesmo atraso de 300 ms da espera com forma de `aria-busy`, sem varredura nova (VIS-013). O
 *  espaço fica reservado desde o primeiro quadro; só a cor aparece depois do atraso.
 *
 *  `Esqueleto` (`aria-busy`) continua sendo a espera de região que JÁ mostra conteúdo (recuo) ou
 *  que é esvaziada de propósito; esta peça é para o lugar onde antes havia só a frase. */

export type FormaConteudo = 'indicadores' | 'linhas' | 'lista';

const QUANTIDADE: Record<FormaConteudo, number> = { indicadores: 4, linhas: 3, lista: 4 };

export function EsperaComForma({
  forma,
  rotulo,
  quantidade = QUANTIDADE[forma],
}: {
  forma: FormaConteudo;
  rotulo: string;
  quantidade?: number;
}) {
  return (
    <div className="espera-forma" data-forma-conteudo={forma}>
      <output className="sr-only">{rotulo}</output>
      {Array.from({ length: quantidade }, (_, indice) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: blocos fixos e decorativos, nunca reordenados.
        <span key={indice} aria-hidden="true" />
      ))}
    </div>
  );
}
