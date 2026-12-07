import { NumeroContado } from './componentes/ui/numero-contado.js';
import { CalendarDays, ClipboardList, Folder, Layers3, RotateCw } from 'lucide-react';
import { useId, useRef } from 'react';
import type { ResumoCarteira } from '../packages/contracts/src/cadastro.js';
import { rotulosSituacao } from './acompanhamento-caso.js';
import { Botao } from './componentes/ui/botao.js';
import { EsperaComForma } from './componentes/ui/espera-com-forma.js';

export type PropsResumoCarteira =
  | { estado: 'carregando' }
  | { estado: 'erro'; aoTentarNovamente: () => void }
  | { estado: 'pronto'; dados: ResumoCarteira };

const numero = new Intl.NumberFormat('pt-BR');
const dataCivil = new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

function periodoDaSemana({ inicio, fim_exclusivo }: ResumoCarteira['semana']) {
  // Os limites são datas civis de São Paulo. A aritmética em UTC conserva os dias
  // informados pelo servidor independentemente do fuso do dispositivo.
  const ultimoDia = new Date(fim_exclusivo);
  ultimoDia.setUTCDate(ultimoDia.getUTCDate() - 1);
  return dataCivil.formatRange(new Date(inicio), ultimoDia).replaceAll(' de ', ' ');
}

function Indicadores({ dados }: { dados: ResumoCarteira }) {
  const indicadores = [
    {
      rotulo: dados.casos_ativos === null ? 'Total de casos' : 'Casos ativos',
      quantidade: dados.casos_ativos ?? dados.total_casos,
      icone: Folder,
    },
    {
      rotulo: 'Casos com pendência aberta',
      quantidade: dados.casos_com_pendencia_aberta,
      icone: ClipboardList,
    },
    {
      rotulo: 'Cadastros na semana',
      quantidade: dados.cadastros_na_semana,
      icone: CalendarDays,
      periodo: periodoDaSemana(dados.semana),
    },
    {
      rotulo: 'Casos aguardando retorno de encaminhamento',
      quantidade: dados.casos_aguardando_retorno,
      icone: RotateCw,
    },
  ];
  return (
    <dl className="francescato-indicadores">
      {indicadores.map(({ rotulo, quantidade, icone: Icone, periodo }) =>
        quantidade === null ? null : (
          <div key={rotulo}>
            <Icone size={22} aria-hidden="true" />
            <dt>{rotulo}</dt>
            <dd>
              <strong>
                <NumeroContado
                  chave={`resumo-${rotulo}`}
                  valor={quantidade}
                  formatar={numero.format}
                />
              </strong>
              {periodo ? <small>{periodo}</small> : null}
            </dd>
          </div>
        ),
      )}
    </dl>
  );
}

export function PainelResumoCarteira({
  leitura,
  nivelTitulo,
  destaques = false,
}: {
  leitura: PropsResumoCarteira;
  nivelTitulo: 2 | 3;
  destaques?: boolean;
}) {
  const id = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const Titulo = nivelTitulo === 2 ? 'h2' : 'h3';
  return (
    <section
      className={destaques ? 'francescato-resumo francescato-destaques' : 'francescato-resumo'}
      aria-labelledby={id}
    >
      <header>
        <Titulo id={id} ref={titulo} tabIndex={-1}>
          {destaques ? 'Destaques' : 'Casos disponíveis para sua conta'}
        </Titulo>
        {destaques ? <p>Casos disponíveis para sua conta</p> : null}
      </header>
      {leitura.estado === 'pronto' ? <Indicadores dados={leitura.dados} /> : null}
      {leitura.estado === 'carregando' ? (
        <EsperaComForma forma="indicadores" rotulo="Carregando indicadores da carteira…" />
      ) : null}
      {leitura.estado === 'erro' ? (
        <div className="francescato-painel francescato-resumo-estado">
          <p role="alert">Não foi possível consultar os indicadores da carteira.</p>
          <Botao
            peso="secundario"
            aoAtivar={(evento) => {
              if (evento.currentTarget === document.activeElement) titulo.current?.focus();
              leitura.aoTentarNovamente();
            }}
          >
            Tentar novamente
          </Botao>
        </div>
      ) : null}
    </section>
  );
}

export function DistribuicaoCarteira({
  dados,
  nivelTitulo,
}: {
  dados: ResumoCarteira;
  nivelTitulo: 2 | 3;
}) {
  const id = useId();
  const distribuicao = dados.distribuicao_por_situacao;
  if (distribuicao === null) return null;
  const Titulo = nivelTitulo === 2 ? 'h2' : 'h3';
  let inicio = 0;
  return (
    <section className="francescato-painel francescato-distribuicao" aria-labelledby={id}>
      <header className="francescato-painel-cabecalho">
        <Titulo id={id}>
          <Layers3 size={22} aria-hidden="true" /> Distribuição por situação
        </Titulo>
      </header>
      <p className="francescato-escopo">Casos disponíveis para sua conta</p>
      <div className="francescato-distribuicao-corpo">
        <div className="francescato-distribuicao-total">
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle className="francescato-distribuicao-trilha" cx="50" cy="50" r="41" />
            {dados.total_casos > 0
              ? distribuicao.map(({ situacao, quantidade }) => {
                  const parcela = (100 * quantidade) / dados.total_casos;
                  const deslocamento = -inicio;
                  inicio += parcela;
                  return quantidade === 0 ? null : (
                    <circle
                      key={situacao}
                      data-situacao={situacao}
                      cx="50"
                      cy="50"
                      r="41"
                      pathLength="100"
                      strokeDasharray={`${parcela} 100`}
                      strokeDashoffset={deslocamento}
                      transform="rotate(-90 50 50)"
                    />
                  );
                })
              : null}
          </svg>
          <p>
            <strong>{numero.format(dados.total_casos)}</strong>
            <small>{dados.total_casos === 1 ? 'caso' : 'casos'}</small>
          </p>
        </div>
        {distribuicao.length ? (
          <dl className="francescato-distribuicao-legenda">
            {distribuicao.map(({ situacao, quantidade }) => (
              <div key={situacao} data-situacao={situacao}>
                <dt>{situacao === 'a_completar' ? 'A completar' : rotulosSituacao[situacao]}</dt>
                <dd>{numero.format(quantidade)}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
    </section>
  );
}
