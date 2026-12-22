import { Check } from 'lucide-react';
import type { ComponentPropsWithRef } from 'react';
import { juntar } from './juntar.js';

type PropsCaixaMarcar = Omit<ComponentPropsWithRef<'input'>, 'type' | 'className' | 'children'> & {
  tipo?: 'checkbox' | 'radio';
  rotulo: string;
  className?: string;
};

/** A linha inteira é o rótulo do controle nativo, incluindo no toque. */
export function CaixaMarcar({ tipo = 'checkbox', rotulo, className, ...props }: PropsCaixaMarcar) {
  return (
    <label
      className={juntar(
        'm-0 flex min-h-alvo-toque min-w-alvo-toque items-center justify-start gap-2.5 cursor-pointer ponteiro-fino-amplo:min-h-[32px]',
        'text-corpo text-sistema-texto has-disabled:cursor-not-allowed has-disabled:text-sistema-texto-secundario',
        className,
      )}
    >
      <input
        {...props}
        type={tipo}
        className="peer sr-only min-h-0 forced-colors:not-sr-only forced-colors:size-[18px] forced-colors:appearance-auto"
      />
      <span
        aria-hidden="true"
        className={juntar(
          'grid size-[18px] shrink-0 place-items-center border-[1.5px] border-sistema-contorno bg-sistema-superficie',
          'peer-disabled:opacity-60 peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-sistema-foco forced-colors:hidden',
          tipo === 'radio'
            ? 'rounded-full peer-checked:border-sistema-acao peer-checked:before:size-2 peer-checked:before:rounded-full peer-checked:before:bg-sistema-acao'
            : 'rounded-[5px] text-transparent peer-checked:border-sistema-acao peer-checked:bg-sistema-acao peer-checked:text-sistema-superficie',
        )}
      >
        {tipo === 'checkbox' ? <Check size={13} strokeWidth={2} /> : null}
      </span>
      <span>{rotulo}</span>
    </label>
  );
}
