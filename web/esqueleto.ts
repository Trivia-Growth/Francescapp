const indicadores = new WeakMap<HTMLElement, HTMLElement>();

/** Feedback visual de uma ação em curso; a mensagem acessível permanece no status da tela. */
export function iniciarAcao(botao: HTMLElement): () => void {
  const indicador = document.createElement('span');
  /* Ponto girando no canto do botão, depois de 300 ms; o texto da espera fica no status. */
  indicador.className =
    'pointer-events-none absolute top-[3px] right-[3px] m-0 inline-block size-2 rounded-full border-2 border-current border-r-transparent animate-[loading-reveal_0s_linear_300ms_backwards,loading-spin_.8s_linear_300ms_infinite]';
  indicador.dataset.indicador = '';
  indicador.setAttribute('aria-hidden', 'true');
  botao.classList.add('relative');
  indicadores.get(botao)?.remove();
  indicadores.set(botao, indicador);
  botao.setAttribute('aria-busy', 'true');
  botao.append(indicador);
  return () => {
    indicador.remove();
    if (indicadores.get(botao) === indicador) {
      indicadores.delete(botao);
      botao.removeAttribute('aria-busy');
    }
  };
}
