(() => {
  const busca = document.getElementById('busca');
  const buscaVazia = document.getElementById('busca-vazia');
  const linhas = document.querySelectorAll('#casos tbody tr[data-person]');
  const menu = document.getElementById('menu');
  const lateral = document.getElementById('lateral');
  const mobile = window.matchMedia('(max-width: 800px)');
  const detalhe = document.getElementById('detalhe');
  const tituloDetalhe = document.getElementById('titulo-detalhe');
  const textoDetalhe = document.getElementById('texto-detalhe');

  function normalizar(texto) {
    return texto.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
  }

  function filtrarCasos() {
    const termo = normalizar(busca.value.trim());
    let encontrou = false;

    for (const linha of linhas) {
      const corresponde = normalizar(linha.dataset.person).includes(termo);
      linha.hidden = !corresponde;
      encontrou ||= corresponde;
    }

    if (buscaVazia) buscaVazia.hidden = encontrou || !termo;
  }

  function abrirMenu(aberto) {
    if (!menu || !lateral) return;

    lateral.dataset.open = String(aberto);
    menu.setAttribute('aria-expanded', String(aberto));
  }

  busca?.addEventListener('input', filtrarCasos);

  abrirMenu(false);
  menu?.addEventListener('click', () => {
    if (mobile.matches) abrirMenu(lateral?.dataset.open !== 'true');
  });
  mobile.addEventListener('change', ({ matches }) => {
    if (!matches) abrirMenu(false);
  });

  document.addEventListener('keydown', (event) => {
    if (
      (event.ctrlKey || event.metaKey) &&
      event.key.toLowerCase() === 'k' &&
      busca &&
      !detalhe?.open
    ) {
      event.preventDefault();
      abrirMenu(false);
      busca.focus();
    }

    if (event.key === 'Escape' && lateral?.dataset.open === 'true' && !detalhe?.open) {
      abrirMenu(false);
      menu?.focus();
    }
  });

  for (const controle of document.querySelectorAll('[data-target]')) {
    controle.addEventListener('click', (event) => {
      const destino = document.getElementById(controle.dataset.target);
      if (!destino) return;

      event.preventDefault();
      abrirMenu(false);

      if (destino.id === 'casos' && busca) {
        busca.value = '';
        filtrarCasos();
      }

      if (!destino.hasAttribute('tabindex')) destino.tabIndex = -1;
      destino.focus({ preventScroll: true });
      destino.scrollIntoView();
    });
  }

  if (detalhe && tituloDetalhe && textoDetalhe) {
    for (const controle of document.querySelectorAll('[data-detail]')) {
      controle.addEventListener('click', (event) => {
        event.preventDefault();
        if (lateral?.dataset.open === 'true') {
          abrirMenu(false);
          menu?.focus();
        }
        tituloDetalhe.textContent = controle.dataset.detail;
        textoDetalhe.textContent = controle.dataset.description ?? '';
        textoDetalhe.hidden = !textoDetalhe.textContent;
        if (!detalhe.open) detalhe.showModal();
      });
    }

    document.getElementById('fechar-detalhe')?.addEventListener('click', () => detalhe.close());
  }
})();
