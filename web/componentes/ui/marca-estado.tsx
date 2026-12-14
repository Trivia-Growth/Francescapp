import { cva } from 'class-variance-authority';
import type { ComponentPropsWithRef, ReactNode } from 'react';
import { juntar } from './juntar.js';

export type TomMarcaEstado = 'padrao' | 'contorno' | 'suave' | 'aguardando' | 'atencao';

/* `ComponentPropsWithRef` e não `HTMLAttributes`: o segundo não inclui `ref`. Mesma
   armadilha de `campo.tsx` e `botao.tsx` — sem referência a tela não move o foco nem
   limpa o controle por código, e acaba presa ao marcador cru do kit antigo. No React 19
   `ref` é propriedade comum e segue no espalhamento, sem `forwardRef`. */
export type PropsMarcaEstado = ComponentPropsWithRef<'span'> & {
  tom?: TomMarcaEstado;
  children: ReactNode;
};

const neutro =
  'border-borda bg-sistema-superficie text-sistema-texto-secundario before:bg-sistema-contorno';

const estiloMarcaEstado = cva(
  [
    'inline-flex min-h-[22px] max-w-full items-center gap-1.5 rounded-pilula border border-transparent px-sistema-2 py-px',
    'text-(length:--text-selo) leading-(--text-selo--line-height) font-medium',
    'before:size-1.5 before:shrink-0 before:rounded-full',
  ],
  {
    variants: {
      tom: {
        padrao: 'bg-sistema-hoje text-sistema-acao before:bg-sistema-marca',
        contorno: neutro,
        suave: neutro,
        aguardando: 'bg-sistema-fundo-aviso text-sistema-aviso before:bg-aviso-filete',
        atencao: 'bg-sistema-fundo-erro text-sistema-erro before:bg-sistema-erro',
      } satisfies Record<TomMarcaEstado, string>,
    },
  },
);

export function MarcaEstado({ tom = 'padrao', className, children, ...resto }: PropsMarcaEstado) {
  return (
    <span data-tom={tom} className={juntar(estiloMarcaEstado({ tom }), className)} {...resto}>
      {children}
    </span>
  );
}
