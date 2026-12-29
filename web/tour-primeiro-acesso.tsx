import * as Radix from '@radix-ui/react-dialog';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Botao } from './componentes/ui/botao.js';
import { useTravaRolagem } from './componentes/ui/trava-rolagem.js';
import type { DefinicaoTour, PassoTour } from './tour-passos.js';
import './estilos/tour.css';

export function encontrarAlvo(seletor: string): HTMLElement | undefined {
  return [...document.querySelectorAll<HTMLElement>(seletor)].find(
    (alvo) =>
      alvo.checkVisibility?.({ visibilityProperty: true }) ??
      (alvo.getClientRects().length > 0 && getComputedStyle(alvo).visibility === 'visible'),
  );
}

export type PropsTour = {
  definicao: DefinicaoTour;
  inicial: string | undefined;
  aoMudarPasso: (id: string) => void;
  aoEncerrar: (como: 'concluir' | 'pular', hash?: string) => void;
  revisao: boolean;
};

function passosVisiveis(definicao: DefinicaoTour): PassoTour[] {
  return definicao.passos.filter(({ alvo }) => encontrarAlvo(alvo));
}

const margem = 12;
const separacao = 16;
const folgaAlvo = 4;

function limitar(valor: number, minimo: number, maximo: number) {
  return Math.max(minimo, Math.min(valor, maximo));
}

function posicionar(
  alvo: HTMLElement,
  recorte: HTMLElement,
  balao: HTMLElement,
  seta: HTMLElement,
) {
  const largura = document.documentElement.clientWidth;
  const altura = window.innerHeight;
  const larguraBalao = balao.offsetWidth;
  const alturaNatural = balao.scrollHeight + (balao.offsetHeight - balao.clientHeight);
  const movel = window.innerWidth <= 760;
  const barra = document.querySelector('.casca-barra-movel');
  const baseMovel = barra?.getBoundingClientRect().top || altura;
  const alturaBalao = Math.min(alturaNatural, (movel ? baseMovel : altura) * 0.45);
  const ficaNaBarra = movel && barra?.contains(alvo);
  let area = alvo.getBoundingClientRect();
  const espacoDireita = largura - area.right - folgaAlvo;
  const espacoEsquerda = area.left - folgaAlvo;
  const direita = espacoDireita >= larguraBalao + separacao + margem;
  const esquerda = espacoEsquerda >= larguraBalao + separacao + margem;
  const cabecalho = movel ? document.querySelector('.casca-topbar') : null;
  const topoFixo =
    cabecalho && !cabecalho.contains(alvo)
      ? Math.max(0, cabecalho.getBoundingClientRect().bottom)
      : 0;
  const topoUtil = limitar(topoFixo, 0, altura) + margem;
  const ancorado =
    movel || (!direita && !esquerda && area.height + alturaBalao + 2 * separacao > altura);
  let lado: 'acima' | 'abaixo' | 'direita' | 'esquerda';
  let x: number;
  let y: number;

  if (ancorado) {
    y = (movel ? baseMovel : altura) - alturaBalao - margem;
    if (
      !ficaNaBarra &&
      !cabecalho?.contains(alvo) &&
      (area.bottom > y - separacao || area.top < topoUtil)
    ) {
      const limite = y - separacao - folgaAlvo;
      const topo = Math.max(topoUtil, limite - area.height);
      const deslocamento = area.top - topo;
      if (Math.abs(deslocamento) > 1) {
        window.scrollBy({ top: deslocamento, behavior: 'instant' });
        area = alvo.getBoundingClientRect();
      }
    }
    x = movel ? margem : limitar(area.left, margem, largura - larguraBalao - margem);
    lado = ficaNaBarra ? 'acima' : 'abaixo';
  } else if (direita || esquerda) {
    x = direita
      ? area.right + folgaAlvo + separacao
      : area.left - folgaAlvo - separacao - larguraBalao;
    y = limitar(area.top, margem, altura - alturaBalao - margem);
    lado = direita ? 'direita' : 'esquerda';
  } else {
    x = limitar(area.left, margem, largura - larguraBalao - margem);
    const abaixo = area.bottom + folgaAlvo + separacao;
    const acima = area.top - folgaAlvo - separacao - alturaBalao;
    lado = abaixo + alturaBalao <= altura - margem || acima < margem ? 'abaixo' : 'acima';
    if (lado === 'abaixo' && abaixo + alturaBalao > altura - margem) {
      window.scrollBy({ top: abaixo + alturaBalao - altura + margem, behavior: 'instant' });
      area = alvo.getBoundingClientRect();
    }
    y = lado === 'abaixo' ? area.bottom + folgaAlvo + separacao : acima;
  }

  const topo = Math.max(ancorado && !ficaNaBarra ? topoFixo : 0, area.top - folgaAlvo);
  // Um bloco mais alto que a área útil continua iluminado até a borda do espaço disponível.
  const base = Math.min(ancorado && !ficaNaBarra ? y - separacao : altura, area.bottom + folgaAlvo);
  const inicio = Math.max(0, area.left - folgaAlvo);
  const fim = Math.min(largura, area.right + folgaAlvo);
  Object.assign(recorte.style, {
    left: `${inicio}px`,
    top: `${topo}px`,
    width: `${Math.max(0, fim - inicio)}px`,
    height: `${Math.max(0, base - topo)}px`,
  });
  Object.assign(balao.style, {
    left: `${x}px`,
    top: `${y}px`,
    maxHeight: `${alturaBalao}px`,
  });

  const lateral = lado === 'direita' || lado === 'esquerda';
  const centroX = limitar((inicio + fim) / 2, x + 20, x + larguraBalao - 20);
  const centroY = limitar((topo + base) / 2, y + 20, y + alturaBalao - 20);
  seta.dataset.lado = lado;
  Object.assign(seta.style, {
    left: `${lateral ? (lado === 'direita' ? x : x + larguraBalao) : centroX}px`,
    top: `${lateral ? centroY : lado === 'abaixo' ? y : y + balao.offsetHeight}px`,
  });
}

