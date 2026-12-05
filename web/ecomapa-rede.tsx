/* Ecomapa da rede de cuidado (item 27, pedido do dono em 05/12/2026).
 *
 * A pessoa acompanhada fica no centro; família, profissionais e serviços em volta, em
 * setores por grupo. O traço mostra a natureza do vínculo (forte, fraco, tensão) só quando
 * `mostrarNatureza` é verdadeiro: a família nunca recebe esse dado (decisão de 05/12) e o
 * registro antigo sem o campo aparece com o traço neutro "vínculo não informado".
 *
 * Acessibilidade: o SVG é uma imagem com resumo (`role="img"`) e não entra na ordem de
 * tabulação. A lista agrupada logo abaixo é a alternativa para teclado e leitor de tela, e
 * é ela quem abre o detalhe; o foco num item destaca a pessoa no desenho. Clicar na pessoa
 * no desenho também abre o detalhe. No celular os nomes saem do desenho (só iniciais) e a
 * lista vira a leitura principal; o grupo fica na cor do nó e nos títulos da lista. */
import { X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  GRUPOS_REDE,
  ROTULOS_GRUPO,
  ROTULOS_NATUREZA,
  type GrupoRede,
  type NaturezaVinculo,
} from '../packages/contracts/src/rede-cuidado.js';
import { Botao } from './componentes/ui/botao.js';
import { iniciais as iniciaisNome } from './ficha-paciente.js';
import './estilos/ecomapa-rede.css';

export type PessoaEcomapa = {
  id: string;
  nome: string;
  grupo: GrupoRede;
  /** Rótulo do tipo: vínculos ou tipo de serviço. */
  tipo: string;
  natureza?: NaturezaVinculo | null;
  /** Linhas extras do detalhe (contato, observação…), só para quem pode ver. */
  detalhes?: readonly { rotulo: string; valor: string }[];
};

type Props = {
  centro: string;
  pessoas: readonly PessoaEcomapa[];
  mostrarNatureza: boolean;
};

const LARGURA = 760;
const ALTURA = 620;
const CX = LARGURA / 2;
const CY = ALTURA / 2;
const RAIO_CENTRO = 54;
const RAIO_NO = 26;
const ANEL = [178, 240] as const;
const FOLGA_GRUPO = 18;

type No = PessoaEcomapa & { x: number; y: number; ordem: number };
type Setor = { grupo: GrupoRede; meio: number };

const rad = (graus: number) => (graus * Math.PI) / 180;
const arred = (valor: number) => Math.round(valor * 10) / 10;

/** Setores proporcionais ao tamanho de cada grupo, com a família centrada no topo. */
export function posicionar(pessoas: readonly PessoaEcomapa[]): { nos: No[]; setores: Setor[] } {
  const grupos = GRUPOS_REDE.map((grupo) => ({
    grupo,
    itens: pessoas.filter((pessoa) => pessoa.grupo === grupo),
  })).filter(({ itens }) => itens.length);
  if (!grupos.length) return { nos: [], setores: [] };
  const peso = grupos.map(({ itens }) => Math.max(itens.length, 1.5));
  const total = peso.reduce((soma, valor) => soma + valor, 0);
  const util = 360 - FOLGA_GRUPO * grupos.length;
  const larguras = peso.map((valor) => (valor / total) * util);
  let inicio = -90 - (larguras[0] ?? 0) / 2;
  const nos: No[] = [];
  const setores: Setor[] = [];
  let ordem = 0;
  grupos.forEach(({ grupo, itens }, indice) => {
    const largura = larguras[indice] ?? 0;
    setores.push({ grupo, meio: inicio + largura / 2 });
    // Cabem ~1 nó a cada 84 unidades de arco (folga para o nó maior do celular) no anel interno; acima disso alterna os anéis.
    const cabem = Math.max(1, Math.floor((rad(largura) * ANEL[0]) / 84));
    const doisAneis = itens.length > cabem;
    itens.forEach((pessoa, posicao) => {
      const angulo = inicio + (largura * (posicao + 0.5)) / itens.length;
      const raio = doisAneis ? (posicao % 2 ? ANEL[1] : ANEL[0]) : (ANEL[0] + ANEL[1]) / 2 - 12;
      nos.push({
        ...pessoa,
        x: arred(CX + raio * Math.cos(rad(angulo))),
        y: arred(CY + raio * Math.sin(rad(angulo))),
        ordem: ordem++,
      });
    });
    inicio += largura + FOLGA_GRUPO;
  });
  return { nos, setores };
}

