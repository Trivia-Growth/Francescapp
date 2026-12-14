import type { DicaDeUso } from '../../dicas-de-uso.js';
import type { ComponentPropsWithRef } from 'react';
import { EnvelopeCampo, classesCampo, descritores } from './campo.js';
import { juntar } from './juntar.js';

/** O `<select>` nativo vestido com as medidas do campo (§2 e §4 de `componentes.md`).
 *
 *  Não é a seleção aprimorada de `web/ui/selecao.ts` — essa, com lista própria, teclado
 *  de combobox e busca por letra, é `selecao-busca.tsx`. Aqui o controle do navegador
 *  continua inteiro: ele é dono do valor, está na ordem de tabulação, abre com o teclado
 *  do sistema e funciona sem script nenhum. Para a maioria das telas é o que basta, e é
 *  o que não tem como regredir.
 *
 *  A seta continua sendo a do navegador: desenhá-la exigiria pintar um filete, e o
 *  oliva — o único tom de marca que serve para isso — não pode virar cor de texto
 *  (`design.md:78-80`). Sem `appearance-none`, não há seta a repor. */

/* `ComponentPropsWithRef` e não `SelectHTMLAttributes`: o segundo não inclui `ref`. Mesma
   armadilha de `campo.tsx` e `botao.tsx` — sem referência a tela não move o foco nem
   limpa o controle por código, e acaba presa ao marcador cru do kit antigo. No React 19
   `ref` é propriedade comum e segue no espalhamento, sem `forwardRef`. */
export type PropsSelecaoSimples = Omit<ComponentPropsWithRef<'select'>, 'id'> & {
  id: string;
  rotulo: string;
  marcaRotulo?: string;
  dica?: string;
  dicaContextual?: DicaDeUso;
  erro?: string;
  classeEnvelope?: string;
};

export function SelecaoSimples({
  id,
  rotulo,
  marcaRotulo,
  dica,
  dicaContextual,
  erro,
  classeEnvelope,
  className,
  children,
  ...resto
}: PropsSelecaoSimples) {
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
      <select
        id={id}
        aria-required={marcaRotulo === 'obrigatório' || undefined}
        aria-describedby={descritores(id, dica)}
        aria-invalid={erro ? true : undefined}
        className={classesCampo(Boolean(erro), juntar('cursor-pointer', className))}
        {...resto}
      >
        {children}
      </select>
    </EnvelopeCampo>
  );
}
