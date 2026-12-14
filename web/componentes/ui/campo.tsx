import { cva } from 'class-variance-authority';
import type { ComponentPropsWithRef, ReactNode } from 'react';
import type { DicaDeUso } from '../../dicas-de-uso.js';
import { DicaContextual } from './dica-contextual.js';
import { juntar } from './juntar.js';

/** Campo de texto: rótulo acima, controle, dica e erro na mesma coluna
 *  (`web/estilos/ui.css:117-173`, `web/ui/basicos.ts:60-115`).
 *
 *  Três garantias que não podem se perder na migração:
 *  1. `aria-describedby` aponta dica **e** erro, sempre, na mesma ordem
 *     (`basicos.ts:89-104`);
 *  2. o nó de erro está sempre montado e some por `:empty`, para o texto aparecer sem
 *     empurrar a linha seguinte (`ui.css:166-173`);
 *  3. `aria-invalid` é acoplado ao texto do erro — nunca borda vermelha sem frase
 *     (`basicos.ts:109-113`). */

/** Campo, área de texto e seleção compartilham borda, texto e foco. */
const estiloCampo = cva(
  [
    'block w-full min-w-0 rounded-sistema-controle border px-sistema-4 py-1.5',
    'bg-sistema-superficie text-sistema-texto caret-sistema-acao',
    'font-sans text-corpo placeholder:text-sistema-exemplo-campo! placeholder:italic',
    'disabled:bg-sistema-fundo-desabilitado disabled:text-sistema-desabilitado',
    'disabled:placeholder:text-sistema-texto-secundario!',
    'focus-visible:outline-3 focus-visible:outline-offset-(--recuo-foco) focus-visible:outline-sistema-foco',
    'aria-invalid:border-sistema-erro',
  ],
  {
    variants: {
      invalido: { true: 'border-sistema-erro', false: 'border-sistema-contorno' },
      forma: {
        linha: 'min-h-alvo-toque ponteiro-fino-amplo:min-h-(--controle-fino)',
        area: 'min-h-[120px] supports-[field-sizing:content]:min-h-[84px] supports-[field-sizing:content]:field-sizing-content resize-y',
      },
    },
    defaultVariants: { forma: 'linha' },
  },
);

/** O controle nativo de `SelecaoAprimorada` e `CampoData` guarda o valor enviado e fica
 *  fora da vista; o controle aprimorado ao lado é o que a pessoa usa. */
export const classeNativoOculto =
  'pointer-events-none absolute -m-px size-px border-0 p-0 opacity-0';

/** Estilo do controle para campos que pertencem ao HTML da página. */
export function classesCampo(invalido = false, className?: string): string {
  return juntar(estiloCampo({ invalido }), className);
}

/** A área cresce com o texto quando suportado e mantém espaço para quatro linhas no fallback. */
export function classesAreaTexto(invalido = false, className?: string): string {
  return juntar(estiloCampo({ invalido, forma: 'area' }), className);
}

export type PropsEnvelope = {
  /** Id do controle: liga `label`, dica e erro. Obrigatório, como em `basicos.ts:35`. */
  id: string;
  rotulo: string;
  idRotulo?: string;
  idControle?: string;
  /** Informação curta do rótulo: obrigatoriedade, opção ou unidade. */
  marcaRotulo?: string;
  /** A linha que explica o campo, abaixo dele. */
  dica?: string;
  dicaContextual?: DicaDeUso;
  /** Frase do erro. Vazia significa sem erro: o nó continua montado. */
  erro?: string;
  className?: string;
  children: ReactNode;
};

/** Invólucro do campo. `min-width: 0` é o que impede o controle de estourar a grade do
 *  diálogo no celular (`ui.css:122`). */
export function EnvelopeCampo({
  id,
  rotulo,
  idRotulo,
  idControle = id,
  marcaRotulo,
  dica,
  dicaContextual,
  erro,
  className,
  children,
}: PropsEnvelope) {
  const rotuloDoCampo = (
    <label
      id={idRotulo}
      htmlFor={idControle}
      className="m-0 flex flex-wrap items-baseline justify-start gap-x-1.5 gap-y-1 text-(length:--text-rotulo) leading-(--text-rotulo--line-height) font-medium"
    >
      <span>{rotulo}</span>
      {marcaRotulo ? (
        <span
          className={juntar(
            'text-sistema-texto-secundario text-meta',
            marcaRotulo === 'obrigatório' && 'sr-only',
          )}
        >
          {marcaRotulo === 'opcional' ? <span aria-hidden="true">· </span> : null}
          {marcaRotulo}
        </span>
      ) : null}
    </label>
  );
  return (
    <div className={juntar('grid min-w-0 gap-1.5 mb-4', className)}>
      {dicaContextual ? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-sistema-1">
          {rotuloDoCampo}
          <DicaContextual dica={dicaContextual} rotulo={rotulo} />
        </div>
      ) : (
        rotuloDoCampo
      )}
      {children}
      {dica ? (
        <p id={`${id}-dica`} className="m-0 max-w-texto text-sistema-texto-secundario text-meta">
          {dica}
        </p>
      ) : null}
      <p id={`${id}-erro`} className="m-0 text-sistema-erro text-meta empty:hidden">
        {erro}
      </p>
    </div>
  );
}

/** Ids que descrevem o controle: dica e erro, nessa ordem, e o erro sempre presente. */
export function descritores(id: string, dica?: string): string {
  return dica ? `${id}-dica ${id}-erro` : `${id}-erro`;
}

/* `ComponentPropsWithRef` e não `InputHTMLAttributes`: o segundo não inclui `ref`, e por
   isso o campo não podia ser referenciado. Telas que precisam mover o foco ou limpar o
   controle — a de acesso, por exemplo — ficavam presas ao `<input>` cru do kit antigo.
   No React 19 `ref` é propriedade comum e segue no espalhamento, sem `forwardRef`. */
export type PropsCampo = Omit<ComponentPropsWithRef<'input'>, 'id' | 'type'> & {
  id: string;
  rotulo: string;
  tipo?: string;
  marcaRotulo?: string;
  dica?: string;
  dicaContextual?: DicaDeUso;
  erro?: string;
  /** Classe do invólucro; o `className` continua indo para o controle. */
  classeEnvelope?: string;
};

export function Campo({
  id,
  rotulo,
  tipo = 'text',
  marcaRotulo,
  dica,
  dicaContextual,
  erro,
  classeEnvelope,
  className,
  ...resto
}: PropsCampo) {
  return (
    <EnvelopeCampo
      id={id}
      rotulo={rotulo}
      marcaRotulo={marcaRotulo}
      dica={dica}
      dicaContextual={dicaContextual}
      erro={erro}
      className={classeEnvelope}
    >
      <input
        id={id}
        type={tipo}
        aria-required={marcaRotulo === 'obrigatório' || undefined}
        aria-describedby={descritores(id, dica)}
        aria-invalid={erro ? true : undefined}
        className={classesCampo(Boolean(erro), className)}
        {...resto}
      />
    </EnvelopeCampo>
  );
}
