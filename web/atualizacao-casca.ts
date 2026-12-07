import { pedirRecargaPorIncompatibilidade, pedirRecargaPorPreload } from './versao-front.js';

const INTERVALO = 15 * 60_000;
const CAMPOS_EDITAVEIS = 'input:not([type=search]), select, textarea, [contenteditable=true]';

export type EstadoAtualizacao =
  | 'oculto'
  | 'disponivel'
  | 'aguardar'
  | 'ativando'
  | 'falhou'
  | 'preload';

/** O controle só guarda referências a campos editados. Valores permanecem nos formulários. */
export function iniciarAtualizacaoCasca({
  operacaoPendente,
  confirmarDescarte,
  exibir,
}: {
  operacaoPendente: () => boolean;
  confirmarDescarte: () => Promise<boolean>;
  exibir: (estado: EstadoAtualizacao) => void;
}) {
  const editados = new WeakSet<Element>();
  let edicao = 0;
  let autorizacao: number | null = null;
  let registro: ServiceWorkerRegistration | null = null;
  let controlador: ServiceWorker | null = null;
  let mudouControlador = false;
  let verificando = false;
  let recargaPedida = false;
  let estado: EstadoAtualizacao = 'oculto';
  let espera: ReturnType<typeof setTimeout> | undefined;

  function mostrar(proximo: EstadoAtualizacao) {
    if (estado === proximo) return;
    estado = proximo;
    exibir(proximo);
  }

  function registrarEdicao(evento: Event) {
    const campo = evento.target;
    if (
      campo instanceof HTMLElement &&
      campo.matches(CAMPOS_EDITAVEIS) &&
      (campo.closest('form, dialog, [role="dialog"]') ||
        campo instanceof HTMLTextAreaElement ||
        campo.isContentEditable)
    ) {
      editados.add(campo);
      edicao++;
    }
  }

  document.addEventListener('input', registrarEdicao, true);
  document.addEventListener('change', registrarEdicao, true);
  document.addEventListener('compositionstart', registrarEdicao, true);
  document.addEventListener('reset', (evento) => {
    if (evento.target instanceof HTMLFormElement) {
      for (const campo of evento.target.querySelectorAll(CAMPOS_EDITAVEIS)) editados.delete(campo);
    }
  });

  function temEdicao() {
    for (const campo of document.querySelectorAll(CAMPOS_EDITAVEIS)) {
      if (!editados.has(campo)) continue;
      const dialogo = campo.closest('dialog');
      if (!campo.closest('[hidden]') && (!dialogo || dialogo.open)) return true;
    }
    return false;
  }

  function recarregarSeSeguro() {
    const descarteAutorizado = autorizacao === edicao;
    autorizacao = null;
    if (operacaoPendente() || (!descarteAutorizado && temEdicao())) {
      mostrar('aguardar');
      return;
    }
    window.location.reload();
  }

  function verificar() {
    if (!registro || document.hidden || !navigator.onLine || verificando) return;
    verificando = true;
    void registro
      .update()
      .catch(() => undefined)
      .finally(() => {
        verificando = false;
        mostrarSeDisponivel();
      });
  }

  function mostrarSeDisponivel() {
    if (registro?.active && registro.waiting && estado === 'oculto') mostrar('disponivel');
  }

  function observar(novoRegistro: ServiceWorkerRegistration) {
    registro = novoRegistro;
    const workers = navigator.serviceWorker;
    controlador = workers.controller;
    const observarInstalacao = () => {
      const instalando = novoRegistro.installing;
      instalando?.addEventListener('statechange', mostrarSeDisponivel);
    };
    novoRegistro.addEventListener('updatefound', observarInstalacao);
    observarInstalacao();
    mostrarSeDisponivel();
    workers.addEventListener('controllerchange', () => {
      const anterior = controlador;
      controlador = workers.controller;
      if (!controlador || anterior === controlador || (!anterior && autorizacao === null)) return;
      mudouControlador = true;
      clearTimeout(espera);
      if (autorizacao !== null) recarregarSeSeguro();
      else mostrar('disponivel');
    });
    window.addEventListener('pageshow', verificar);
    window.addEventListener('focus', verificar);
    window.addEventListener('online', verificar);
    document.addEventListener('visibilitychange', verificar);
    window.setInterval(verificar, INTERVALO);
  }

  async function atualizar() {
    if (estado === 'ativando') return;
    if (operacaoPendente()) {
      mostrar('aguardar');
      return;
    }
    if (temEdicao() && !(await confirmarDescarte())) return;
    if (operacaoPendente()) {
      mostrar('aguardar');
      return;
    }
    autorizacao = edicao;
    if (mudouControlador || !registro?.waiting) {
      recarregarSeSeguro();
      return;
    }
    mostrar('ativando');
    registro.waiting.postMessage('ATIVAR_NOVA_CASCA');
    espera = setTimeout(() => {
      autorizacao = null;
      mostrar('falhou');
    }, 10_000);
  }

  function tentarRecarga(marcarTentativa: () => boolean) {
    if (recargaPedida) return true;
    if (
      document.hidden ||
      !navigator.onLine ||
      operacaoPendente() ||
      temEdicao() ||
      !marcarTentativa()
    )
      return false;
    recargaPedida = true;
    window.location.reload();
    return true;
  }

  window.addEventListener('vite:preloadError', () => {
    if (estado !== 'ativando' && !tentarRecarga(pedirRecargaPorPreload)) mostrar('preload');
  });

  return { observar, atualizar, aoNavegar: () => tentarRecarga(pedirRecargaPorIncompatibilidade) };
}
