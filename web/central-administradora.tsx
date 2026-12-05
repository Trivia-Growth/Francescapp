import {
  ArrowRight,
  BellRing,
  CalendarClock,
  CalendarDays,
  ClipboardList,
  Folder,
  Layers3,
  MessageSquareReply,
  Plus,
  SlidersHorizontal,
  TriangleAlert,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  type AtencaoOperacao,
  type CasoAtencao,
  type ConsultaAtencao,
  type IndicadoresOperacao,
  rotulosMotivoAtencao,
  secaoMotivoAtencao,
} from '../packages/contracts/src/central-operacao.js';
import { rotulosSituacao } from './acompanhamento-caso.js';
import { exigeNovoAcesso, mensagemFalha } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { hashFicha, iniciais } from './ficha-paciente.js';
import { rotulosEtapa } from './linhas-carteira.js';
import './estilos/central-administradora.css';

/** J3 (FR-100, FR-101): primeira tela da Administradora. Em cima, os casos que pedem atenção;
 * abaixo, só indicadores de operação, sem nenhum valor financeiro. Cada bloco carrega, falha e
 * tenta de novo sozinho. */

export type ServicoCentral = {
  atencao(consulta: ConsultaAtencao, sinal: AbortSignal): Promise<AtencaoOperacao>;
  indicadores(sinal: AbortSignal): Promise<IndicadoresOperacao>;
};

export type PropsCentralAdministradora = {
  central: ServicoCentral;
  acessoPerdido: (erro: unknown) => void;
  nivelTitulo?: 1 | 2;
  nome?: string;
  aoCadastrar?: () => void;
  agenda?: { aoAbrir?: () => void };
  /** FR-114: a linha do Case Manager abre a carteira filtrada pelo responsável. */
  aoAbrirCarteiraResponsavel?: (responsavelId: string) => void;
  /** Na abertura da casca, resumo e avisos têm prioridade: as leituras esperam a liberação. */
  liberarRecortes?: boolean;
};

type Bloco<T> =
  | { estado: 'carregando' }
  | { estado: 'erro'; erro: unknown }
  | { estado: 'pronto'; dados: T };

const PAGINA = 8;
export const avisoAtencao =
  'Regra operacional combinada pela coordenação. Não é avaliação clínica nem indica ausência de risco.';

const hojeSaoPaulo = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

/** "há 8 dias" a partir da data civil do motivo, no fuso da operação. */
export function tempoDesde(desde: string | null, hoje = hojeSaoPaulo()): string {
  if (desde === null) return 'sem registro anterior';
  const dias = Math.round((Date.parse(hoje) - Date.parse(desde)) / 86_400_000);
  if (!Number.isFinite(dias) || dias < 0) return `desde ${desde}`;
  if (dias === 0) return 'hoje';
  if (dias === 1) return 'há 1 dia';
  return `há ${dias} dias`;
}

const dataCurta = (data: string) => {
  const [ano, mes, dia] = data.split('-');
  return `${dia}/${mes}/${ano}`;
};

function Falha({ titulo, erro, repetir }: { titulo: string; erro: unknown; repetir: () => void }) {
  return (
    <div className="francescato-estado">
      <p role="alert">
        <strong>{titulo}</strong> {mensagemFalha(erro)}
      </p>
      <Botao peso="secundario" aoAtivar={repetir}>
        Tentar novamente
      </Botao>
    </div>
  );
}

