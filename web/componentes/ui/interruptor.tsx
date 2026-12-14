import type { ComponentPropsWithRef } from 'react';
import { juntar } from './juntar.js';

type PropsInterruptor = Omit<
  ComponentPropsWithRef<'input'>,
  'type' | 'role' | 'aria-checked' | 'className' | 'children'
> & {
  rotulo: string;
  className?: string;
};

export function Interruptor({ rotulo, className, ...props }: PropsInterruptor) {
  return (
    <label
      className={juntar(
        'm-0 flex min-h-alvo-toque min-w-alvo-toque items-center justify-between gap-2.5 cursor-pointer ponteiro-fino-amplo:min-h-[32px]',
        'text-corpo text-sistema-texto has-disabled:cursor-not-allowed has-disabled:text-sistema-texto-secundario',
        className,
      )}
    >
      <span>{rotulo}</span>
      <input
        {...props}
        type="checkbox"
        // biome-ignore lint/a11y/useAriaPropsForRole: no switch nativo, o checked do input já expõe o estado.
        role="switch"
        className="peer sr-only min-h-0 forced-colors:not-sr-only forced-colors:size-[18px] forced-colors:appearance-auto"
      />
      <span
        aria-hidden="true"
        className={juntar(
          'relative block h-[20px] w-[34px] shrink-0 rounded-full border border-sistema-texto-secundario bg-areia-superficie',
          'before:absolute before:top-px before:left-px before:size-4 before:rounded-full before:border before:border-sistema-texto-secundario before:bg-sistema-superficie',
          'peer-checked:border-sistema-interruptor-ativo peer-checked:bg-sistema-interruptor-ativo peer-checked:before:translate-x-3.5 peer-checked:before:border-transparent',
          'peer-disabled:opacity-60 peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-sistema-foco forced-colors:hidden',
        )}
      />
    </label>
  );
}
