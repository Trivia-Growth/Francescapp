import { cva } from 'class-variance-authority';
import { TriangleAlert } from 'lucide-react';
import type { ComponentPropsWithRef, MouseEvent, ReactNode } from 'react';
import { juntar } from './juntar.js';

export type PesoBotao = 'principal' | 'secundario' | 'discreto' | 'perigo';
type TamanhoBotao = 'padrao' | 'linha';

/* `ComponentPropsWithRef` e não `ButtonHTMLAttributes`, pelo mesmo motivo do `Campo`: o
   segundo não inclui `ref`, e sem referência um botão não pode receber foco inicial por
   código. Era o que mantinha o rodapé do diálogo preso ao `<button>` cru do kit antigo.
   No React 19 `ref` é propriedade comum e segue no espalhamento, sem `forwardRef`. */
export type PropsBotao = Omit<ComponentPropsWithRef<'button'>, 'type'> & {
  /** Peso da ação na página. Padrão `secundario`, como em `basicos.ts:25`. */
  peso?: PesoBotao;
  /** Medida compacta para ações dentro de uma linha de lista. */
  tamanho?: TamanhoBotao;
  /** Preenche o botão de perigo no diálogo que confirma a ação. */
  confirmacao?: boolean;
  /** `type` do botão. Padrão `button`: submeter é decisão explícita. */
  tipo?: 'button' | 'submit';
  /** Ocupa a largura inteira do contêiner. */
  largo?: boolean;
  /** Mantém o foco e a largura enquanto a gravação está pendente. */
  salvando?: boolean;
  /** Vira `data-acao`, o gancho que os testes de tela já usam. */
  marca?: string;
  /** Vira `aria-label` quando o rótulo visível não basta para quem ouve. */
  rotuloLeitura?: string;
  /** Nome de domínio para o clique; equivale a `onClick`. */
  aoAtivar?: (evento: MouseEvent<HTMLButtonElement>) => void;
  children: ReactNode;
};

const estiloBotao = cva(
  [
    'inline-flex min-h-alvo-toque min-w-alvo-toque items-center justify-center gap-sistema-2',
    'rounded-sistema-controle border border-transparent',
    'font-sans text-controle text-center no-underline',
    'cursor-pointer transition-colors ease-out [transition-duration:var(--movimento-controle)] motion-reduce:transition-none',
    'focus-visible:outline-sistema-foco focus-visible:[outline-width:var(--espessura-foco)] focus-visible:[outline-offset:var(--recuo-foco)]',
    'disabled:cursor-not-allowed disabled:opacity-100 disabled:bg-sistema-fundo-desabilitado disabled:text-sistema-desabilitado',
    'aria-disabled:cursor-not-allowed aria-disabled:opacity-100 aria-disabled:bg-sistema-fundo-desabilitado aria-disabled:text-sistema-desabilitado',
  ],
  {
    variants: {
      peso: {
        principal: [
          'bg-sistema-acao text-sistema-superficie',
          '[&:hover:not(:active):not(:disabled):not([aria-disabled=true])]:bg-sistema-acao-hover',
          '[&:active:not(:disabled):not([aria-disabled=true])]:bg-sistema-acao-pressionada',
        ],
        secundario: [
          'border-sistema-contorno-secundario bg-sistema-superficie text-sistema-acao',
          '[&:hover:not(:active):not(:disabled):not([aria-disabled=true])]:bg-sistema-hoje [&:hover:not(:disabled):not([aria-disabled=true])]:underline',
          '[&:active:not(:disabled):not([aria-disabled=true])]:bg-sistema-fundo-desabilitado',
        ],
        discreto: [
          'bg-transparent text-sistema-acao-discreta underline-offset-[0.2em]',
          '[&:hover:not(:disabled):not([aria-disabled=true])]:underline',
          '[&:active:not(:disabled):not([aria-disabled=true])]:bg-sistema-fundo-desabilitado',
        ],
        perigo: [
          'border-sistema-contorno-perigo bg-sistema-superficie text-sistema-erro',
          '[&:hover:not(:active):not(:disabled):not([aria-disabled=true])]:bg-sistema-fundo-erro',
          '[&:active:not(:disabled):not([aria-disabled=true])]:bg-sistema-fundo-erro',
        ],
      } satisfies Record<PesoBotao, string[]>,
      tamanho: {
        padrao: 'ponteiro-fino-amplo:min-h-(--controle-fino) px-sistema-4 py-2',
        linha:
          'ponteiro-fino-amplo:min-h-[32px] px-sistema-3 py-1 text-(length:--text-meta) leading-(--text-meta--line-height) font-medium',
      },
      confirmacao: { true: '' },
      largo: { true: 'w-full' },
    },
    compoundVariants: [
      {
        peso: 'perigo',
        confirmacao: true,
        class: [
          'border-transparent bg-sistema-erro text-sistema-superficie',
          '[&:hover:not(:active):not(:disabled):not([aria-disabled=true])]:bg-sistema-perigo-hover',
          '[&:active:not(:disabled):not([aria-disabled=true])]:bg-sistema-perigo-pressionada',
        ],
      },
    ],
    defaultVariants: { peso: 'secundario', tamanho: 'padrao' },
  },
);

/** Aparência do botão para os controles e links que pertencem ao HTML da página. */
export function classesBotao({
  peso,
  tamanho,
  confirmacao,
  largo,
  className,
}: {
  peso?: PesoBotao;
  tamanho?: TamanhoBotao;
  confirmacao?: boolean;
  largo?: boolean;
  className?: string;
}): string {
  return juntar(estiloBotao({ peso, tamanho, confirmacao, largo }), className);
}

export function Botao({
  peso = 'secundario',
  tamanho,
  confirmacao,
  tipo = 'button',
  largo,
  salvando,
  marca,
  rotuloLeitura,
  aoAtivar,
  onClick,
  className,
  children,
  'aria-disabled': ariaDisabled,
  'aria-label': ariaLabel,
  ...resto
}: PropsBotao) {
  const acionar = aoAtivar ?? onClick;
  return (
    <button
      type={tipo}
      data-peso={peso}
      data-acao={marca}
      aria-label={salvando ? 'Salvando…' : (ariaLabel ?? rotuloLeitura)}
      aria-disabled={salvando || ariaDisabled}
      className={classesBotao({ peso, tamanho, confirmacao, largo, className })}
      onClick={(evento) => {
        // Focável e anunciável, mas inerte: sem isto a ação dispara mesmo desabilitada.
        if (evento.currentTarget.getAttribute('aria-disabled') === 'true') {
          evento.preventDefault();
          return;
        }
        acionar?.(evento);
      }}
      {...resto}
    >
      {peso === 'perigo' && !confirmacao ? (
        <TriangleAlert aria-hidden="true" size={16} strokeWidth={1.5} />
      ) : null}
      {salvando === undefined ? (
        children
      ) : (
        // As duas legendas medem a mesma célula desde o repouso. Trocar de legenda
        // conserva a largura e o próprio nó focado.
        <span className="inline-grid items-center">
          <span
            aria-hidden={salvando}
            className={juntar(
              'col-start-1 row-start-1 inline-flex items-center justify-center gap-sistema-2',
              salvando && 'invisible',
            )}
          >
            {children}
          </span>
          <span
            aria-hidden={!salvando}
            className={juntar('col-start-1 row-start-1', !salvando && 'invisible')}
          >
            Salvando…
          </span>
        </span>
      )}
    </button>
  );
}
