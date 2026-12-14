/** Abas da aplicação sobre Radix Tabs.
 *
 *  A linguagem única de aba já estava decidida e valia para ficha, administração e
 *  financeiro.
 *
 *  Duas decisões que não podem ser "melhoradas" (`componentes.md` §15, riscos 4 e 22):
 *
 *  - A seleção mantém dois sinais: filete de 2 px no oliva da marca e peso médio.
 *  - O SINAL DE CONTINUIDADE DA FAIXA É PINTURA: os mesmos quatro gradientes
 *    `local`/`scroll` do corpo do diálogo, deitados. Sem JavaScript e sem animação, logo
 *    imune a `prefers-reduced-motion`. Trocar por sombra animada é regressão.
 *
 *  `aria-selected` continua sendo o gancho de estilo, e não `data-state`, porque as provas
 *  de tela já procuram por ele.
 */
import * as Radix from '@radix-ui/react-tabs';
import type { ComponentPropsWithRef } from 'react';
import { juntar } from './juntar';

export const Abas = Radix.Root;

/** Os quatro gradientes de `web/styles.css:1023-1031`, na horizontal. O literal
 *  `rgb(31 31 29 / 0.12)` vira `color-mix` sobre `--ink`: mesma intenção, token no lugar
 *  do valor. */
export const SINAL_ROLAGEM_HORIZONTAL =
  '[background:linear-gradient(to_right,var(--wash)_40%,transparent)_left/32px_100%_no-repeat_local,linear-gradient(to_left,var(--wash)_40%,transparent)_right/32px_100%_no-repeat_local,linear-gradient(to_right,color-mix(in_srgb,var(--ink)_12%,transparent),transparent)_left/18px_100%_no-repeat_scroll,linear-gradient(to_left,color-mix(in_srgb,var(--ink)_12%,transparent),transparent)_right/18px_100%_no-repeat_scroll]';

export const CLASSES_FAIXA = juntar(
  'flex gap-[28px] overflow-x-auto border-b border-borda [scrollbar-width:thin]',
  SINAL_ROLAGEM_HORIZONTAL,
);

export const CLASSES_ABA = juntar(
  'inline-flex flex-none items-center whitespace-nowrap',
  'min-h-alvo-toque min-w-11 px-0 py-2 ponteiro-fino-amplo:min-h-10',
  'cursor-pointer rounded-none border-0 border-b-2 border-transparent bg-transparent',
  'font-sans text-(length:--text-controle) leading-(--text-controle--line-height) font-normal text-left text-texto-suave',
  'transition-colors duration-(--mov-estado) ease-entrada motion-reduce:transition-none',
  'hover:text-texto focus-visible:outline-offset-[-2px]',
  'aria-selected:border-b-marca aria-selected:text-texto aria-selected:font-medium',
  'aria-[current=true]:border-b-marca aria-[current=true]:text-texto aria-[current=true]:font-medium',
  'aria-[current=page]:border-b-marca aria-[current=page]:text-texto aria-[current=page]:font-medium',
);

export function FaixaAbas({ className, ...resto }: ComponentPropsWithRef<typeof Radix.List>) {
  return <Radix.List {...resto} className={juntar(CLASSES_FAIXA, className)} data-faixa="abas" />;
}

export type PedidoAba = ComponentPropsWithRef<typeof Radix.Trigger> & {
  /** Contador ou estado curto em texto de apoio à direita do rótulo. */
  estado?: string;
};

export function Aba({ className, children, estado, ...resto }: PedidoAba) {
  return (
    <Radix.Trigger {...resto} className={juntar(CLASSES_ABA, className)}>
      {children}
      {estado ? <span className="ml-1.5 text-meta text-texto-suave">{estado}</span> : null}
    </Radix.Trigger>
  );
}

export function PainelAba({ className, ...resto }: ComponentPropsWithRef<typeof Radix.Content>) {
  return <Radix.Content {...resto} className={juntar('min-w-0 pt-5', className)} />;
}
