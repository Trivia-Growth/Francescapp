import {
  ArrowRight,
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  FileText,
  Folder,
  Plus,
} from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { FiltrosCarteira, PacienteLista } from '../packages/contracts/src/cadastro.js';
import { avisoSinalOperacional } from '../packages/contracts/src/pendencia.js';
import { exigeNovoAcesso, mensagemFalha } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { hashFicha, iniciais } from './ficha-paciente.js';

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
  | { estado: 'erro'; aoTentarNovamente?: () => void }
  | { estado: 'pronta'; periodo: string; compromissos: readonly CompromissoDoPainel[] };

export type PropsPainelAgenda = {
  leitura: AgendaEditorial;
  /** A integração fornece o destino somente depois de confirmar a audiência. */
  aoAbrir?: () => void;
  nivelTitulo?: 2 | 3;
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

export function PainelAgendaEditorial({ leitura, aoAbrir, nivelTitulo = 2 }: PropsPainelAgenda) {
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
      {leitura.estado === 'carregando' ? <output>Carregando compromissos…</output> : null}
      {leitura.estado === 'erro' ? (
        <FalhaDeLeitura titulo="A agenda está indisponível." repetir={leitura.aoTentarNovamente} />
      ) : null}
      {leitura.estado === 'pronta' ? (
        <>
          <p className="francescato-escopo">{leitura.periodo}</p>
          {itens.length ? (
            <ul className="francescato-compromissos">
              {itens.map((item) => (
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
    <>
      <p className="francescato-escopo">{avisoSinalOperacional}</p>
      <ul className="francescato-fila">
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
                  {paciente.sinal?.motivos.map((motivo) => (
                    <small key={motivo}>{motivo}</small>
                  ))}
                </span>
                <ChevronRight size={16} aria-hidden="true" />
              </a>
            </li>
          );
        })}
      </ul>
    </>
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
  descricao: string;
  aoAbrir: () => void;
  id?: string;
}) {
  return (
    <button id={id} className="francescato-atalho" type="button" onClick={aoAbrir}>
      <span className="francescato-icone">{icone}</span>
      <span>
        <strong>{titulo}</strong>
        <small>{descricao}</small>
      </span>
      <ArrowRight className="francescato-atalho-seta" size={18} aria-hidden="true" />
    </button>
  );
}

export type PropsHomeProfissional = {
  servico: ServicoHome;
  acessoPerdido: (erro: unknown) => void;
  nivelTitulo?: 1 | 2;
  /** Nome já confirmado da conta atual. */
  nome?: string;
  agenda?: PropsPainelAgenda;
  /** A integração só fornece comandos liberados e resolve o contexto da pessoa. */
  aoCadastrar?: () => void;
  aoAbrirTurno?: () => void;
  aoAbrirDocumentos?: () => void;
};

export function TelaHomeProfissional({
  servico,
  acessoPerdido,
  nivelTitulo = 1,
  nome,
  agenda,
  aoCadastrar,
  aoAbrirTurno,
  aoAbrirDocumentos,
}: PropsHomeProfissional) {
  const [pendencias, definirPendencias] = useState(() => leituraGuardada(servico, ABERTAS));
  const [pagina, definirPagina] = useState(() => leituraGuardada(servico));
  const [descartada, definirDescartada] = useState(false);
  const geracao = useRef({ pendencias: 0, pagina: 0 });
  const vigente = useRef({ servico, acessoPerdido });
  vigente.current = { servico, acessoPerdido };

  const carregar = useCallback(async (fonte: Fonte, reter = false) => {
    const numero = ++geracao.current[fonte];
    const definir = fonte === 'pendencias' ? definirPendencias : definirPagina;
    if (!reter) definir(null);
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
    }
  }, []);

  useEffect(() => {
    void carregar('pendencias', true);
    void carregar('pagina', true);
    return () => {
      geracao.current.pendencias++;
      geracao.current.pagina++;
    };
  }, [carregar]);

  if (descartada) return null;
  const Titulo = nivelTitulo === 1 ? 'h1' : 'h2';
  const nomeConfirmado = nome?.trim();
  const Subtitulo = nivelTitulo === 1 ? 'h2' : 'h3';
  const semAcordo =
    pagina?.status === 'fulfilled'
      ? pagina.value.itens.filter((item) => item.sinal?.estado === 'informacao_insuficiente')
      : [];

  return (
    <section className="francescato-tela francescato-home" aria-labelledby="home-saudacao">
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
          <p>Acompanhe os casos e saiba o que precisa de atenção.</p>
        </div>
      </header>
      <nav className="francescato-atalhos" aria-label="Atalhos do seu dia">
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
          <Atalho
            icone={<Plus size={23} aria-hidden="true" />}
            titulo="Novo caso"
            descricao="Cadastrar pessoa"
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
        {aoAbrirTurno ? (
          <Atalho
            icone={<ClipboardCheck size={23} aria-hidden="true" />}
            titulo="Abrir meu turno"
            descricao="Selecionar um caso"
            aoAbrir={aoAbrirTurno}
          />
        ) : null}
        {aoAbrirDocumentos ? (
          <Atalho
            icone={<FileText size={23} aria-hidden="true" />}
            id="home-atalho-documentos"
            titulo="Consultar documentos"
            descricao="Selecionar um caso"
            aoAbrir={aoAbrirDocumentos}
          />
        ) : null}
      </nav>
      <div className="francescato-home-trabalho" data-tem-agenda={agenda ? '' : undefined}>
        <section className="francescato-painel francescato-home-fila" aria-labelledby="home-fila">
          <header className="francescato-painel-cabecalho">
            <Subtitulo id="home-fila">
              <Folder size={22} aria-hidden="true" /> Casos que precisam de atenção
            </Subtitulo>
            <a className="francescato-link" href="#carteira">
              Ver casos <ArrowRight size={16} aria-hidden="true" />
            </a>
          </header>
          {pendencias === null ? <output>Carregando a fila de pendências…</output> : null}
          {pendencias?.status === 'rejected' ? (
            <FalhaDeLeitura
              titulo="A fila de pendências está indisponível."
              texto={mensagemFalha(pendencias.reason)}
              repetir={() => void carregar('pendencias')}
            />
          ) : null}
          {pendencias?.status === 'fulfilled' &&
            (pendencias.value.itens.length > 0 ? (
              <>
                {pendencias.value.proximo_cursor !== null ? (
                  <p className="francescato-escopo">
                    Primeira página da fila de pendências abertas.
                  </p>
                ) : null}
                <Fila pacientes={pendencias.value.itens} />
              </>
            ) : (
              <p>Nenhum caso com pendência aberta na página consultada.</p>
            ))}
        </section>
        {agenda ? (
          <PainelAgendaEditorial {...agenda} nivelTitulo={nivelTitulo === 1 ? 2 : 3} />
        ) : null}
      </div>
      <section className="francescato-destaques" aria-labelledby="home-destaques">
        <header>
          <Subtitulo id="home-destaques">Destaques</Subtitulo>
          <p>Recortes consultados</p>
        </header>
        <dl className="francescato-indicadores francescato-painel">
          <div>
            <dt>Casos com pendências abertas</dt>
            <dd>
              {pendencias?.status === 'fulfilled' ? (
                <strong>{pendencias.value.itens.length}</strong>
              ) : (
                <span>{pendencias ? 'Indisponível' : 'Carregando…'}</span>
              )}
              <small>Página da consulta de pendências abertas</small>
            </dd>
          </div>
          <div>
            <dt>Pessoas acompanhadas</dt>
            <dd>
              {pagina?.status === 'fulfilled' ? (
                <strong>{pagina.value.itens.length}</strong>
              ) : (
                <span>{pagina ? 'Indisponível' : 'Carregando…'}</span>
              )}
              <small>Página da consulta sem filtros</small>
              {pagina?.status === 'rejected' ? (
                <FalhaDeLeitura
                  titulo="Falha ao consultar pessoas."
                  texto={mensagemFalha(pagina.reason)}
                  repetir={() => void carregar('pagina')}
                />
              ) : null}
            </dd>
          </div>
        </dl>
      </section>
      {semAcordo.length ? (
        <section
          className="francescato-painel"
          aria-labelledby="home-sem-acordo"
          data-bloco="Esperando combinar"
        >
          <header className="francescato-painel-cabecalho">
            <Subtitulo id="home-sem-acordo">Esperando combinar</Subtitulo>
          </header>
          <p className="francescato-escopo">
            Casos sem periodicidade acordada encontrados na página da consulta sem filtros.
          </p>
          <Fila pacientes={semAcordo} />
        </section>
      ) : null}
    </section>
  );
}