/** Traço do centro ao nó; tensão vira um zigue-zague, como no ecomapa clássico. */
function tracado(no: No): string {
  const dx = no.x - CX;
  const dy = no.y - CY;
  const distancia = Math.hypot(dx, dy);
  const ux = dx / distancia;
  const uy = dy / distancia;
  const x1 = CX + ux * (RAIO_CENTRO + 4);
  const y1 = CY + uy * (RAIO_CENTRO + 4);
  const x2 = no.x - ux * (RAIO_NO + 4);
  const y2 = no.y - uy * (RAIO_NO + 4);
  if (no.natureza !== 'tensao') return `M${arred(x1)} ${arred(y1)}L${arred(x2)} ${arred(y2)}`;
  const comprimento = Math.hypot(x2 - x1, y2 - y1);
  const passos = Math.max(4, Math.round(comprimento / 14));
  const pontos = [`M${arred(x1)} ${arred(y1)}`];
  for (let passo = 1; passo < passos; passo++) {
    const t = passo / passos;
    const lado = passo % 2 ? 6 : -6;
    pontos.push(
      `L${arred(x1 + (x2 - x1) * t - uy * lado)} ${arred(y1 + (y2 - y1) * t + ux * lado)}`,
    );
  }
  pontos.push(`L${arred(x2)} ${arred(y2)}`);
  return pontos.join('');
}

function rotuloCurto(nome: string, limite = 20): string {
  const limpo = nome.trim();
  return limpo.length > limite ? `${limpo.slice(0, limite - 1).trimEnd()}…` : limpo;
}

/** O nome fica do lado de fora do nó, longe do traço que chega do centro. */
function posicaoRotulo(no: No): { x: number; y: number; textAnchor: 'start' | 'middle' | 'end' } {
  const dx = no.x - CX;
  const dy = no.y - CY;
  const distancia = Math.hypot(dx, dy) || 1;
  const uy = dy / distancia;
  if (uy < -0.55) return { x: no.x, y: arred(no.y - RAIO_NO - 9), textAnchor: 'middle' };
  if (uy > 0.55) return { x: no.x, y: arred(no.y + RAIO_NO + 19), textAnchor: 'middle' };
  return dx > 0
    ? { x: arred(no.x + RAIO_NO + 8), y: arred(no.y + 4), textAnchor: 'start' }
    : { x: arred(no.x - RAIO_NO - 8), y: arred(no.y + 4), textAnchor: 'end' };
}

function descricaoNatureza(pessoa: PessoaEcomapa): string {
  return pessoa.natureza ? ROTULOS_NATUREZA[pessoa.natureza] : 'Vínculo não informado';
}

