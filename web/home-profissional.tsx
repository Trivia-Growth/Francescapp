import { DataDoDia } from './data-do-dia.js';
import { DicaContextual } from './componentes/ui/dica-contextual.js';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronRight,
  ClipboardCheck,
  FileText,
  Folder,
  Layers3,
  NotebookPen,
  Plus,
  Sparkles,
  Upload,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { FiltrosCarteira, PacienteLista } from '../packages/contracts/src/cadastro.js';
import { avisoSinalOperacional, rotulosEstadoSinal } from '../packages/contracts/src/pendencia.js';
import { rotulosSituacao } from './acompanhamento-caso.js';
import { exigeNovoAcesso, mensagemFalha } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { EsperaComForma } from './componentes/ui/espera-com-forma.js';
import { hashFicha, iniciais } from './ficha-paciente.js';
import { PainelResumoCarteira, type PropsResumoCarteira } from './resumo-carteira.js';
import './estilos/seu-dia.css';

export type PaginaCarteira = {
  itens: PacienteLista[];
  proximo_cursor: string | null;
};

export type ServicoHome = {
  listar(filtros?: FiltrosCarteira): Promise<PaginaCarteira>;
  /** Primeira página já autorizada para a mesma sessão e os mesmos filtros. */
  retida?(filtros?: FiltrosCarteira): PaginaCarteira | undefined;
};

type CompromissoDoPainel = { id: string; titulo: string; inicio: string };

export type AgendaEditorial =
  | { estado: 'carregando' }
  | { estado: 'sem-conexao'; aoConectar: () => void }
  | { estado: 'erro'; aoTentarNovamente?: () => void }
  | { estado: 'pronta'; periodo: string; compromissos: readonly CompromissoDoPainel[] };

export type PropsPainelAgenda = {
  leitura: AgendaEditorial;
  /** A integração fornece o destino somente depois de confirmar a audiência. */
  aoAbrir?: () => void;
  nivelTitulo?: 2 | 3;
  limite?: number;
};

const dataAgenda = new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric',
  month: 'short',
  timeZone: 'America/Sao_Paulo',
});
const horaAgenda = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'America/Sao_Paulo',
});
const utcDataAgenda = new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

function dataCompromisso(inicio: string) {
  const diaInteiro = /^\d{4}-\d{2}-\d{2}$/.test(inicio);
  // Dia civil pertence à agenda. Para ordenar com horários, comparar com a meia-noite
  // local deste dia. A projeção que alimenta o painel usa o fuso de São Paulo.
  const ordem = Date.parse(diaInteiro ? `${inicio}T00:00:00-03:00` : inicio);
  if (!Number.isFinite(ordem)) return null;
  return {
    ordem,
    dia: diaInteiro ? utcDataAgenda.format(new Date(inicio)) : dataAgenda.format(ordem),
    horario: diaInteiro ? 'Dia inteiro' : horaAgenda.format(ordem),
  };
}

