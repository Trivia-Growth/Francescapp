import { useId } from 'react';
import { type DicaDeUso, dicasDeUso } from '../../dicas-de-uso.js';
import { ConteudoPopover, GatilhoPopover, Popover } from './popover.js';

/** Margem de 12 px das bordas e, no celular, acima da barra inferior fixa. */
function margemDaDica() {
  const barra =
    typeof document === 'undefined' ? null : document.querySelector('.casca-barra-movel');
  const altura =
    barra instanceof HTMLElement && barra.offsetParent ? barra.getBoundingClientRect().height : 0;
  return { top: 12, right: 12, left: 12, bottom: 12 + altura };
}

export function DicaContextual({
  dica,
  rotulo,
  texto = dicasDeUso[dica],
}: {
  dica: DicaDeUso;
  rotulo: string;
  texto?: string;
}) {
  const id = useId();
  return (
    <Popover>
      <GatilhoPopover asChild>
        <button type="button" className="dica-contextual" aria-label={`Ajuda sobre ${rotulo}`}>
          <span aria-hidden="true">?</span>
        </button>
      </GatilhoPopover>
      <ConteudoPopover
        // Caderno v2, ADM-02: a 320 px a dica encostava na borda e cobria a barra inferior.
        collisionPadding={margemDaDica()}
        className="dica-contextual-painel"
        aria-label={`Ajuda sobre ${rotulo}`}
        aria-describedby={id}
        tabIndex={-1}
      >
        <p id={id}>{texto}</p>
      </ConteudoPopover>
    </Popover>
  );
}