export function TourPrimeiroAcesso({
  definicao,
  inicial,
  aoMudarPasso,
  aoEncerrar,
  revisao,
}: PropsTour) {
  const [id, definirId] = useState(inicial);
  const [passos, definirPassos] = useState(() => passosVisiveis(definicao));
  const recorte = useRef<HTMLDivElement>(null);
  const seta = useRef<HTMLDivElement>(null);
  const [balao, definirBalao] = useState<HTMLDivElement | null>(null);
  const principal = useRef<HTMLButtonElement>(null);
  const voltar = useRef<HTMLButtonElement>(null);
  const origem = useRef(document.activeElement);
  const posicaoInicial = useRef({ left: window.scrollX, top: window.scrollY, url: location.href });
  function pular() {
    // O destaque do tour rola até a carteira. Voltar à posição anterior mantém a
    // primeira tarefa à vista, sem interferir na navegação de quem concluiu o tour.
    const { left, top, url } = posicaoInicial.current;
    if (location.href === url && (window.scrollX !== left || window.scrollY !== top))
      window.scrollTo({ left, top, behavior: 'instant' });
    aoEncerrar('pular');
  }
  const descricao = useId();
  const ordem = definicao.passos.findIndex((item) => item.id === id);
  const passo =
    definicao.passos.slice(Math.max(0, ordem)).find((item) => passos.includes(item)) ??
    passos.at(-1);
  const posicao = passo ? passos.indexOf(passo) : -1;
  const ultimo = posicao === passos.length - 1;

  useTravaRolagem(Boolean(passo));

  useLayoutEffect(() => {
    if (passo) aoMudarPasso(passo.id);
  }, [passo, aoMudarPasso]);

  useLayoutEffect(() => {
    const atualizar = () => {
      const atuais = passosVisiveis(definicao);
      definirPassos((anteriores) =>
        anteriores.length === atuais.length && anteriores.every((item, i) => item === atuais[i])
          ? anteriores
          : atuais,
      );
    };
    const mudancas = new MutationObserver(atualizar);
    mudancas.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['hidden', 'class'],
    });
    atualizar();
    window.addEventListener('resize', atualizar);
    return () => {
      mudancas.disconnect();
      window.removeEventListener('resize', atualizar);
    };
  }, [definicao]);

  useLayoutEffect(() => {
    const moldura = recorte.current;
    const painel = balao;
    const ponteiro = seta.current;
    if (!moldura || !painel || !ponteiro || !passo) return;
    let alvo = encontrarAlvo(passo.alvo);
    alvo?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    let quadro = 0;
    const atualizar = () => {
      const visivel = encontrarAlvo(passo.alvo);
      if (visivel && visivel !== alvo) {
        alvo = visivel;
        alvo.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      }
      if (visivel) posicionar(visivel, moldura, painel, ponteiro);
    };
    const agendar = () => {
      cancelAnimationFrame(quadro);
      quadro = requestAnimationFrame(atualizar);
    };
    atualizar();
    const redimensionar = new ResizeObserver(agendar);
    if (alvo) redimensionar.observe(alvo);
    redimensionar.observe(document.body);
    redimensionar.observe(painel);
    window.addEventListener('resize', agendar);
    window.addEventListener('scroll', agendar, { capture: true, passive: true });
    return () => {
      cancelAnimationFrame(quadro);
      redimensionar.disconnect();
      window.removeEventListener('resize', agendar);
      window.removeEventListener('scroll', agendar, true);
    };
  }, [balao, passo]);

  if (!passo) return null;

  const mover = (deslocamento: number) => {
    const proximo = posicao + deslocamento;
    const destino = passos[proximo];
    if (!destino) return;
    // Na primeira etapa, Voltar fica desabilitado. Mantém o foco em uma ação disponível.
    if (proximo === 0 && document.activeElement === voltar.current) principal.current?.focus();
    definirId(destino.id);
  };

  return (
    <Radix.Root open>
      <Radix.Portal>
        <div className="tour-fundo" aria-hidden="true">
          <div className="tour-recorte" ref={recorte} data-alvo={passo.alvo} />
        </div>
        <div className="tour-seta" ref={seta} aria-hidden="true" />
        <Radix.Content
          ref={definirBalao}
          className="tour-balao"
          aria-modal="true"
          aria-describedby={descricao}
          aria-keyshortcuts="ArrowLeft ArrowRight Escape"
          onInteractOutside={(evento) => evento.preventDefault()}
          onEscapeKeyDown={(evento) => {
            evento.preventDefault();
            pular();
          }}
          onOpenAutoFocus={(evento) => {
            evento.preventDefault();
            principal.current?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={(evento) => {
            evento.preventDefault();
            if (document.activeElement === document.body && origem.current instanceof HTMLElement)
              origem.current.focus({ preventScroll: true });
          }}
          onKeyDown={(evento) => {
            if (evento.key !== 'ArrowLeft' && evento.key !== 'ArrowRight') return;
            evento.preventDefault();
            mover(evento.key === 'ArrowRight' ? 1 : -1);
          }}
        >
          <Radix.Title className="sr-only">{definicao.titulo}</Radix.Title>
          <div id={descricao} aria-live="polite" aria-atomic="true" className="tour-passo">
            <p className="tour-contagem">
              Passo {posicao + 1} de {passos.length}
            </p>
            <h2 className="tour-titulo">{passo.titulo}</h2>
            <p className="tour-texto">{passo.texto}</p>
          </div>
          <div className="tour-acoes">
            <Botao peso="discreto" marca="tour-pular" aoAtivar={pular}>
              {revisao ? 'Fechar' : 'Pular o tour'}
            </Botao>
            <Botao
              ref={voltar}
              marca="tour-voltar"
              disabled={posicao === 0}
              aoAtivar={() => mover(-1)}
            >
              Voltar
            </Botao>
            <Botao
              ref={principal}
              peso="principal"
              marca={ultimo ? 'tour-concluir' : 'tour-proximo'}
              aoAtivar={() =>
                ultimo ? aoEncerrar('concluir', definicao.primeiraAcao.hash) : mover(1)
              }
            >
              {ultimo ? definicao.primeiraAcao.rotulo : 'Próximo'}
            </Botao>
          </div>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
