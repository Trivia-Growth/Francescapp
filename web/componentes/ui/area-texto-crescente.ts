import { type Ref, useCallback, useLayoutEffect, useRef } from 'react';
import { EVENTO_VALOR_NATIVO } from './valor-nativo.js';

function observarAltura(campo: HTMLTextAreaElement) {
  let larguraAnterior = 0;
  let valorAnterior: string | undefined;
  let aposReset = 0;
  const formulario = campo.form;

  function ajustar() {
    const largura = campo.offsetWidth;
    if (largura && (largura !== larguraAnterior || campo.value !== valorAnterior)) {
      valorAnterior = campo.value;
      const rolagem = campo.style.overflowY;
      // A barra temporária reduziria a largura disponível para as quebras de linha.
      campo.style.overflowY = 'hidden';
      campo.style.setProperty('--altura-area-texto', '0px');
      const bordas = campo.offsetHeight - campo.clientHeight;
      campo.style.setProperty('--altura-area-texto', `${campo.scrollHeight + bordas}px`);
      campo.style.overflowY = rolagem;
    }
    larguraAnterior = largura;
  }

  function aoRedefinir() {
    cancelAnimationFrame(aposReset);
    aposReset = requestAnimationFrame(ajustar);
  }

  function aoCarregarFontes() {
    larguraAnterior = 0;
    ajustar();
  }

  const observador =
    typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(ajustar);
  observador?.observe(campo);
  if (!observador) window.addEventListener('resize', ajustar);
  campo.addEventListener('input', ajustar);
  campo.addEventListener(EVENTO_VALOR_NATIVO, ajustar);
  formulario?.addEventListener('reset', aoRedefinir);
  document.fonts?.addEventListener('loadingdone', aoCarregarFontes);
  ajustar();

  function limpar() {
    observador?.disconnect();
    if (!observador) window.removeEventListener('resize', ajustar);
    campo.removeEventListener('input', ajustar);
    campo.removeEventListener(EVENTO_VALOR_NATIVO, ajustar);
    formulario?.removeEventListener('reset', aoRedefinir);
    document.fonts?.removeEventListener('loadingdone', aoCarregarFontes);
    cancelAnimationFrame(aposReset);
    campo.style.removeProperty('--altura-area-texto');
  }

  return { ajustar, limpar };
}

/** Complementa classesAreaTexto em navegadores sem crescimento nativo. */
export function useAreaTextoCrescente(ref?: Ref<HTMLTextAreaElement>, cresce = true) {
  const altura = useRef<ReturnType<typeof observarAltura> | undefined>(undefined);

  // Valores controlados já estão no DOM antes da pintura, mesmo sem evento de digitação.
  useLayoutEffect(() => {
    altura.current?.ajustar();
  });

  return useCallback(
    (campo: HTMLTextAreaElement | null) => {
      if (!campo) return;
      const limparRef = typeof ref === 'function' ? ref(campo) : undefined;
      if (ref && typeof ref !== 'function') ref.current = campo;
      const medida =
        cresce && !globalThis.CSS?.supports('field-sizing', 'content')
          ? observarAltura(campo)
          : undefined;
      altura.current = medida;
      return () => {
        medida?.limpar();
        if (altura.current === medida) altura.current = undefined;
        if (typeof limparRef === 'function') limparRef();
        else if (typeof ref === 'function') ref(null);
        else if (ref) ref.current = null;
      };
    },
    [cresce, ref],
  );
}
