import type { DicaDeUso } from '../../dicas-de-uso.js';
import type { ComponentPropsWithRef } from 'react';
import { useAreaTextoCrescente } from './area-texto-crescente.js';
import { EnvelopeCampo, classesAreaTexto, descritores } from './campo.js';
import { juntar } from './juntar.js';

/* `ComponentPropsWithRef` e não `TextareaHTMLAttributes`: o segundo não inclui `ref`. Mesma
   armadilha de `campo.tsx` e `botao.tsx` — sem referência a tela não move o foco nem
   limpa o controle por código, e acaba presa ao marcador cru do kit antigo. No React 19
   `ref` é propriedade comum e fica associada ao crescimento, sem `forwardRef`. */
export type PropsAreaTexto = Omit<ComponentPropsWithRef<'textarea'>, 'id' | 'rows'> & {
  id: string;
  rotulo: string;
  marcaRotulo?: string;
  dica?: string;
  dicaContextual?: DicaDeUso;
  erro?: string;
  /** Quando informada, conserva a altura inicial em linhas com ajuste vertical manual. */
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
  linhas,
  classeEnvelope,
  className,
  ref,
  ...resto
}: PropsAreaTexto) {
  const campo = useAreaTextoCrescente(ref, linhas === undefined);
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
        ref={campo}
        rows={linhas ?? 4}
        aria-required={marcaRotulo === 'obrigatório' || undefined}
        aria-describedby={descritores(id, dica)}
        aria-invalid={erro ? true : undefined}
        className={classesAreaTexto(
          Boolean(erro),
          linhas === undefined
            ? className
            : juntar('supports-[field-sizing:content]:field-sizing-fixed', className),
        )}
        {...resto}
      />
    </EnvelopeCampo>
  );
}
