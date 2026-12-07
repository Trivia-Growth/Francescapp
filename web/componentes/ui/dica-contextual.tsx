import { useId } from 'react';
import { type DicaDeUso, dicasDeUso } from '../../dicas-de-uso.js';
import { ConteudoPopover, GatilhoPopover, Popover } from './popover.js';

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
