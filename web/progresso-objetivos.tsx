import { rotuloExibicao } from './rotulo-exibicao.js';
import { ChartLine } from 'lucide-react';
import { useId } from 'react';
import {
  type NivelAlcance,
  type ObjetivoComProgresso,
  type ProgressoObjetivos,
  rotulosNivelAlcance,
} from '../packages/contracts/src/progresso-objetivos.js';
import { Botao } from './componentes/ui/botao.js';
import './estilos/progresso-objetivos.css';

const NIVEIS: readonly NivelAlcance[] = [-2, -1, 0, 1, 2];
const dia = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'America/Sao_Paulo',
});

function dataCivil(iso: string): string {
  const [ano, mes, d] = iso.split('-');
  return ano && mes && d ? `${d}/${mes}/${ano}` : iso;
}

function sinal(nivel: number): string {
  return nivel > 0 ? `+${nivel}` : nivel < 0 ? `−${-nivel}` : '0';
}

/** Mini-gráfico de −2 a +2, uma marca por revisão. A tabela ao lado é o equivalente acessível. */
function GraficoAlcance({ objetivo }: { objetivo: ObjetivoComProgresso }) {
  const niveis = objetivo.niveis;
  const largura = 160;
  const altura = 56;
  const passo = niveis.length > 1 ? (largura - 16) / (niveis.length - 1) : 0;
  const x = (i: number) => (niveis.length > 1 ? 8 + i * passo : largura / 2);
  const y = (nivel: number) => 8 + ((2 - nivel) / 4) * (altura - 16);
  const pontos = niveis.map((item, i) => `${x(i)},${y(item.nivel)}`).join(' ');
  const ultimo = niveis.at(-1);
  return (
    <svg
      className="progresso-grafico"
      viewBox={`0 0 ${largura} ${altura}`}
      width={largura}
      height={altura}
      aria-hidden="true"
      focusable="false"
    >
      {NIVEIS.map((nivel) => (
        <line
          key={nivel}
          x1={0}
          x2={largura}
          y1={y(nivel)}
          y2={y(nivel)}
          className={nivel === 0 ? 'progresso-grafico-esperado' : 'progresso-grafico-guia'}
        />
      ))}
      {niveis.length > 1 ? (
        <polyline points={pontos} className="progresso-grafico-linha" pathLength={1} />
      ) : null}
      {niveis.map((item, i) => (
        <circle
          key={item.revisao_versao}
          cx={x(i)}
          cy={y(item.nivel)}
          r={item === ultimo ? 4.5 : 3}
          className={item === ultimo ? 'progresso-grafico-ultimo' : 'progresso-grafico-ponto'}
        />
      ))}
    </svg>
  );
}