export function PainelAgendaEditorial({
  leitura,
  aoAbrir,
  nivelTitulo = 2,
  limite,
}: PropsPainelAgenda) {
  const id = useId();
  const Titulo = nivelTitulo === 2 ? 'h2' : 'h3';
  const itens =
    leitura.estado === 'pronta'
      ? leitura.compromissos
          .flatMap((item) => {
            const data = dataCompromisso(item.inicio);
            return data ? [{ ...item, ...data }] : [];
          })
          .sort((a, b) => a.ordem - b.ordem)
      : [];
  const exibidos = itens.slice(0, limite);
  return (
    <section className="francescato-painel francescato-agenda" aria-labelledby={id}>
      <header className="francescato-painel-cabecalho">
        <Titulo id={id}>
          <CalendarDays size={22} aria-hidden="true" /> Próximos compromissos
        </Titulo>
        {aoAbrir ? (
          <button type="button" className="francescato-link" onClick={aoAbrir}>
            Ver agenda <ArrowRight size={16} aria-hidden="true" />
          </button>
        ) : null}
      </header>
      {leitura.estado === 'carregando' ? (
        <EsperaComForma forma="lista" rotulo="Carregando compromissos…" quantidade={limite ?? 3} />
      ) : null}
      {leitura.estado === 'sem-conexao' ? (
        <div className="flex flex-wrap items-center gap-sistema-2">
          <p>Agenda ainda não configurada. Conecte sua agenda Google para ver os compromissos.</p>
          <button
            type="button"
            className="francescato-link min-h-alvo-toque"
            onClick={leitura.aoConectar}
          >
            Conectar agenda
          </button>
        </div>
      ) : null}
      {leitura.estado === 'erro' ? (
        <FalhaDeLeitura titulo="A agenda está indisponível." repetir={leitura.aoTentarNovamente} />
      ) : null}
      {leitura.estado === 'pronta' ? (
        <>
          <p className="francescato-escopo">{leitura.periodo}</p>
          {itens.length ? (
            <ul className="francescato-compromissos">
              {exibidos.map((item) => (
                <li key={item.id}>
                  <time dateTime={item.inicio}>
                    <span>{item.dia}</span>
                    <strong>{item.horario}</strong>
                  </time>
                  <span>{item.titulo}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p>
              {leitura.compromissos.length
                ? 'Horários indisponíveis para este período.'
                : 'Nenhum compromisso neste período.'}
            </p>
          )}
          {exibidos.length < itens.length ? (
            <p className="francescato-escopo">
              Exibindo {exibidos.length} de {itens.length} compromissos do período.
            </p>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

type Leitura = PromiseSettledResult<PaginaCarteira> | null;
type Fonte = 'pendencias' | 'pagina';
const ABERTAS: FiltrosCarteira = { pendencia: 'abertas' };

const leituraGuardada = (servico: ServicoHome, filtros?: FiltrosCarteira): Leitura => {
  const value = servico.retida?.(filtros);
  return value ? { status: 'fulfilled', value } : null;
};

function FalhaDeLeitura({
  titulo,
  texto,
  repetir,
}: {
  titulo: string;
  texto?: string;
  repetir?: (() => void) | undefined;
}) {
  return (
    <div className="francescato-estado">
      <p role="alert">
        <strong>{titulo}</strong>
        {texto ? ` ${texto}` : ''}
      </p>
      {repetir ? (
        <Botao peso="secundario" aoAtivar={repetir}>
          Tentar novamente
        </Botao>
      ) : null}
    </div>
  );
}

function Fila({ pacientes }: { pacientes: readonly PacienteLista[] }) {
  return (
    <ul className="francescato-fila" aria-label="Casos para acompanhar">
      {pacientes.map((paciente) => {
        const nomePessoa = paciente.nome_preferencia ?? paciente.nome;
        return (
          <li key={paciente.id}>
            <a href={hashFicha(paciente.id, 'pendencias')} data-paciente-id={paciente.id}>
              <span className="francescato-avatar" aria-hidden="true">
                {iniciais(nomePessoa)}
              </span>
              <span>
                <strong>{nomePessoa}</strong>
                {paciente.sinal?.estado === 'informacao_insuficiente' ? (
                  <small>Combinar frequência de atualização</small>
                ) : paciente.sinal?.motivos.length ? (
                  paciente.sinal.motivos.map((motivo) => <small key={motivo}>{motivo}</small>)
                ) : (
                  <small>Abrir pendências do caso</small>
                )}
              </span>
              <ChevronRight size={16} aria-hidden="true" />
            </a>
          </li>
        );
      })}
    </ul>
  );
}

const LIMITE_CASOS_HOME = 4;
const LIMITE_FILA_HOME = 3;

function CasosDaHome({
  leitura,
  Titulo,
  repetir,
}: {
  leitura: Leitura;
  Titulo: 'h2' | 'h3';
  repetir: () => void;
}) {
  const titulo = useRef<HTMLHeadingElement>(null);
  const pacientes = leitura?.status === 'fulfilled' ? leitura.value.itens : [];
  const exibidos = pacientes.slice(0, LIMITE_CASOS_HOME);

  return (
    <section className="francescato-painel francescato-home-casos" aria-labelledby="home-casos">
      <header className="francescato-painel-cabecalho">
        <Titulo id="home-casos" tabIndex={-1} ref={titulo}>
          <Folder size={22} aria-hidden="true" /> Casos
        </Titulo>
        <a className="francescato-link" href="#carteira">
          Ver todos os casos <ArrowRight size={16} aria-hidden="true" />
        </a>
      </header>
      {leitura === null ? (
        <EsperaComForma
          forma="linhas"
          rotulo="Carregando pessoas acompanhadas…"
          quantidade={LIMITE_CASOS_HOME}
        />
      ) : null}
      {leitura?.status === 'rejected' ? (
        <FalhaDeLeitura
          titulo="Não foi possível consultar as pessoas acompanhadas."
          texto={mensagemFalha(leitura.reason)}
          repetir={() => {
            titulo.current?.focus();
            repetir();
          }}
        />
      ) : null}
      {leitura?.status === 'fulfilled' ? (
        pacientes.length ? (
          <>
            {leitura.value.proximo_cursor !== null || exibidos.length < pacientes.length ? (
              <p className="francescato-escopo">
                {exibidos.length < pacientes.length
                  ? `Exibindo ${exibidos.length} de ${pacientes.length} casos da primeira página.`
                  : 'Primeira página de casos.'}
              </p>
            ) : null}
            <table className="francescato-home-tabela" aria-labelledby="home-casos">
              <thead>
                <tr>
                  <th scope="col">Pessoa</th>
                  <th scope="col">Acompanhamento</th>
                </tr>
              </thead>
              <tbody>
                {exibidos.map((paciente) => {
                  const nome = paciente.nome_preferencia ?? paciente.nome;
                  const { sinal, situacao } = paciente;
                  return (
                    <tr key={paciente.id}>
                      <td>
                        <a
                          className="francescato-home-pessoa"
                          href={hashFicha(paciente.id, 'visao')}
                          data-paciente-id={paciente.id}
                        >
                          <span className="francescato-avatar" aria-hidden="true">
                            {iniciais(nome)}
                          </span>
                          <span>
                            <span className="sr-only">Abrir ficha de </span>
                            <strong>{nome}</strong>
                            {situacao === undefined ? null : (
                              <small>
                                Situação:{' '}
                                {situacao === null ? 'A completar' : rotulosSituacao[situacao]}
                              </small>
                            )}
                          </span>
                          <ChevronRight size={16} aria-hidden="true" />
                        </a>
                        {situacao === null ? (
                          <DicaContextual dica="aCompletar" rotulo="A completar" />
                        ) : null}
                      </td>
                      <td>
                        {sinal?.estado === 'informacao_insuficiente' ? (
                          <div className="flex flex-wrap items-center">
                            <span>Frequência de atualização a combinar</span>
                            <DicaContextual
                              dica="periodicidade"
                              rotulo="Frequência de atualização"
                            />
                          </div>
                        ) : sinal ? (
                          <div className="francescato-home-sinal">
                            <span data-estado={sinal.estado}>
                              {rotulosEstadoSinal[sinal.estado]}
                            </span>
                            <small>{sinal.motivos.join(' · ')}</small>
                          </div>
                        ) : (
                          <small>Sem informação de acompanhamento</small>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        ) : (
          <p>Nenhum caso disponível.</p>
        )
      ) : null}
    </section>
  );
}

function Atalho({
  icone,
  titulo,
  descricao,
  aoAbrir,
  id,
}: {
  icone: ReactNode;
  titulo: string;
  descricao?: string;
  aoAbrir: () => void;
  id?: string;
}) {
  return (
    <button id={id} className="francescato-atalho" type="button" onClick={aoAbrir}>
      <span className="francescato-icone">{icone}</span>
      <span>
        <strong>{titulo}</strong>
        {descricao ? <small>{descricao}</small> : null}
      </span>
      <ArrowRight className="francescato-atalho-seta" size={18} aria-hidden="true" />
    </button>
  );
}

export type PropsHomeProfissional = {
  lembretesDeRevisao?: ReactNode;
  servico: ServicoHome;
  acessoPerdido: (erro: unknown) => void;
  nivelTitulo?: 1 | 2;
  /** Nome já confirmado da conta atual. */
  nome?: string;
  agenda?: PropsPainelAgenda;
  resumoCarteira?: PropsResumoCarteira;
  /** J4a: "Meus casos" do Case Manager, montado pela casca. */
  meusCasos?: ReactNode;
  caseManager?: boolean;
  minhasTarefas?: ReactNode;
  /** Na abertura da casca, resumo e avisos têm prioridade sobre os recortes. */
  liberarRecortes?: boolean;
  /** A integração só fornece comandos liberados e resolve o contexto da pessoa. */
  aoCadastrar?: () => void;
  aoVerPendencias?: () => void;
  aoAbrirComoFunciona?: () => void;
  /** Comandos de criação entram no editor existente depois das verificações do destino. */
  aoAgendarCompromisso?: () => void;
};

export function TelaHomeProfissional({
  servico,
  acessoPerdido,
  nivelTitulo = 1,
  nome,
  agenda,
  resumoCarteira,
  meusCasos,
  caseManager = false,
  minhasTarefas,
  liberarRecortes = true,
  lembretesDeRevisao,
  aoCadastrar,
  aoVerPendencias,
  aoAbrirComoFunciona,
  aoAgendarCompromisso,
}: PropsHomeProfissional) {
  const [pendencias, definirPendencias] = useState(() => leituraGuardada(servico, ABERTAS));
  const [pagina, definirPagina] = useState(() => leituraGuardada(servico));
  const [descartada, definirDescartada] = useState(false);
  const [carregando, definirCarregando] = useState({ pendencias: true, pagina: true });
  const tituloFila = useRef<HTMLHeadingElement>(null);
  const geracao = useRef({ pendencias: 0, pagina: 0 });
  const vigente = useRef({ servico, acessoPerdido });
  vigente.current = { servico, acessoPerdido };

  const carregar = useCallback(async (fonte: Fonte, reter = false) => {
    const numero = ++geracao.current[fonte];
    const definir = fonte === 'pendencias' ? definirPendencias : definirPagina;
    if (!reter) definir(null);
    definirCarregando((atual) => (atual[fonte] ? atual : { ...atual, [fonte]: true }));
    try {
      const value = await vigente.current.servico.listar(
        fonte === 'pendencias' ? ABERTAS : undefined,
      );
      if (numero === geracao.current[fonte]) definir({ status: 'fulfilled', value });
    } catch (reason) {
      if (numero !== geracao.current[fonte]) return;
      if (exigeNovoAcesso(reason)) {
        geracao.current.pendencias++;
        geracao.current.pagina++;
        flushSync(() => definirDescartada(true));
        vigente.current.acessoPerdido(reason);
      } else {
        definir({ status: 'rejected', reason });
      }
    } finally {
      if (numero === geracao.current[fonte])
        definirCarregando((atual) => ({ ...atual, [fonte]: false }));
    }
  }, []);

  useEffect(() => {
    if (!liberarRecortes) return;
    void carregar('pendencias', true);
    void carregar('pagina', true);
    return () => {
      geracao.current.pendencias++;
      geracao.current.pagina++;
    };
  }, [carregar, liberarRecortes]);

  if (descartada) return null;
  const Titulo = nivelTitulo === 1 ? 'h1' : 'h2';
  const nomeConfirmado = nome?.trim();
  const Subtitulo = nivelTitulo === 1 ? 'h2' : 'h3';
  const nivelSecao = nivelTitulo === 1 ? 2 : 3;
  const semAcordo =
    pagina?.status === 'fulfilled'
      ? pagina.value.itens.filter((item) => item.sinal?.estado === 'informacao_insuficiente')
      : [];

  return (
    <section
      className="francescato-tela francescato-home"
      aria-labelledby="home-saudacao"
      data-carregando-casos={carregando.pendencias || carregando.pagina ? '' : undefined}
    >
      <header className="francescato-hero seu-dia-saudacao">
        <div>
          <Titulo id="home-saudacao" tabIndex={-1}>
            {nomeConfirmado ? (
              <>
                Olá, <span>{nomeConfirmado}!</span>
              </>
            ) : (
              'Que bom ver você!'
            )}
          </Titulo>
          <DataDoDia />
        </div>
      </header>
      {caseManager ? minhasTarefas : null}
      {meusCasos}
      {!caseManager || !meusCasos || aoCadastrar || agenda?.aoAbrir || aoAgendarCompromisso ? (
        <nav className="francescato-atalhos" aria-label="Atalhos do seu dia">
          {!caseManager || !meusCasos ? (
            <a className="francescato-atalho francescato-atalho-principal" href="#carteira">
              <span className="francescato-icone">
                <Folder size={25} aria-hidden="true" />
              </span>
              <span>
                <strong>Abrir casos</strong>
                <small>Casos disponíveis para sua conta</small>
              </span>
              <ArrowRight className="francescato-atalho-seta" size={18} aria-hidden="true" />
            </a>
          ) : null}
          {aoCadastrar ? (
            <Atalho
              icone={<Plus size={23} aria-hidden="true" />}
              titulo="Novo caso"
              descricao="Cadastrar caso"
              aoAbrir={aoCadastrar}
            />
          ) : null}
          {agenda?.aoAbrir ? (
            <Atalho
              icone={<CalendarDays size={23} aria-hidden="true" />}
              titulo="Abrir agenda"
              descricao="Consultar compromissos"
              aoAbrir={agenda.aoAbrir}
            />
          ) : null}
          {aoAgendarCompromisso ? (
            <Atalho
              icone={<CalendarDays size={23} aria-hidden="true" />}
              id="home-atalho-agendar-compromisso"
              titulo="Verificar disponibilidade para agendar"
              aoAbrir={aoAgendarCompromisso}
            />
          ) : null}
        </nav>
      ) : null}
      {caseManager ? null : minhasTarefas}
      {resumoCarteira ? (
        <PainelResumoCarteira leitura={resumoCarteira} nivelTitulo={nivelSecao} />
      ) : null}
      {lembretesDeRevisao}
      <div className="francescato-home-trabalho" data-tem-agenda={agenda ? '' : undefined}>
        <section className="francescato-painel francescato-home-fila" aria-labelledby="home-fila">
          <header className="francescato-painel-cabecalho">
            <Subtitulo id="home-fila" tabIndex={-1} ref={tituloFila}>
              <ClipboardCheck size={22} aria-hidden="true" />{' '}
              {caseManager ? 'Pendências abertas' : 'Casos que precisam de atenção'}
            </Subtitulo>
            {aoVerPendencias ? (
              <button type="button" className="francescato-link" onClick={aoVerPendencias}>
                Ver fila completa <ArrowRight size={16} aria-hidden="true" />
              </button>
            ) : (
              <a className="francescato-link" href="#carteira">
                Ver casos <ArrowRight size={16} aria-hidden="true" />
              </a>
            )}
          </header>
          {pendencias === null ? (
            <EsperaComForma
              forma="linhas"
              rotulo="Carregando a fila de pendências…"
              quantidade={LIMITE_FILA_HOME}
            />
          ) : null}
          {pendencias?.status === 'rejected' ? (
            <FalhaDeLeitura
              titulo="A fila de pendências está indisponível."
              texto={mensagemFalha(pendencias.reason)}
              repetir={() => {
                tituloFila.current?.focus();
                void carregar('pendencias');
              }}
            />
          ) : null}
          {pendencias?.status === 'fulfilled' &&
            (pendencias.value.itens.length ? (
              <>
                <Fila pacientes={pendencias.value.itens.slice(0, LIMITE_FILA_HOME)} />
                {pendencias.value.itens.length > LIMITE_FILA_HOME ? (
                  <p className="francescato-escopo">
                    Exibindo {LIMITE_FILA_HOME} de {pendencias.value.itens.length} casos da primeira
                    página da fila.
                  </p>
                ) : pendencias.value.proximo_cursor !== null ? (
                  <p className="francescato-escopo">
                    Primeira página da fila de pendências abertas.
                  </p>
                ) : null}
              </>
            ) : (
              <p>Nenhum caso com pendência aberta na página consultada.</p>
            ))}
        </section>
        {agenda ? (
          <PainelAgendaEditorial
            {...agenda}
            nivelTitulo={nivelSecao}
            limite={agenda.aoAbrir ? 4 : undefined}
          />
        ) : null}
        {caseManager && pagina?.status === 'fulfilled' && pagina.value.itens.length ? (
          <details className="seu-dia-carteira">
            <summary>Consultar casos da carteira</summary>
            <CasosDaHome
              leitura={pagina}
              Titulo={Subtitulo}
              repetir={() => void carregar('pagina')}
            />
          </details>
        ) : (
          <CasosDaHome
            leitura={pagina}
            Titulo={Subtitulo}
            repetir={() => void carregar('pagina')}
          />
        )}
      </div>
      {semAcordo.length > 0 ? (
        <section
          className="francescato-resumo francescato-destaques"
          aria-labelledby="home-destaques"
        >
          <header>
            <Subtitulo id="home-destaques">
              <Sparkles size={20} aria-hidden="true" /> Destaques
            </Subtitulo>
          </header>
          <div className="francescato-home-destaques-corpo">
            {semAcordo.length > 0 ? (
              <section aria-labelledby="home-sem-acordo">
                <h4 id="home-sem-acordo">Frequência de atualização a combinar</h4>
                <p className="francescato-escopo">
                  Casos da primeira página que ainda precisam combinar quando a equipe faz um
                  registro.
                </p>
                <Fila pacientes={semAcordo.slice(0, LIMITE_CASOS_HOME)} />
                {semAcordo.length > LIMITE_CASOS_HOME ? (
                  <a className="francescato-link" href="#carteira">
                    Ver todos os casos <ArrowRight size={16} aria-hidden="true" />
                  </a>
                ) : null}
              </section>
            ) : null}
          </div>
        </section>
      ) : null}
      <div className="francescato-home-institucional">
        <section className="francescato-painel" aria-labelledby="home-metodo">
          <header className="francescato-painel-cabecalho">
            <Subtitulo id="home-metodo">
              <Layers3 size={22} aria-hidden="true" /> Método de acompanhamento
            </Subtitulo>
          </header>
          <p>
            O Case Management da Francescato organiza o cuidado em torno da pessoa acompanhada, com
            atenção à sua funcionalidade e autonomia.
          </p>
          <ul className="francescato-home-metodo">
            <li>
              <ClipboardCheck size={20} aria-hidden="true" /> Planejamento
            </li>
            <li>
              <Users size={20} aria-hidden="true" /> Coordenação
            </li>
            <li>
              <ChartNoAxesCombined size={20} aria-hidden="true" /> Monitoramento
            </li>
          </ul>
          {aoAbrirComoFunciona ? (
            <button type="button" className="francescato-link" onClick={aoAbrirComoFunciona}>
              Como funciona <ArrowRight size={16} aria-hidden="true" />
            </button>
          ) : null}
        </section>
        <section className="francescato-painel" aria-labelledby="home-rede">
          <header className="francescato-painel-cabecalho">
            <Subtitulo id="home-rede">
              <Users size={22} aria-hidden="true" /> Rede de cuidado
            </Subtitulo>
          </header>
          <p>
            A rede reúne as pessoas que participam do cuidado em cada caso. Os participantes e seus
            papéis são registrados na ficha.
          </p>
        </section>
      </div>
      {(pagina?.status === 'fulfilled' && pagina.value.itens.some(({ sinal }) => sinal)) ||
      (pendencias?.status === 'fulfilled' && pendencias.value.itens.length > 0) ? (
        <p className="francescato-escopo">{avisoSinalOperacional}</p>
      ) : null}
    </section>
  );
}