function CasoEmAtencao({ caso }: { caso: CasoAtencao }) {
  return (
    <li className="central-caso">
      <span className="francescato-avatar" aria-hidden="true">
        {iniciais(caso.paciente_nome)}
      </span>
      <div>
        <strong>{caso.paciente_nome}</strong>
        <ul className="central-motivos" aria-label={`Motivos de atenção de ${caso.paciente_nome}`}>
          {caso.motivos.map(({ motivo, desde }) => (
            <li key={motivo}>
              <a
                href={hashFicha(caso.paciente_id, secaoMotivoAtencao[motivo])}
                data-paciente-id={caso.paciente_id}
                data-motivo={motivo}
              >
                <span>{rotulosMotivoAtencao[motivo]}</span>
                <small title={desde ? dataCurta(desde) : undefined}>{tempoDesde(desde)}</small>
                <span className="sr-only"> — abrir no caso de {caso.paciente_nome}</span>
                <ArrowRight size={14} aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
      </div>
    </li>
  );
}

function PainelAtencao({
  leitura,
  maisCasos,
  carregandoMais,
  falhaMais,
  aoCarregarMais,
  aoRepetir,
  Titulo,
}: {
  leitura: Bloco<AtencaoOperacao>;
  maisCasos: readonly CasoAtencao[];
  carregandoMais: boolean;
  falhaMais: unknown;
  aoCarregarMais: () => void;
  aoRepetir: () => void;
  Titulo: 'h2' | 'h3';
}) {
  const titulo = useRef<HTMLHeadingElement>(null);
  const dados = leitura.estado === 'pronto' ? leitura.dados : null;
  const casos = dados ? [...dados.casos, ...maisCasos] : [];
  return (
    <section className="francescato-painel central-atencao" aria-labelledby="central-atencao">
      <header className="francescato-painel-cabecalho">
        <Titulo id="central-atencao" tabIndex={-1} ref={titulo}>
          <BellRing size={22} aria-hidden="true" /> Pedem atenção
          {dados ? (
            <span className="central-contagem">
              {dados.total}
              <span className="sr-only"> {dados.total === 1 ? 'caso' : 'casos'}</span>
            </span>
          ) : null}
        </Titulo>
        <a className="francescato-link" href="#administracao/configuracao">
          <SlidersHorizontal size={16} aria-hidden="true" /> Ajustar regra
        </a>
      </header>
      {dados ? (
        <p className="francescato-escopo">
          Pendência vencida, família aguardando retorno ou nenhum registro da equipe há mais de{' '}
          {dados.dias_sem_registro} dias.
        </p>
      ) : null}
      {leitura.estado === 'carregando' ? (
        <output>Carregando os casos que pedem atenção…</output>
      ) : null}
      {leitura.estado === 'erro' ? (
        <Falha
          titulo="Não foi possível consultar os casos que pedem atenção."
          erro={leitura.erro}
          repetir={() => {
            titulo.current?.focus();
            aoRepetir();
          }}
        />
      ) : null}
      {dados ? (
        casos.length ? (
          <>
            <ul className="central-casos">
              {casos.map((caso) => (
                <CasoEmAtencao key={caso.paciente_id} caso={caso} />
              ))}
            </ul>
            {casos.length < dados.total ? (
              <div className="central-mais">
                <p className="francescato-escopo">
                  Exibindo {casos.length} de {dados.total} casos.
                </p>
                {falhaMais ? (
                  <p role="alert">
                    Não foi possível carregar mais casos. {mensagemFalha(falhaMais)}
                  </p>
                ) : null}
                <Botao peso="secundario" aoAtivar={aoCarregarMais} disabled={carregandoMais}>
                  {carregandoMais ? 'Carregando…' : 'Ver mais casos'}
                </Botao>
              </div>
            ) : null}
            <p className="francescato-escopo central-aviso">{avisoAtencao}</p>
          </>
        ) : (
          <div className="central-vazio">
            <p>
              <strong>Nenhum caso pede atenção agora.</strong>
            </p>
            <p className="francescato-escopo">{avisoAtencao}</p>
          </div>
        )
      ) : null}
    </section>
  );
}

/** Mediana de horas como texto curto: horas até 48 h, dias depois. */
export function duracao(horas: number): string {
  if (horas < 1) return 'menos de 1 h';
  if (horas < 48) return `${Math.round(horas)} h`;
  const dias = Math.round(horas / 24);
  return `${dias} dias`;
}

function CargaPorResponsavel({
  equipe,
  aoAbrirCarteiraResponsavel,
  Titulo,
}: {
  Titulo: 'h3' | 'h4';
  equipe: IndicadoresOperacao['equipe'];
  aoAbrirCarteiraResponsavel: ((id: string) => void) | undefined;
}) {
  return (
    <section className="francescato-painel central-carga" aria-labelledby="central-carga">
      <header className="francescato-painel-cabecalho">
        <Titulo id="central-carga">
          <Users size={20} aria-hidden="true" /> Carga por Case Manager
        </Titulo>
      </header>
      {equipe.responsaveis.length ? (
        <table className="central-carga-tabela" aria-labelledby="central-carga">
          <thead>
            <tr>
              <th scope="col">Case Manager</th>
              <th scope="col">Casos</th>
              <th scope="col">Em atenção</th>
              <th scope="col">Pendência vencida</th>
            </tr>
          </thead>
          <tbody>
            {equipe.responsaveis.map((linha) => {
              const nomeResponsavel = linha.nome ?? 'Nome indisponível';
              return (
                <tr key={linha.responsavel_id} data-atencao={linha.em_atencao > 0 ? '' : undefined}>
                  <th scope="row">
                    {aoAbrirCarteiraResponsavel ? (
                      <button
                        type="button"
                        className="francescato-link"
                        onClick={() => aoAbrirCarteiraResponsavel(linha.responsavel_id)}
                      >
                        <span className="sr-only">Ver casos de </span>
                        {nomeResponsavel}
                        <ArrowRight size={14} aria-hidden="true" />
                      </button>
                    ) : (
                      nomeResponsavel
                    )}
                  </th>
                  <td>{linha.casos}</td>
                  <td>{linha.em_atencao}</td>
                  <td>{linha.com_pendencia_vencida}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p>Nenhum caso ativo tem Case Manager responsável.</p>
      )}
      {equipe.casos_sem_responsavel ? (
        <p className="francescato-escopo">
          {equipe.casos_sem_responsavel}{' '}
          {equipe.casos_sem_responsavel === 1 ? 'caso ativo sem' : 'casos ativos sem'} Case Manager
          responsável.
        </p>
      ) : null}
    </section>
  );
}

function PainelOperacao({
  leitura,
  aoRepetir,
  Titulo,
  aoAbrirCarteiraResponsavel,
}: {
  leitura: Bloco<IndicadoresOperacao>;
  aoRepetir: () => void;
  Titulo: 'h2' | 'h3';
  aoAbrirCarteiraResponsavel: ((id: string) => void) | undefined;
}) {
  const titulo = useRef<HTMLHeadingElement>(null);
  const dados = leitura.estado === 'pronto' ? leitura.dados : null;
  const situacoes = dados
    ? (Object.keys(rotulosSituacao) as (keyof typeof rotulosSituacao)[])
        .filter((s) => dados.casos.por_situacao[s])
        .map((s) => `${rotulosSituacao[s]} ${dados.casos.por_situacao[s]}`)
    : [];
  if (dados?.casos.sem_situacao) situacoes.push(`A completar ${dados.casos.sem_situacao}`);
  const etapas = dados?.casos.por_etapa
    ? (Object.keys(rotulosEtapa) as (keyof typeof rotulosEtapa)[]).map((etapa) => ({
        etapa,
        quantidade: dados.casos.por_etapa?.[etapa] ?? 0,
      }))
    : null;
  const maiorEtapa = etapas ? Math.max(1, ...etapas.map((e) => e.quantidade)) : 1;
  const Detalhe = Titulo === 'h2' ? 'h3' : 'h4';
  return (
    <section className="central-operacao" aria-labelledby="central-operacao">
      <header className="francescato-painel-cabecalho">
        <Titulo id="central-operacao" tabIndex={-1} ref={titulo}>
          <Layers3 size={22} aria-hidden="true" /> Operação hoje
        </Titulo>
        {dados ? <p className="francescato-escopo">{dataCurta(dados.data)}</p> : null}
      </header>
      {leitura.estado === 'carregando' ? (
        <output>Carregando os indicadores de operação…</output>
      ) : null}
      {leitura.estado === 'erro' ? (
        <Falha
          titulo="Os indicadores de operação estão indisponíveis."
          erro={leitura.erro}
          repetir={() => {
            titulo.current?.focus();
            aoRepetir();
          }}
        />
      ) : null}
      {dados ? (
        <dl className="francescato-indicadores central-indicadores">
          <div>
            <Users size={22} aria-hidden="true" />
            <dt>Casos cadastrados</dt>
            <dd>
              <strong>{dados.casos.total}</strong>
              {situacoes.length ? <small>{situacoes.join(' · ')}</small> : null}
            </dd>
          </div>
          <div>
            <CalendarDays size={22} aria-hidden="true" />
            <dt>Turnos previstos hoje</dt>
            <dd>
              <strong>{dados.turnos.previstos_hoje}</strong>
              <small>
                {dados.turnos.em_andamento} em andamento · {dados.turnos.encerrados_hoje}{' '}
                {dados.turnos.encerrados_hoje === 1 ? 'encerrado' : 'encerrados'}
              </small>
            </dd>
          </div>
          <div data-alerta={dados.turnos.nao_encerrados > 0 ? '' : undefined}>
            {dados.turnos.nao_encerrados > 0 ? (
              <TriangleAlert size={22} aria-hidden="true" />
            ) : (
              <CalendarClock size={22} aria-hidden="true" />
            )}
            <dt>Turnos não encerrados</dt>
            <dd>
              <strong>{dados.turnos.nao_encerrados}</strong>
              <small>Abertos há mais de 24 h</small>
            </dd>
          </div>
          <div data-alerta={dados.retorno_familia.aguardando > 0 ? '' : undefined}>
            <MessageSquareReply size={22} aria-hidden="true" />
            <dt>Relatos aguardando retorno</dt>
            <dd>
              <strong>{dados.retorno_familia.aguardando}</strong>
              <small>
                {dados.retorno_familia.mais_antigo
                  ? `Mais antigo ${tempoDesde(dados.retorno_familia.mais_antigo)}`
                  : 'Nenhum relato aguardando'}
                {' · '}
                {dados.retorno_familia.mediana_horas_30d === null
                  ? 'sem retornos em 30 dias'
                  : `mediana de ${duracao(dados.retorno_familia.mediana_horas_30d)} em 30 dias`}
              </small>
            </dd>
          </div>
        </dl>
      ) : null}
      {dados ? (
        <div className="central-detalhes" data-com-etapas={etapas ? '' : undefined}>
          {etapas ? (
            <section className="francescato-painel central-etapas" aria-labelledby="central-etapas">
              <Detalhe id="central-etapas">
                <ClipboardList size={20} aria-hidden="true" /> Casos por etapa
              </Detalhe>
              <ul>
                {etapas.map(({ etapa, quantidade }) => (
                  <li key={etapa}>
                    <span>{rotulosEtapa[etapa]}</span>
                    <span className="central-trilho" aria-hidden="true">
                      <span
                        className="central-barra"
                        style={{ inlineSize: `${(quantidade / maiorEtapa) * 100}%` }}
                      />
                    </span>
                    <strong>{quantidade}</strong>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <CargaPorResponsavel
            Titulo={Detalhe}
            equipe={dados.equipe}
            aoAbrirCarteiraResponsavel={aoAbrirCarteiraResponsavel}
          />
        </div>
      ) : null}
    </section>
  );
}

export function TelaCentralAdministradora({
  central,
  acessoPerdido,
  nivelTitulo = 1,
  nome,
  aoCadastrar,
  agenda,
  liberarRecortes = true,
  aoAbrirCarteiraResponsavel,
}: PropsCentralAdministradora) {
  const [atencao, definirAtencao] = useState<Bloco<AtencaoOperacao>>({ estado: 'carregando' });
  const [indicadores, definirIndicadores] = useState<Bloco<IndicadoresOperacao>>({
    estado: 'carregando',
  });
  const [mais, definirMais] = useState<{
    casos: CasoAtencao[];
    cursor: string | null;
    carregando: boolean;
    falha: unknown;
  }>({ casos: [], cursor: null, carregando: false, falha: null });
  const [descartada, definirDescartada] = useState(false);
  const controles = useRef(new Set<AbortController>());
  const vigente = useRef({ central, acessoPerdido });
  vigente.current = { central, acessoPerdido };

  const ler = useCallback(
    async <T,>(pedir: (sinal: AbortSignal) => Promise<T>, aoFalhar: (erro: unknown) => void) => {
      const controle = new AbortController();
      controles.current.add(controle);
      try {
        return await pedir(controle.signal);
      } catch (erro) {
        if (controle.signal.aborted) return undefined;
        if (exigeNovoAcesso(erro)) {
          for (const c of controles.current) c.abort();
          flushSync(() => definirDescartada(true));
          vigente.current.acessoPerdido(erro);
        } else aoFalhar(erro);
        return undefined;
      } finally {
        controles.current.delete(controle);
      }
    },
    [],
  );

  const carregarAtencao = useCallback(async () => {
    definirAtencao({ estado: 'carregando' });
    definirMais({ casos: [], cursor: null, carregando: false, falha: null });
    const dados = await ler(
      (sinal) => vigente.current.central.atencao({ limite: String(PAGINA) }, sinal),
      (erro) => definirAtencao({ estado: 'erro', erro }),
    );
    if (dados) {
      definirAtencao({ estado: 'pronto', dados });
      definirMais({ casos: [], cursor: dados.proximo_cursor, carregando: false, falha: null });
    }
  }, [ler]);

  const carregarIndicadores = useCallback(async () => {
    definirIndicadores({ estado: 'carregando' });
    const dados = await ler(
      (sinal) => vigente.current.central.indicadores(sinal),
      (erro) => definirIndicadores({ estado: 'erro', erro }),
    );
    if (dados) definirIndicadores({ estado: 'pronto', dados });
  }, [ler]);

  const carregarMais = async () => {
    const cursor = mais.cursor;
    if (!cursor || mais.carregando) return;
    definirMais((atual) => ({ ...atual, carregando: true, falha: null }));
    const dados = await ler(
      (sinal) => vigente.current.central.atencao({ limite: String(PAGINA), cursor }, sinal),
      (falha) => definirMais((atual) => ({ ...atual, carregando: false, falha })),
    );
    if (dados)
      definirMais((atual) => ({
        casos: [
          ...atual.casos,
          ...dados.casos.filter((c) => !atual.casos.some((a) => a.paciente_id === c.paciente_id)),
        ],
        cursor: dados.proximo_cursor,
        carregando: false,
        falha: null,
      }));
  };

  useEffect(() => {
    if (!liberarRecortes) return;
    void carregarAtencao();
    void carregarIndicadores();
    const ativos = controles.current;
    return () => {
      for (const c of ativos) c.abort();
    };
  }, [carregarAtencao, carregarIndicadores, liberarRecortes]);

  if (descartada) return null;
  const Titulo = nivelTitulo === 1 ? 'h1' : 'h2';
  const Subtitulo = nivelTitulo === 1 ? 'h2' : 'h3';
  const nomeConfirmado = nome?.trim();

  return (
    <section
      className="francescato-tela francescato-home central-administradora"
      aria-labelledby="home-saudacao"
    >
      <header className="francescato-hero">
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
          <p>Comece pelos casos que pedem atenção e acompanhe a operação do dia.</p>
        </div>
      </header>
      <nav className="francescato-atalhos" aria-label="Atalhos da Central">
        <a className="francescato-atalho francescato-atalho-principal" href="#carteira">
          <span className="francescato-icone">
            <Folder size={25} aria-hidden="true" />
          </span>
          <span>
            <strong>Abrir casos</strong>
            <small>Pessoas acompanhadas</small>
          </span>
          <ArrowRight className="francescato-atalho-seta" size={18} aria-hidden="true" />
        </a>
        {aoCadastrar ? (
          <button className="francescato-atalho" type="button" onClick={aoCadastrar}>
            <span className="francescato-icone">
              <Plus size={23} aria-hidden="true" />
            </span>
            <span>
              <strong>Novo caso</strong>
              <small>Cadastrar pessoa</small>
            </span>
            <ArrowRight className="francescato-atalho-seta" size={18} aria-hidden="true" />
          </button>
        ) : null}
        {agenda?.aoAbrir ? (
          <button className="francescato-atalho" type="button" onClick={agenda.aoAbrir}>
            <span className="francescato-icone">
              <CalendarDays size={23} aria-hidden="true" />
            </span>
            <span>
              <strong>Abrir agenda</strong>
              <small>Consultar compromissos</small>
            </span>
            <ArrowRight className="francescato-atalho-seta" size={18} aria-hidden="true" />
          </button>
        ) : null}
      </nav>
      <PainelAtencao
        leitura={atencao}
        maisCasos={mais.casos}
        carregandoMais={mais.carregando}
        falhaMais={mais.falha}
        aoCarregarMais={() => void carregarMais()}
        aoRepetir={() => void carregarAtencao()}
        Titulo={Subtitulo}
      />
      <PainelOperacao
        leitura={indicadores}
        aoRepetir={() => void carregarIndicadores()}
        Titulo={Subtitulo}
        aoAbrirCarteiraResponsavel={aoAbrirCarteiraResponsavel}
      />
    </section>
  );
}
