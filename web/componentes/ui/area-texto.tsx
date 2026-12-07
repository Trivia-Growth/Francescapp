import type { DicaDeUso } from '../../dicas-de-uso.js';
import type { ComponentPropsWithRef } from 'react';
import { EnvelopeCampo, classesAreaTexto, descritores } from './campo.js';

/** Área de texto do Sistema §3: a moldura do `Campo` (borda, texto 16/24, recuo de 16 px,
 *  foco e erro) com raio 10 px, altura inicial de 120 px e expansão vertical. A altura em
 *  linhas é prop (`linhas`); abaixo de 120 px vale o mínimo do Sistema. */

/* `ComponentPropsWithRef` e não `TextareaHTMLAttributes`: o segundo não inclui `ref`. Mesma
   armadilha de `campo.tsx` e `botao.tsx` — sem referência a tela não move o foco nem
   limpa o controle por código, e acaba presa ao marcador cru do kit antigo. No React 19
   `ref` é propriedade comum e segue no espalhamento, sem `forwardRef`. */
export type PropsAreaTexto = Omit<ComponentPropsWithRef<'textarea'>, 'id' | 'rows'> & {
  id: string;
  rotulo: string;
  marcaRotulo?: string;
  dica?: string;
  dicaContextual?: DicaDeUso;
  erro?: string;
  /** Altura em linhas. Padrão 4; é o que substitui o ajuste por tela. */
  linhas?: number;
  classeEnvelope?: string;
};

export function AreaTexto({
  id,
  rotulo,
  marcaRotulo,
  dica,
  dicaContextual,
  erro,
  linhas = 4,
  classeEnvelope,
  className,
  ...resto
}: PropsAreaTexto) {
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
      <textarea
        id={id}
        rows={linhas}
        aria-describedby={descritores(id, dica)}
        aria-invalid={erro ? true : undefined}
        className={classesAreaTexto(Boolean(erro), className)}
        {...resto}
      />
    </EnvelopeCampo>
  );
}
