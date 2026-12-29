import { SEPARADOR_LINHA_BASE } from '../packages/contracts/src/plano-cuidado.js';
import {
  campoInformado,
  indicadorDoPlano,
  unidadeDoPlano,
  valorDoPlano,
} from './panorama-plano.js';
import type { ObservacaoObjetivo } from './evolucao-objetivo.js';
import { paraVisivel } from './componentes/ui/data-civil.js';
import type { ObjetivoAtual } from './plano-cuidado.js';

// Só medidas escalares completas. Uma frase com números pode descrever várias
// grandezas diferentes. O indicador do Plano identifica a unidade comum.
function escalar(valor: string) {
  if (!/^-?\d+(?:[,.]\d+)?$/u.test(valor)) return;
  const numero = Number(valor.replace(',', '.'));
  return Number.isFinite(numero) && Math.abs(numero) <= Number.MAX_SAFE_INTEGER
    ? numero
    : undefined;
}

function binario(valor: string) {
  return /^(sim|não)$/iu.test(valor) ? valor.toLowerCase() : undefined;
}

function comparar(inicial: string, atual: string, meta: string) {
  const inicio = escalar(inicial);
  const agora = escalar(atual);
  const alvo = escalar(meta);
  if (inicio === undefined || agora === undefined || alvo === undefined) {
    const partida = binario(inicial);
    const observado = binario(atual);
    const esperado = binario(meta);
    if (!partida || !observado || !esperado) return;
    if (observado === esperado) return 'Na meta';
    return partida === observado ? 'Sem mudança' : 'Fora da meta';
  }
  if (agora === alvo) return 'Na meta';
  if (agora === inicio) return 'Sem mudança';
  if (inicio === alvo) return 'Fora da meta';
  if (Math.abs(agora - alvo) === Math.abs(inicio - alvo)) return 'Mesma distância da meta';
  return Math.abs(agora - alvo) < Math.abs(inicio - alvo)
    ? 'Mais perto da meta'
    : 'Mais longe da meta';
}

export function ProgressoVisao({
  objetivo,
  observacao,
}: { objetivo: ObjetivoAtual['objetivo']; observacao?: ObservacaoObjetivo }) {
  const { indicador, observado } = indicadorDoPlano(objetivo.observacaoProgresso);
  const unidade = campoInformado(indicador);
  const inicial = campoInformado(objetivo.situacaoInicial.split(SEPARADOR_LINHA_BASE).at(-1) ?? '');
  const mesmaMedida =
    !observacao ||
    observacao.medida.toLocaleLowerCase('pt-BR') === unidade.toLocaleLowerCase('pt-BR');
  const atual = observacao?.valor ?? campoInformado(observado ?? '');
  const meta = campoInformado(objetivo.medida?.resultadoEsperado ?? '');
  const extensa = [inicial, atual, meta].some((v) => valorDoPlano(unidade, v).length > 8);
  const tendencia = mesmaMedida && unidade && comparar(inicial, atual, meta);
  return (
    <div className="visao-medidas">
      <div className="flex flex-wrap items-baseline justify-between gap-x-sistema-2 text-meta">
        <span>{unidadeDoPlano(unidade)}</span>
        {tendencia ? <strong>{tendencia}</strong> : null}
      </div>
      <dl className="visao-valores" data-extensa={extensa || undefined}>
        <div>
          <dt>Inicial</dt>
          <dd>{valorDoPlano(unidade, inicial) || 'Sem dado'}</dd>
        </div>
        <div>
          <dt>Atual</dt>
          <dd>{mesmaMedida ? valorDoPlano(unidade, atual) || 'Sem dado' : atual}</dd>
        </div>
        <div>
          <dt>Meta</dt>
          <dd>{valorDoPlano(unidade, meta) || 'A definir'}</dd>
        </div>
      </dl>
      {observacao ? (
        <div className="grid min-w-0 gap-sistema-1 wrap-anywhere">
          <p className="m-0 text-meta text-sistema-texto-secundario">
            Diário da equipe · {paraVisivel(observacao.data)} · {observacao.area}
          </p>
          <p className="m-0 text-corpo">Medida: {observacao.medida}</p>
          <p className="m-0 whitespace-pre-wrap text-corpo">{observacao.detalhes}</p>
        </div>
      ) : null}
    </div>
  );
}
