import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import type { EstadoTour, MarcarTour, Tour } from '../packages/contracts/src/tour.js';
import { definirTourDisponivel, eventoReabrirTour } from './tour-estado.js';
import { tours } from './tour-passos.js';
import { encontrarAlvo, TourPrimeiroAcesso } from './tour-primeiro-acesso.js';

/** J13 (FR-111): liga o tour à sessão. Consulta o servidor uma vez por sessão; só mostra quando
 * o interruptor está ligado e a pessoa ainda não concluiu nem pulou. Falha de rede ou de
 * permissão nunca abre nada: o tour é conforto, não bloqueio. */

export type ServicoTour = {
  consultar(sinal: AbortSignal): Promise<EstadoTour>;
  marcar(acao: MarcarTour['acao'], sinal: AbortSignal): Promise<EstadoTour>;
};

export type DependenciasTour = {
  servico: ServicoTour;
  usuario: string;
  /** Navega para a primeira ação (mesmo caminho dos links da casca). */
  irPara: (hash: string) => void;
};

export type ControleTour = {
  /** Uma consulta por identidade de sessão; chamadas repetidas com a mesma chave não repetem. */
  iniciar(chave: string, dependencias: DependenciasTour): void;
  encerrar(): void;
};

function chaveProgresso(usuario: string, tour: Tour): string {
  return `ffcm.tour.progresso.v1.${usuario}.${tour}`;
}

function lerProgresso(chave: string): string | null {
  try {
    return localStorage.getItem(chave);
  } catch {
    return null;
  }
}

function guardarProgresso(chave: string, passo: string | null): void {
  try {
    if (passo === null) localStorage.removeItem(chave);
    else localStorage.setItem(chave, passo);
  } catch {
    // Armazenamento pode estar desabilitado; o tour funciona na página atual.
  }
}

export function criarControleTour(destino: HTMLElement): ControleTour {
  let raiz: Root | null = null;
  let chaveAtual: string | null = null;
  let geracao = 0;
  let controlador: AbortController | null = null;
  let estado: EstadoTour | null = null;
  let dependencias: DependenciasTour | null = null;
  let espera: MutationObserver | null = null;
  let aberto = false;

  const cancelarEspera = () => {
    espera?.disconnect();
    espera = null;
  };

  const fechar = () => {
    cancelarEspera();
    aberto = false;
    if (raiz) flushSync(() => raiz?.render(null));
  };

  const abrir = (revisao: boolean) => {
    if (!estado || !dependencias || aberto) return;
    const { tour } = estado;
    const deps = dependencias;
    const minha = geracao;
    const definicao = tours[tour];
    const chave = chaveProgresso(deps.usuario, tour);
    const tentar = () => {
      if (minha !== geracao || aberto) return;
      if (encontrarAlvo('dialog[open], [role="alertdialog"], [role="dialog"]')) return;
      if (
        window.location.hash === '#regras' ||
        document.documentElement.hasAttribute('data-entrada-familiar-pendente') ||
        !encontrarAlvo(definicao.pronto)
      )
        return;
      const passos = definicao.passos.filter(({ alvo }) => encontrarAlvo(alvo));
      if (passos.length === 0) return;
      const anterior = estado?.estado === null ? lerProgresso(chave) : null;
      const ordem = definicao.passos.findIndex(({ id }) => id === anterior);
      const seguinte = definicao.passos
        .slice(Math.max(0, ordem))
        .find((passo) => passos.includes(passo));
      const inicial = seguinte ? passos.indexOf(seguinte) : 0;
      cancelarEspera();
      aberto = true;
      const gravarProgresso = estado?.estado === null;
      raiz ??= createRoot(destino);
      raiz.render(
        createElement(TourPrimeiroAcesso, {
          definicao,
          passos,
          inicial,
          revisao,
          aoMudarPasso: (id) => {
            if (gravarProgresso) guardarProgresso(chave, id);
          },
          aoEncerrar: (como, hash) => {
            if (minha !== geracao || !aberto) return;
            fechar();
            if (hash) deps.irPara(hash);
            // Rever não sobrescreve a primeira marca da J13.
            if (revisao) return;
            guardarProgresso(chave, null);
            if (!controlador) return;
            void deps.servico
              .marcar(como, controlador.signal)
              .then((novo) => {
                if (minha === geracao) estado = novo;
              })
              .catch(() => undefined);
          },
        }),
      );
    };
    cancelarEspera();
    espera = new MutationObserver(tentar);
    espera.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: [
        'hidden',
        'open',
        'role',
        'data-state',
        'aria-hidden',
        'data-entrada-familiar-pendente',
        'data-tone',
      ],
    });
    if (revisao && window.location.hash === '#regras') deps.irPara(definicao.entrada);
    tentar();
  };

  const aoReabrir = () => abrir(true);
  window.addEventListener(eventoReabrirTour, aoReabrir);

  return {
    iniciar(chave, novas) {
      dependencias = novas;
      if (chave === chaveAtual) return;
      chaveAtual = chave;
      geracao++;
      const minha = geracao;
      controlador?.abort();
      controlador = new AbortController();
      estado = null;
      definirTourDisponivel(null);
      fechar();
      novas.servico
        .consultar(controlador.signal)
        .then((lido) => {
          if (minha !== geracao || !lido.ativo) return;
          estado = lido;
          definirTourDisponivel(lido.tour);
          if (lido.estado === null) abrir(false);
        })
        // Tour é conforto: qualquer falha (rede, permissão, sessão) deixa a tela como está. A
        // perda de sessão é tratada pelas leituras da própria tela.
        .catch(() => undefined);
    },
    encerrar() {
      geracao++;
      chaveAtual = null;
      controlador?.abort();
      controlador = null;
      estado = null;
      dependencias = null;
      definirTourDisponivel(null);
      fechar();
    },
  };
}

export function criarControleTourNoCorpo(): ControleTour {
  const destino = document.createElement('div');
  destino.id = 'tour-raiz';
  document.body.append(destino);
  return criarControleTour(destino);
}