export function EcomapaRede({ centro, pessoas, mostrarNatureza }: Props) {
  const base = useId();
  const { nos, setores } = useMemo(() => posicionar(pessoas), [pessoas]);
  const [destaque, definirDestaque] = useState<string | null>(null);
  const [aberta, definirAberta] = useState<string | null>(null);
  const tituloDetalhe = useRef<HTMLHeadingElement>(null);
  const origemFoco = useRef<HTMLButtonElement | null>(null);
  const raiz = useRef<HTMLDivElement>(null);
  const selecionada = nos.find((no) => no.id === aberta);
  // Pessoa removida depois de salvar: o detalhe fecha em vez de mostrar dado velho.
  useEffect(() => {
    if (aberta && !selecionada) definirAberta(null);
  }, [aberta, selecionada]);

  const abrir = (id: string, origem: HTMLButtonElement | null) => {
    origemFoco.current = origem;
    definirAberta(id);
    requestAnimationFrame(() => tituloDetalhe.current?.focus());
  };
  const fechar = () => {
    definirAberta(null);
    const origem =
      origemFoco.current ??
      raiz.current?.querySelector<HTMLButtonElement>(`[data-ecomapa-item="${aberta}"]`);
    origem?.focus();
  };
  const aoTeclar = (evento: KeyboardEvent) => {
    if (evento.key === 'Escape' && aberta) {
      evento.stopPropagation();
      fechar();
    }
  };

  const contagem = GRUPOS_REDE.map((grupo) => {
    const total = nos.filter((no) => no.grupo === grupo).length;
    return total ? `${ROTULOS_GRUPO[grupo]}: ${total}` : null;
  }).filter(Boolean);
  const resumo = `Mapa da rede de cuidado de ${centro}. ${contagem.join(', ')}. A lista a seguir traz as mesmas pessoas.`;
  const naturezasPresentes = mostrarNatureza
    ? new Set(nos.map((no) => no.natureza ?? null))
    : new Set<NaturezaVinculo | null>();

  return (
    <div ref={raiz} className="ecomapa" onKeyDown={aoTeclar}>
      <figure className="ecomapa-figura">
        <svg
          viewBox={`0 0 ${LARGURA} ${ALTURA}`}
          role="img"
          aria-label={resumo}
          className="ecomapa-svg"
          data-destaque={destaque ?? undefined}
        >
          <circle className="ecomapa-orbita" cx={CX} cy={CY} r={ANEL[0]} />
          <circle className="ecomapa-orbita" cx={CX} cy={CY} r={ANEL[1]} />
          {nos.map((no) => (
            <path
              key={`traco-${no.id}`}
              d={tracado(no)}
              className="ecomapa-traco"
              data-natureza={mostrarNatureza ? (no.natureza ?? 'nao_informado') : 'neutro'}
              data-ativo={destaque === no.id || aberta === no.id || undefined}
              style={{ animationDelay: `${Math.min(no.ordem, 12) * 40}ms` }}
            />
          ))}
          {setores.map(({ grupo, meio }) => (
            <text
              key={grupo}
              className="ecomapa-rotulo-grupo"
              x={arred(CX + 112 * Math.cos(rad(meio)))}
              y={arred(CY + 112 * Math.sin(rad(meio)) + 4)}
              textAnchor="middle"
            >
              {ROTULOS_GRUPO[grupo]}
            </text>
          ))}
          <g className="ecomapa-centro">
            <circle cx={CX} cy={CY} r={RAIO_CENTRO} />
            <text x={CX} y={CY + 2} textAnchor="middle" className="ecomapa-centro-iniciais">
              {iniciaisNome(centro)}
            </text>
            <text x={CX} y={CY + 24} textAnchor="middle" className="ecomapa-centro-nome">
              {rotuloCurto(centro, 13)}
            </text>
          </g>
          {nos.map((no) => (
            // biome-ignore lint/a11y/useKeyWithClickEvents: atalho de ponteiro; teclado e leitor de tela usam a lista agrupada abaixo, com o mesmo comando.
            <g
              key={no.id}
              className="ecomapa-no"
              data-grupo={no.grupo}
              data-ativo={destaque === no.id || aberta === no.id || undefined}
              style={{ animationDelay: `${Math.min(no.ordem, 12) * 40 + 80}ms` }}
              onClick={() => abrir(no.id, null)}
              onPointerEnter={() => definirDestaque(no.id)}
              onPointerLeave={() => definirDestaque(null)}
            >
              <circle cx={no.x} cy={no.y} r={RAIO_NO} />
              <text x={no.x} y={no.y + 5} textAnchor="middle" className="ecomapa-no-iniciais">
                {iniciaisNome(no.nome)}
              </text>
              <text {...posicaoRotulo(no)} className="ecomapa-rotulo">
                {rotuloCurto(no.nome)}
              </text>
            </g>
          ))}
        </svg>
        {mostrarNatureza ? (
          <figcaption className="ecomapa-legenda">
            {(['forte', 'fraco', 'tensao', null] as const)
              .filter((natureza) => naturezasPresentes.has(natureza))
              .map((natureza) => (
                <span key={natureza ?? 'nao'} className="ecomapa-legenda-item">
                  <svg viewBox="0 0 36 12" aria-hidden="true">
                    <path
                      className="ecomapa-traco"
                      data-natureza={natureza ?? 'nao_informado'}
                      d={natureza === 'tensao' ? 'M1 6L7 1L13 11L19 1L25 11L31 1L35 6' : 'M1 6H35'}
                    />
                  </svg>
                  {natureza ? ROTULOS_NATUREZA[natureza] : 'Vínculo não informado'}
                </span>
              ))}
          </figcaption>
        ) : null}
      </figure>

      <div className="ecomapa-lista">
        {GRUPOS_REDE.map((grupo) => {
          const itens = nos.filter((no) => no.grupo === grupo);
          if (!itens.length) return null;
          return (
            <section key={grupo} aria-labelledby={`${base}-${grupo}`}>
              <h3 id={`${base}-${grupo}`} className="ecomapa-lista-titulo" data-grupo={grupo}>
                {ROTULOS_GRUPO[grupo]} <span>({itens.length})</span>
              </h3>
              <ul>
                {itens.map((no) => (
                  <li key={no.id}>
                    <button
                      type="button"
                      className="ecomapa-item"
                      data-ecomapa-item={no.id}
                      aria-expanded={aberta === no.id}
                      aria-controls={`${base}-detalhe`}
                      onFocus={() => definirDestaque(no.id)}
                      onBlur={() => definirDestaque(null)}
                      onPointerEnter={() => definirDestaque(no.id)}
                      onPointerLeave={() => definirDestaque(null)}
                      onClick={(evento) => abrir(no.id, evento.currentTarget)}
                    >
                      <span
                        className="ecomapa-item-avatar"
                        data-grupo={no.grupo}
                        aria-hidden="true"
                      >
                        {iniciaisNome(no.nome)}
                      </span>
                      <span className="ecomapa-item-texto">
                        <strong>{no.nome}</strong>
                        <span>
                          {no.tipo}
                          {mostrarNatureza ? ` · ${descricaoNatureza(no)}` : ''}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <section
        id={`${base}-detalhe`}
        className="ecomapa-detalhe"
        aria-labelledby={selecionada ? `${base}-detalhe-titulo` : undefined}
        hidden={!selecionada}
      >
        {selecionada ? (
          <>
            <div className="ecomapa-detalhe-cabecalho">
              <span
                className="ecomapa-item-avatar"
                data-grupo={selecionada.grupo}
                aria-hidden="true"
              >
                {iniciaisNome(selecionada.nome)}
              </span>
              <h3 id={`${base}-detalhe-titulo`} ref={tituloDetalhe} tabIndex={-1}>
                {selecionada.nome}
              </h3>
              <Botao
                peso="discreto"
                className="m-0 ecomapa-detalhe-fechar"
                rotuloLeitura={`Fechar detalhe de ${selecionada.nome}`}
                aoAtivar={fechar}
              >
                <X size={18} aria-hidden="true" />
              </Botao>
            </div>
            <dl>
              <div>
                <dt>Grupo</dt>
                <dd>{ROTULOS_GRUPO[selecionada.grupo]}</dd>
              </div>
              <div>
                <dt>Tipo</dt>
                <dd>{selecionada.tipo}</dd>
              </div>
              {mostrarNatureza ? (
                <div>
                  <dt>Vínculo</dt>
                  <dd>{descricaoNatureza(selecionada)}</dd>
                </div>
              ) : null}
              {(selecionada.detalhes ?? []).map(({ rotulo, valor }) => (
                <div key={rotulo}>
                  <dt>{rotulo}</dt>
                  <dd>{valor}</dd>
                </div>
              ))}
            </dl>
          </>
        ) : null}
      </section>
    </div>
  );
}
