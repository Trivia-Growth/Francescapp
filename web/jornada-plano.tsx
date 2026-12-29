import { ArrowRight } from 'lucide-react';
import { useRef } from 'react';
import type { ObjetivoAtual } from './plano-cuidado.js';
import './jornada-plano.css';

const passos = [
  ['contexto', 'Contexto', 'Diagnóstico e prioridades'],
  ['planejamento', 'Planejamento', 'Objetivos e responsáveis'],
  ['validacao', 'Validação e família', 'Aprovação e acesso ao Portal'],
  ['execucao', 'Execução', 'Tarefas e responsáveis'],
  ['reavaliacao', 'Reavaliação', 'Progresso e próximas revisões'],
] as const;
export type PassoPlano = (typeof passos)[number][0];

export function JornadaPlano({
  passo,
  selecionar,
  itens,
  parcial,
  ocupado,
  contexto,
  execucao,
}: {
  passo: PassoPlano;
  selecionar: (passo: PassoPlano) => void;
  itens: ObjetivoAtual[];
  parcial: boolean;
  ocupado: boolean;
  contexto: boolean;
  execucao: boolean;
}) {
  const painel = useRef<HTMLElement>(null);
  const ativas = itens.filter(
    ({ objetivo }) => !['encerrado', 'atingido'].includes(objetivo.estado),
  );
  const proxima = ativas.map(({ objetivo }) => objetivo.dataRevisao).sort()[0];
  const aprovadas = itens.filter(
    (item) =>
      item.visibilidade === 'interna' &&
      item.registro_id &&
      item.aprovacoes?.some((aprovacao) => aprovacao.registro_id === item.registro_id),
  ).length;
  const publicas = itens.filter((item) => item.visibilidade === 'publica').length;
  const disponiveis = passos.filter(
    ([id]) => (id !== 'contexto' || contexto) && (id !== 'execucao' || execucao),
  );
  const indice = disponiveis.findIndex(([id]) => id === passo);
  const proximo = disponiveis[indice + 1];
  function abrir(destino: PassoPlano) {
    selecionar(destino);
    painel.current?.scrollIntoView?.({ block: 'start' });
  }
  return (
    <section className="jornada-plano" ref={painel} aria-label="Etapas do plano">
      <div className="jornada-cabecalho">
        <h2 className="m-0 font-serifada text-secao">Plano de cuidado</h2>
        {parcial ? <small>Objetivos desta página</small> : null}
      </div>
      <nav aria-label="Percorrer o plano">
        {disponiveis.map(([id, nome], posicao) => (
          <button
            type="button"
            key={id}
            aria-current={passo === id ? 'step' : undefined}
            disabled={ocupado}
            onClick={() => abrir(id)}
          >
            <span>{posicao + 1}</span>
            {nome}
          </button>
        ))}
      </nav>
      <dl>
        <div>
          <dt>Objetivos</dt>
          <dd>{itens.length}</dd>
        </div>
        <div>
          <dt>Aguardam aprovação</dt>
          <dd>{itens.length - publicas - aprovadas}</dd>
        </div>
        <div>
          <dt>No Portal</dt>
          <dd>{publicas}</dd>
        </div>
        <div>
          <dt>Próxima revisão</dt>
          <dd>{proxima ? proxima.split('-').reverse().join('/') : 'A definir'}</dd>
        </div>
      </dl>
      <div className="jornada-cabecalho">
        <h3 className="m-0 text-item">{disponiveis[indice]?.[2]}</h3>
        {proximo ? (
          <button type="button" disabled={ocupado} onClick={() => abrir(proximo[0])}>
            {proximo[1]} <ArrowRight size={16} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </section>
  );
}
