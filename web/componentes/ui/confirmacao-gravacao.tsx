import type { ComponentPropsWithRef } from 'react';
import { juntar } from './juntar.js';

/** Confirmação discreta de gravação: a região de estado de uma tela que grava.
 *
 *  O que ela garante, e a tela não precisa repetir:
 *  - `role="status"` com `aria-live="polite"`, no mesmo `<p>` que já fica montado: o leitor
 *    de tela anuncia a troca de texto sem a região precisar nascer junto da mensagem.
 *  - Nunca recebe nem move o foco. É texto, não diálogo nem botão, e some junto da tela.
 *  - `salvo` marca só o sucesso: filete oliva à esquerda (`--primary`, a régua da marca,
 *    enquanto o marketing não entrega uma cor de sucesso) e a entrada calma de 180ms já
 *    aprovada no VIS-013. O texto continua sendo o sinal — a cor nunca é o único (VIS-014).
 *    Sem ícone de festa, sem som, sem celebração.
 *  - Movimento reduzido: o bloco único de `prefers-reduced-motion` em `web/styles.css`
 *    zera a entrada; o filete permanece.
 *  - Erro e mensagens neutras usam a mesma região sem `salvo`, e `data-tone="error"` nunca
 *    anima (regra global).
 *
 *  Fica no DOM mesmo vazia (`:empty` a esconde): trocar de região por mensagem faria o leitor
 *  de tela perder o anúncio. */
export type PropsConfirmacaoGravacao = ComponentPropsWithRef<'p'> & {
  /** A gravação foi confirmada pelo servidor. */
  salvo?: boolean;
};

export function ConfirmacaoGravacao({
  salvo = false,
  className,
  children,
  ...resto
}: PropsConfirmacaoGravacao) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: `role="status"` no `<p>` é o gancho que as telas e as provas já usam; `<output>` não aparece como `[role="status"]` nos seletores delas.
    <p
      role="status"
      aria-live="polite"
      data-confirmacao={salvo ? 'salvo' : undefined}
      className={juntar('m-0 empty:hidden', className)}
      {...resto}
    >
      {children}
    </p>
  );
}
