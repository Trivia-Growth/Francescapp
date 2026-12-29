import type { Objetivo } from '../packages/contracts/src/plano-cuidado.js';
import {
  campoInformado,
  indicadorDoPlano,
  unidadeDoPlano,
  valorDoPlano,
} from './panorama-plano.js';
import './estilos/marcos-familia.css';

export const estadoParaFamilia = {
  proposto: 'Objetivo proposto',
  'em andamento': 'Em andamento',
  atingido: 'Meta alcançada',
  pausado: 'Em pausa',
  revisar: 'A equipe precisa revisar este objetivo',
  encerrado: 'Objetivo encerrado',
} satisfies Record<Objetivo['estado'], string>;

const data = (iso: string) => iso.split('-').reverse().join('/');

export function MarcosFamilia({ objetivo }: { objetivo: Objetivo }) {
  const { indicador, observado } = indicadorDoPlano(objetivo.observacaoProgresso);
  const nome = unidadeDoPlano(indicador);
  const apresentar = (valor?: string) => valor && valorDoPlano(indicador, campoInformado(valor));
  const marcos = [
    ['No início', apresentar(objetivo.situacaoInicial)],
    ['Último registro', apresentar(observado)],
    ['Nossa meta', apresentar(objetivo.medida?.resultadoEsperado)],
  ];
  return (
    <div className="marcos-familia">
      {nome ? <p>{nome}</p> : null}
      <dl>
        {marcos.map(([titulo, valor]) => (
          <div key={titulo}>
            <dt>{titulo}</dt>
            <dd>{valor || 'Sem informação registrada'}</dd>
          </div>
        ))}
      </dl>
      {objetivo.medida?.prazo ? <p>Prazo da meta · {data(objetivo.medida.prazo)}</p> : null}
      <p>
        Revisão prevista para{' '}
        <time dateTime={objetivo.dataRevisao}>{data(objetivo.dataRevisao)}</time>
      </p>
    </div>
  );
}
