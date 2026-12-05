import { useEffect, useRef, useState } from 'react';
import { Dialogo } from './componentes/ui/dialogo.js';
import type { DefinicaoTour } from './tour-passos.js';
import './estilos/tour.css';

/** J13 (FR-111): tour de primeiro acesso em diálogo. Reaproveita `Dialogo` (Radix): foco preso,
 * `aria-modal`, Esc e devolução de foco já resolvidos. Aqui entram só os passos: um título por
 * passo numa região `aria-live="polite"`, indicador "Passo N de M" lido por texto, Voltar e
 * Próximo por teclado, "Pular o tour" sempre à mão e o último passo levando à primeira ação.
 * Esc pula (a pessoa pediu para sair; não reaparece). Sem biblioteca de tour. */

export type PropsTour = {
  definicao: DefinicaoTour;
  /** Ao concluir (último passo) ou pular (Esc, botão). `hash` só quando a primeira ação navega. */
  aoEncerrar: (como: 'concluir' | 'pular', hash?: string) => void;
  /** Revisão pelo "Como funciona": nada é gravado ao fechar. */
  revisao?: boolean;
};

export function TourPrimeiroAcesso({ definicao, aoEncerrar, revisao = false }: PropsTour) {
  const [posicao, definirPosicao] = useState(0);
  const total = definicao.passos.length;
  const passo = definicao.passos[posicao];
  const ultimo = posicao === total - 1;
  const encerrado = useRef(false);
  const titulo = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    // Em cada passo o foco volta ao título do passo: o leitor de tela lê o conteúdo novo e a
    // pessoa de teclado continua no diálogo, sem perder o lugar.
    if (posicao > 0) titulo.current?.focus();
  }, [posicao]);

  if (!passo) return null;

  const encerrar = (como: 'concluir' | 'pular', hash?: string) => {
    if (encerrado.current) return;
    encerrado.current = true;
    if (hash) aoEncerrar(como, hash);
    else aoEncerrar(como);
  };
  const { primeiraAcao } = definicao;

  const acoes = [
    {
      rotulo: revisao ? 'Fechar' : 'Pular o tour',
      peso: 'discreto' as const,
      marca: 'tour-pular',
      fecha: false,
      aoAtivar: () => {
        encerrar('pular');
        return false;
      },
    },
    ...(posicao > 0
      ? [
          {
            rotulo: 'Voltar',
            marca: 'tour-voltar',
            fecha: false,
            aoAtivar: () => {
              definirPosicao((atual) => Math.max(0, atual - 1));
              return false;
            },
          },
        ]
      : []),
    ultimo
      ? {
          rotulo: primeiraAcao.rotulo,
          peso: 'principal' as const,
          marca: 'tour-concluir',
          fecha: false,
          aoAtivar: () => {
            encerrar('concluir', primeiraAcao.hash);
            return false;
          },
        }
      : {
          rotulo: 'Próximo',
          peso: 'principal' as const,
          marca: 'tour-proximo',
          fecha: false,
          focoInicial: true,
          aoAtivar: () => {
            definirPosicao((atual) => Math.min(total - 1, atual + 1));
            return false;
          },
        },
  ];

  return (
    <Dialogo
      aberto
      aoFechar={() => encerrar('pular')}
      titulo={definicao.titulo}
      medida="decisao"
      acoes={acoes}
      classe="tour"
    >
      <div className="tour-corpo" data-passo={posicao}>
        <p className="tour-contagem">
          Passo {posicao + 1} de {total}
        </p>
        <ol className="tour-pontos" aria-hidden="true">
          {definicao.passos.map((item, indice) => (
            <li
              key={item.titulo}
              data-estado={indice === posicao ? 'atual' : indice < posicao ? 'feito' : 'proximo'}
            />
          ))}
        </ol>
        {/* A chave refaz o elemento a cada passo, e é isso que dispara a transição de entrada. */}
        <div key={posicao} className="tour-passo" aria-live="polite">
          <h3 ref={titulo} tabIndex={-1} className="tour-titulo">
            {passo.titulo}
          </h3>
          <p className="tour-texto">{passo.texto}</p>
        </div>
      </div>
    </Dialogo>
  );
}
