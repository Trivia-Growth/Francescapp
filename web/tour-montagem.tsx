import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import type { EstadoTour, MarcarTour } from '../packages/contracts/src/tour.js';
import { definirTourDisponivel, eventoReabrirTour } from './tour-estado.js';
import { tours } from './tour-passos.js';
import { TourPrimeiroAcesso } from './tour-primeiro-acesso.js';

/** J13 (FR-111): liga o tour à sessão. Consulta o servidor uma vez por sessão; só mostra quando
 * o interruptor está ligado e a pessoa ainda não concluiu nem pulou. Falha de rede ou de
 * permissão nunca abre nada: o tour é conforto, não bloqueio. */

export type ServicoTour = {
  consultar(sinal: AbortSignal): Promise<EstadoTour>;
  marcar(acao: MarcarTour['acao'], sinal: AbortSignal): Promise<EstadoTour>;
};

export type DependenciasTour = {
  servico: ServicoTour;
  /** Navega para a primeira ação (mesmo caminho dos links da casca). */
  irPara: (hash: string) => void;
};

export type ControleTour = {
  /** Uma consulta por identidade de sessão; chamadas repetidas com a mesma chave não repetem. */
  iniciar(chave: string, dependencias: DependenciasTour): void;
  encerrar(): void;
};

export function criarControleTour(destino: HTMLElement): ControleTour {
  let raiz: Root | null = null;
  let chaveAtual: string | null = null;
  let geracao = 0;
  let controlador: AbortController | null = null;
  let estado: EstadoTour | null = null;
  let dependencias: DependenciasTour | null = null;

  const fechar = () => {
    if (raiz) flushSync(() => raiz?.render(null));
  };

  const abrir = (revisao: boolean) => {
    if (!estado || !dependencias) return;
    const { tour } = estado;
    const deps = dependencias;
    const minha = geracao;
    raiz ??= createRoot(destino);
    flushSync(() =>
      raiz?.render(
        createElement(TourPrimeiroAcesso, {
          definicao: tours[tour],
          revisao,
          aoEncerrar: (como, hash) => {
            if (minha !== geracao) return;
            fechar();
            if (hash) deps.irPara(hash);
            // Rever não grava: a primeira marca vale.
            if (revisao) return;
            void deps.servico
              .marcar(como === 'concluir' ? 'concluir' : 'pular', new AbortController().signal)
              .then((novo) => {
                if (minha === geracao) estado = novo;
              })
              // Sem marca gravada o tour volta no próximo acesso; nada a avisar agora.
              .catch(() => undefined);
          },
        }),
      ),
    );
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
