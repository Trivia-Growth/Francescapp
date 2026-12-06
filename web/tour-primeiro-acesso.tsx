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
const folgaAlvo = 4;

function posicionar(alvo: HTMLElement, recorte: HTMLElement, balao: HTMLElement) {
  const retangulo = alvo.getBoundingClientRect();
  const largura = document.documentElement.clientWidth;
  const altura = window.innerHeight;
  const esquerda = Math.max(0, retangulo.left - folgaAlvo);
  const direita = Math.min(largura, retangulo.right + folgaAlvo);
  const topo = Math.max(0, retangulo.top - folgaAlvo);
  const base = Math.min(altura, retangulo.bottom + folgaAlvo);

  Object.assign(recorte.style, {
    left: `${esquerda}px`,
    top: `${topo}px`,
    width: `${Math.max(0, direita - esquerda)}px`,
    height: `${Math.max(0, base - topo)}px`,
  });

  const larguraBalao = balao.offsetWidth;
  const alturaBalao = balao.scrollHeight;
  const cabeADireita = largura - direita >= larguraBalao + margem * 2;
  const cabeAEsquerda = esquerda >= larguraBalao + margem * 2;
  const acima = topo - margem * 2;
  const abaixo = altura - base - margem * 2;
  const lado = cabeADireita || cabeAEsquerda;
  const mostrarAbaixo = abaixo >= alturaBalao || abaixo >= acima;
  const x = lado
    ? cabeADireita
      ? direita + margem
      : esquerda - larguraBalao - margem
    : Math.max(margem, Math.min(esquerda, largura - larguraBalao - margem));
  const limite = lado ? altura - margem * 2 : Math.max(0, mostrarAbaixo ? abaixo : acima);
  const y = lado
    ? Math.max(margem, Math.min(topo, altura - Math.min(alturaBalao, limite) - margem))
    : mostrarAbaixo
      ? base + margem
      : topo - margem - Math.min(alturaBalao, limite);

  Object.assign(balao.style, {
    left: `${x}px`,
    top: `${y}px`,
    maxHeight: `${limite}px`,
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
  const [balao, definirBalao] = useState<HTMLDivElement | null>(null);
  const principal = useRef<HTMLButtonElement>(null);
  const voltar = useRef<HTMLButtonElement>(null);
  const origem = useRef(document.activeElement);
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
    if (!moldura || !painel || !passo) return;
    let alvo = encontrarAlvo(passo.alvo);
    alvo?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    let quadro = 0;
    const atualizar = () => {
      const visivel = encontrarAlvo(passo.alvo);
      if (visivel && visivel !== alvo) {
        alvo = visivel;
        alvo.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      }
      if (visivel) posicionar(visivel, moldura, painel);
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
        <Radix.Content
          ref={definirBalao}
          className="tour-balao"
          aria-modal="true"
          aria-describedby={descricao}
          aria-keyshortcuts="ArrowLeft ArrowRight Escape"
          onInteractOutside={(evento) => evento.preventDefault()}
          onEscapeKeyDown={(evento) => {
            evento.preventDefault();
            aoEncerrar('pular');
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
            <Botao peso="discreto" marca="tour-pular" aoAtivar={() => aoEncerrar('pular')}>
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