function LinhaObjetivo({
  objetivo,
  familia,
  nomeDoUsuario,
}: {
  objetivo: ObjetivoComProgresso;
  familia: boolean;
  nomeDoUsuario?: (usuarioId: string) => string | undefined;
}) {
  const ultimo = objetivo.niveis.at(-1);
  const { medida } = objetivo;
  // Aqui a avaliação não recebe a unidade de medida. Os marcos completos ficam no plano.
  const legivel = (valor: string) =>
    !familia || !/^-?\d+(?:[.,]\d+)?$/u.test(rotuloExibicao(valor).trim());
  return (
    <li className="progresso-objetivo">
      <div className="progresso-objetivo-texto">
        <strong>{rotuloExibicao(objetivo.descricao)}</strong>
        <dl className="progresso-medida">
          {legivel(objetivo.situacaoInicial) ? (
            <div>
              <dt>De onde partimos?</dt>
              <dd>
                {familia ? rotuloExibicao(objetivo.situacaoInicial) : objetivo.situacaoInicial}
              </dd>
            </div>
          ) : null}
          {medida?.resultadoEsperado && legivel(medida.resultadoEsperado) ? (
            <div>
              <dt>{familia ? 'Aonde queremos chegar' : 'Resultado esperado'}</dt>
              <dd>
                {familia ? rotuloExibicao(medida.resultadoEsperado) : medida.resultadoEsperado}
              </dd>
            </div>
          ) : null}
          {medida?.prazo ? (
            <div>
              <dt>Até quando?</dt>
              <dd>
                <time dateTime={medida.prazo}>{dataCivil(medida.prazo)}</time>
              </dd>
            </div>
          ) : null}
        </dl>
        {medida || familia ? null : (
          <span className="progresso-sem-medida">Sem medida definida</span>
        )}
      </div>
      <div className="progresso-objetivo-nivel">
        {ultimo ? (
          <>
            <span
              className={`progresso-selo progresso-selo-${ultimo.nivel < 0 ? 'abaixo' : ultimo.nivel > 0 ? 'acima' : 'esperado'}`}
            >
              <span aria-hidden="true">{sinal(ultimo.nivel)}</span>
              {rotulosNivelAlcance[ultimo.nivel as NivelAlcance]}
            </span>
            <time dateTime={ultimo.registrado_em}>
              {familia ? 'Última avaliação publicada' : 'Última avaliação'} ·{' '}
              {dia.format(new Date(ultimo.registrado_em))}
            </time>
            <GraficoAlcance objetivo={objetivo} />
          </>
        ) : (
          <span className="progresso-sem-medida">
            {familia ? 'Ainda sem avaliação publicada' : 'Ainda sem nível registrado'}
          </span>
        )}
      </div>
      {objetivo.niveis.length ? (
        <details className="progresso-historico">
          <summary>
            {familia ? 'Ver evolução' : 'Histórico das revisões'} ({objetivo.niveis.length})
          </summary>
          <table>
            <caption className="sr-only">
              Evolução de “{rotuloExibicao(objetivo.descricao)}” por revisão
            </caption>
            <thead>
              <tr>
                <th scope="col">Revisão</th>
                <th scope="col">Nível</th>
                {familia ? null : <th scope="col">Observação</th>}
              </tr>
            </thead>
            <tbody>
              {[...objetivo.niveis].reverse().map((item) => (
                <tr key={item.revisao_versao}>
                  <td>
                    <time dateTime={item.registrado_em}>
                      {dia.format(new Date(item.registrado_em))}
                    </time>
                    {!familia && item.autor_usuario_id ? (
                      <span className="progresso-autor">
                        {rotuloExibicao(nomeDoUsuario?.(item.autor_usuario_id) ?? 'Equipe')}
                      </span>
                    ) : null}
                  </td>
                  <td>
                    {sinal(item.nivel)} · {rotulosNivelAlcance[item.nivel as NivelAlcance]}
                  </td>
                  {familia ? null : <td>{item.observacao ?? '—'}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      ) : null}
    </li>
  );
}

export type EstadoProgresso =
  | { fase: 'lendo' }
  | { fase: 'erro' }
  | { fase: 'pronto'; dados: ProgressoObjetivos };

/** Painel "Progresso dos objetivos". A família vê só objetivos e níveis publicados. */
export function ProgressoDosObjetivos({
  estado,
  familia = false,
  nomeDoUsuario,
  tentarNovamente,
}: {
  estado: EstadoProgresso;
  familia?: boolean;
  nomeDoUsuario?: (usuarioId: string) => string | undefined;
  tentarNovamente: () => void;
}) {
  const titulo = useId();
  if (estado.fase === 'pronto') {
    const visiveis = familia
      ? estado.dados.objetivos.filter(
          (item) => item.publico !== false && (item.niveis.length || item.medida),
        )
      : estado.dados.objetivos;
    if (!visiveis.length) return null;
    if (!familia && visiveis.every((objetivo) => objetivo.niveis.length === 0)) {
      return (
        <section className="francescato-painel progresso-painel" aria-labelledby={titulo}>
          <header className="francescato-painel-cabecalho">
            <h3 id={titulo}>
              <ChartLine size={18} aria-hidden="true" /> Progresso dos objetivos
            </h3>
          </header>
          <p className="progresso-legenda">
            A equipe ainda não avaliou o progresso dos objetivos nas revisões deste plano.
          </p>
          <p className="m-0 text-meta">
            A primeira avaliação abre o histórico com a data, o nível alcançado e as observações da
            equipe.
          </p>
        </section>
      );
    }
    return (
      <section className="francescato-painel progresso-painel" aria-labelledby={titulo}>
        <header className="francescato-painel-cabecalho">
          <h3 id={titulo}>
            <ChartLine size={18} aria-hidden="true" /> Progresso dos objetivos
          </h3>
        </header>
        <p className="progresso-legenda">
          {familia
            ? 'Na revisão, a equipe compara o que observou com a meta combinada. Zero significa que o resultado foi o esperado. Valores negativos indicam um resultado abaixo do esperado e positivos, acima. Abra “Ver evolução” para comparar as avaliações publicadas.'
            : 'Escala de −2 (muito abaixo do esperado) a +2 (muito acima), registrada na revisão do plano.'}
        </p>
        <ul className="progresso-lista">
          {visiveis.map((objetivo) => (
            <LinhaObjetivo
              key={objetivo.objetivo_id}
              objetivo={objetivo}
              familia={familia}
              nomeDoUsuario={nomeDoUsuario}
            />
          ))}
        </ul>
      </section>
    );
  }
  if (estado.fase === 'lendo')
    return (
      <section
        className="francescato-painel progresso-painel"
        aria-busy="true"
        aria-label="Progresso dos objetivos"
      >
        <output className="progresso-legenda">Consultando o progresso dos objetivos…</output>
      </section>
    );
  return (
    <section className="francescato-painel progresso-painel" aria-label="Progresso dos objetivos">
      <p role="alert">Não foi possível consultar o progresso dos objetivos.</p>
      <div>
        <Botao aoAtivar={tentarNovamente}>Tentar novamente</Botao>
      </div>
    </section>
  );
}

export type EscolhaNivel = { nivel: NivelAlcance; observacao: string };

/** Ofereça todos os objetivos vigentes. O limite de 20 vale para as avaliações escolhidas. */
export function objetivosAvaliaveis(objetivos: readonly ObjetivoComProgresso[]) {
  return objetivos.filter((item) => item.estado !== 'encerrado');
}

/** Na confirmação da revisão: um grupo de opções por objetivo em andamento, todos opcionais. */
export function NiveisDaRevisao({
  objetivos,
  escolhas,
  alterar,
  desabilitado,
}: {
  objetivos: readonly ObjetivoComProgresso[];
  escolhas: Readonly<Record<string, EscolhaNivel>>;
  alterar: (objetivoId: string, escolha: EscolhaNivel | null) => void;
  desabilitado: boolean;
}) {
  const id = useId();
  const avaliaveis = objetivosAvaliaveis(objetivos);
  const quantidade = avaliaveis.filter((o) => escolhas[o.objetivo_id]).length;
  if (!avaliaveis.length) return null;
  return (
    <div className="progresso-revisao">
      <p className="progresso-legenda">
        Quanto avançamos em cada objetivo? Escolha um nível para registrar o progresso nesta
        revisão. Deixe em branco o que não foi avaliado.
        {avaliaveis.length > 20 ? (
          <output>
            {' '}
            {quantidade} de 20 avaliações selecionadas. Para trocar uma escolha, use Limpar nível.
          </output>
        ) : null}
      </p>
      {avaliaveis.map((objetivo, indice) => {
        const escolha = escolhas[objetivo.objetivo_id];
        const grupo = `${id}-${indice}`;
        return (
          <fieldset
            key={objetivo.objetivo_id}
            className="progresso-escala"
            disabled={desabilitado || (!escolha && quantidade >= 20)}
          >
            <legend>{rotuloExibicao(objetivo.descricao)}</legend>
            <div className="progresso-escala-opcoes">
              {NIVEIS.map((nivel) => (
                <label key={nivel} className="progresso-escala-opcao">
                  <input
                    type="radio"
                    name={grupo}
                    value={nivel}
                    checked={escolha?.nivel === nivel}
                    onChange={() =>
                      alterar(objetivo.objetivo_id, {
                        nivel,
                        observacao: escolha?.observacao ?? '',
                      })
                    }
                  />
                  <span className="progresso-escala-valor" aria-hidden="true">
                    {sinal(nivel)}
                  </span>
                  <span className="progresso-escala-rotulo">{rotulosNivelAlcance[nivel]}</span>
                </label>
              ))}
            </div>
            {escolha ? (
              <div className="progresso-escala-rodape">
                <label className="progresso-escala-observacao">
                  <span>Observação (opcional)</span>
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={escolha.observacao}
                    onChange={(evento) =>
                      alterar(objetivo.objetivo_id, {
                        nivel: escolha.nivel,
                        observacao: evento.currentTarget.value,
                      })
                    }
                  />
                </label>
                <Botao peso="discreto" aoAtivar={() => alterar(objetivo.objetivo_id, null)}>
                  Limpar nível
                </Botao>
              </div>
            ) : null}
          </fieldset>
        );
      })}
    </div>
  );
}
