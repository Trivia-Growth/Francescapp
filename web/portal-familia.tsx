import { DicaContextual } from './componentes/ui/dica-contextual.js';
import {
  ArrowDown,
  ArrowRight,
  BookOpen,
  CalendarDays,
  MessageSquareText,
  Clock3,
  ClipboardList,
  FileText,
  Layers,
  NotebookPen,
  Users,
} from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Objetivo } from '../packages/contracts/src/plano-cuidado.js';
import type {
  AcompanhamentoFamilia,
  FeedPortalFamilia,
  UltimoTurnoCompartilhado,
} from '../packages/contracts/src/portal-familia.js';
import {
  compararInstantes,
  CompromissosFamilia,
  EtiquetasFamilia,
  FotoPublicada,
  Instante,
  MensagensFamilia,
} from './acompanhamento-familia.js';
import { FalhaApi } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { hashFicha, type PontosPortalFamiliar } from './ficha-paciente.js';
import './estilos/portal-familia.css';
import { AvisosFamilia, type AcessoAvisosFamilia } from './avisos-familia.js';
import { SecaoRedeFamilia, type AcessoRedeFamilia } from './rede-familia.js';

import { estadoParaFamilia } from './marcos-familia.js';
import { rotuloExibicao } from './rotulo-exibicao.js';

type Publicacao = FeedPortalFamilia['itens'][number];

const publicacoes = {
  orientacao: { rotulo: 'Orientação compartilhada', secao: 'orientacoes', Icone: BookOpen },
  documento: { rotulo: 'Documento disponível', secao: 'documentos', Icone: FileText },
  diario: { rotulo: 'Registro compartilhado no Diário', secao: 'diario', Icone: NotebookPen },
} as const;

const atalhos = [
  { rotulo: 'Contar como foi o dia', secao: 'diario', Icone: NotebookPen },
  { rotulo: 'Documentos', secao: 'documentos', Icone: FileText },
  { rotulo: 'Orientações', secao: 'orientacoes', Icone: BookOpen },
  { rotulo: 'Relatórios do cuidado', secao: 'relatorios-turno', Icone: ClipboardList },
] as const;

// Mesma ordem das pranchas R6/R7: ação principal, Documentos, Agenda e Pedir retorno.
const atalhosAcompanhamento = [
  ...atalhos.slice(0, 2),
  { rotulo: 'Agenda', secao: 'agenda-familiar', Icone: CalendarDays },
  { rotulo: 'Pedir retorno', secao: 'falar-com-equipe', Icone: MessageSquareText },
] as const;

const zona = 'America/Sao_Paulo';
const dia = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: zona });
const diaRevisao = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'UTC' });
const hojeCivil = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: zona });
const chaveItem = ({ tipo, id }: Publicacao) => `${tipo}:${id}`;

function aplicarVisto(itens: Publicacao[], corte: string | undefined): Publicacao[] {
  if (!corte) return itens;
  return itens.map((item) =>
    item.novo && compararInstantes(item.publicado_em, corte) <= 0 ? { ...item, novo: false } : item,
  );
}

type Regiao<T> = { fase: 'lendo' | 'erro' | 'negada' } | { fase: 'pronta'; dados: T };

type ObjetivosPortalFamilia = {
  itens: ({ id: string } & Pick<Objetivo, 'descricao' | 'estado' | 'dataRevisao'>)[];
  mais: boolean;
};

export type AcessoPortalFamilia = {
  avisos?: AcessoAvisosFamilia;
  /** Item 27: rede publicada para a família (ecomapa). */
  rede?: AcessoRedeFamilia;
  consultarAcompanhamento: (sinal: AbortSignal) => Promise<AcompanhamentoFamilia>;
  consultarUltimoTurno: (sinal: AbortSignal) => Promise<UltimoTurnoCompartilhado>;
  consultarFeed: (sinal: AbortSignal, cursor?: string) => Promise<FeedPortalFamilia>;
  consultarPlano: (sinal: AbortSignal) => Promise<ObjetivosPortalFamilia>;
  marcarVisto: (corte: string, sinal: AbortSignal) => Promise<{ visto_ate: string }>;
  aoPerderAcesso: (erro: unknown) => void;
  confirmarEscopo: (erro: unknown, sinal: AbortSignal) => Promise<void>;
  aoDesativar: () => void;
  aoNegarPlano: () => void;
  /** Intenção da Ficha atual. Sobrevive à remontagem da seção no mesmo caso. */
  marca: { corte: string | undefined };
};

type Props = {
  pacienteId: string;
  acesso: AcessoPortalFamilia;
  legado: ReactNode;
  /** 2C-1: cartão do nome de preferência. Some sozinho com a edição desligada (404). */
  edicaoCadastro?: ReactNode;
  cadastroRelato?: ReactNode;
  pedidosAcesso?: ReactNode;
  circulo?: ReactNode;
  secoes: readonly string[];
  pontos: PontosPortalFamiliar | undefined;
};

function erroHttp(erro: unknown, status: number): boolean {
  return erro instanceof FalhaApi && erro.status === status;
}

function LinkPortal({
  pacienteId,
  secao,
  className,
  children,
}: {
  pacienteId: string;
  secao: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a href={hashFicha(pacienteId, secao)} className={className} data-atalho-do-portal>
      {children}
    </a>
  );
}

function Tentar({
  children,
  aoAtivar,
  titulo,
}: {
  children: ReactNode;
  aoAtivar: () => void;
  titulo: { current: HTMLHeadingElement | null };
}) {
  const botao = useRef<HTMLButtonElement>(null);
  return (
    <Botao
      ref={botao}
      className="justify-self-start"
      peso="secundario"
      aoAtivar={() => {
        if (document.activeElement === botao.current)
          titulo.current?.focus({ preventScroll: true });
        aoAtivar();
      }}
    >
      {children}
    </Botao>
  );
}

export function PortalFamilia({
  pacienteId,
  acesso,
  legado,
  edicaoCadastro,
  cadastroRelato,
  pedidosAcesso,
  circulo,
  secoes,
  pontos,
}: Props) {
  const [feed, definirFeed] = useState<Regiao<FeedPortalFamilia> | { fase: 'legado' }>({
    fase: 'lendo',
  });
  const [acompanhamento, definirAcompanhamento] = useState<Regiao<AcompanhamentoFamilia>>({
    fase: 'lendo',
  });
  const [turno, definirTurno] = useState<Regiao<UltimoTurnoCompartilhado>>({ fase: 'lendo' });
  const [relerAcompanhamento, definirRelerAcompanhamento] = useState(0);
  const [relerTurno, definirRelerTurno] = useState(0);
  const tituloAgenda = useRef<HTMLHeadingElement>(null);
  const tituloTurno = useRef<HTMLHeadingElement>(null);
  const [plano, definirPlano] = useState<Regiao<ObjetivosPortalFamilia>>({ fase: 'lendo' });
  const [escopoIncerto, definirEscopoIncerto] = useState(false);
  const [relerFeed, definirRelerFeed] = useState(0);
  const [relerPlano, definirRelerPlano] = useState(0);
  const [pagina, definirPagina] = useState<'lendo' | 'erro' | 'reiniciar' | 'fim'>();
  const [marca, definirMarca] = useState<'lendo' | 'erro' | 'pronta' | 'recusada'>();
  const tituloFeed = useRef<HTMLHeadingElement>(null);
  const tituloPlano = useRef<HTMLHeadingElement>(null);
  const controlePagina = useRef<HTMLButtonElement>(null);
  const planoPermitido = secoes.includes('plano');
  const paginacao = useRef<AbortController | null>(null);
  const marcacao = useRef<AbortController | null>(null);
  const vistoConfirmado = useRef<string | undefined>(undefined);
  const planoAtivo = useRef<AbortController | null>(null);
  const motivoDeReconfirmacao = useRef<{ erro: unknown } | undefined>(undefined);

  useEffect(() => {
    return () => {
      paginacao.current?.abort();
      marcacao.current?.abort();
    };
  }, []);

  function negarPortal(erro: unknown) {
    planoAtivo.current?.abort();
    paginacao.current?.abort();
    marcacao.current?.abort();
    definirPlano({ fase: 'negada' });
    definirFeed({ fase: 'negada' });
    acesso.marca.corte = undefined;
    acesso.aoPerderAcesso(erro);
  }

  function usarLegado() {
    planoAtivo.current?.abort();
    paginacao.current?.abort();
    marcacao.current?.abort();
    acesso.marca.corte = undefined;
    definirPlano({ fase: 'negada' });
    acesso.aoDesativar();
    definirFeed({ fase: 'legado' });
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: a tentativa é o gatilho, as portas têm escopo fixo durante a montagem da Ficha.
  useEffect(() => {
    const controle = new AbortController();
    const { signal } = controle;
    definirFeed({ fase: 'lendo' });
    definirPagina(undefined);
    void acesso.consultarFeed(signal).then(
      (dados) => {
        if (!signal.aborted)
          definirFeed({
            fase: 'pronta',
            dados: { ...dados, itens: aplicarVisto(dados.itens, vistoConfirmado.current) },
          });
      },
      (erro: unknown) => {
        if (signal.aborted) return;
        if (erroHttp(erro, 404)) usarLegado();
        else if (erroHttp(erro, 401) || erroHttp(erro, 403)) negarPortal(erro);
        else definirFeed({ fase: 'erro' });
      },
    );
    return () => controle.abort();
  }, [acesso, relerFeed]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: o contador aciona uma nova leitura; as portas são estáveis para este caso.
  useEffect(() => {
    if (!planoPermitido) return;
    const controle = new AbortController();
    planoAtivo.current = controle;
    const { signal } = controle;
    definirPlano({ fase: 'lendo' });
    async function verificarEscopo(erro: unknown) {
      motivoDeReconfirmacao.current = { erro };
      definirEscopoIncerto(true);
      try {
        await acesso.confirmarEscopo(erro, signal);
        if (!signal.aborted) {
          motivoDeReconfirmacao.current = undefined;
          definirEscopoIncerto(false);
          definirPlano({ fase: 'negada' });
          if (erroHttp(erro, 403)) acesso.aoNegarPlano();
        }
      } catch (falha) {
        if (signal.aborted) return;
        if (erroHttp(falha, 401) || erroHttp(falha, 403)) negarPortal(falha);
        else definirPlano({ fase: 'erro' });
      }
    }
    void (async () => {
      if (motivoDeReconfirmacao.current) {
        await verificarEscopo(motivoDeReconfirmacao.current.erro);
        return;
      }
      try {
        const dados = await acesso.consultarPlano(signal);
        if (!signal.aborted) definirPlano({ fase: 'pronta', dados });
      } catch (erro) {
        if (signal.aborted) return;
        if (!erroHttp(erro, 401) && !erroHttp(erro, 403)) {
          definirPlano({ fase: 'erro' });
          return;
        }
        await verificarEscopo(erro);
      }
    })();
    return () => controle.abort();
  }, [acesso, planoPermitido, relerPlano]);

  const portalAtivo = feed.fase !== 'legado' && feed.fase !== 'negada';
  // biome-ignore lint/correctness/useExhaustiveDependencies: as tentativas são gatilhos de leitura para a Ficha atual.
  useEffect(() => {
    if (!portalAtivo) return;
    const controle = new AbortController();
    definirAcompanhamento({ fase: 'lendo' });
    void acesso.consultarAcompanhamento(controle.signal).then(
      (dados) => {
        if (!controle.signal.aborted) definirAcompanhamento({ fase: 'pronta', dados });
      },
      (erro: unknown) => {
        if (controle.signal.aborted) return;
        if (erroHttp(erro, 401) || erroHttp(erro, 403)) negarPortal(erro);
        else definirAcompanhamento({ fase: erroHttp(erro, 404) ? 'negada' : 'erro' });
      },
    );
    return () => controle.abort();
  }, [portalAtivo, acesso, relerAcompanhamento]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: as tentativas são gatilhos de leitura para a Ficha atual.
  useEffect(() => {
    if (!portalAtivo) return;
    const controle = new AbortController();
    definirTurno({ fase: 'lendo' });
    void acesso.consultarUltimoTurno(controle.signal).then(
      (dados) => {
        if (!controle.signal.aborted) definirTurno({ fase: 'pronta', dados });
      },
      (erro: unknown) => {
        if (controle.signal.aborted) return;
        // O relatório tem fundamento próprio. A recusa recolhe somente a prévia.
        definirTurno({
          fase: [401, 403, 404].some((status) => erroHttp(erro, status)) ? 'negada' : 'erro',
        });
      },
    );
    return () => controle.abort();
  }, [portalAtivo, acesso, relerTurno]);

  async function carregarMais() {
    if (feed.fase !== 'pronta' || !feed.dados.proximo_cursor || paginacao.current) return;
    const anterior = feed.dados;
    const cursor = feed.dados.proximo_cursor;
    const controle = new AbortController();
    paginacao.current = controle;
    definirPagina('lendo');
    const reiniciar = () => {
      if (document.activeElement === controlePagina.current)
        tituloFeed.current?.focus({ preventScroll: true });
      definirPagina('reiniciar');
    };
    try {
      const dados = await acesso.consultarFeed(controle.signal, cursor);
      if (controle.signal.aborted) return;
      if (dados.corte !== anterior.corte || dados.proximo_cursor === cursor) {
        reiniciar();
        return;
      }
      definirFeed((atual) => {
        if (atual.fase !== 'pronta' || atual.dados.corte !== anterior.corte) return atual;
        const chaves = new Set(atual.dados.itens.map(chaveItem));
        return {
          fase: 'pronta',
          dados: {
            ...atual.dados,
            itens: [
              ...atual.dados.itens,
              ...aplicarVisto(
                dados.itens.filter((item) => !chaves.has(chaveItem(item))),
                vistoConfirmado.current,
              ),
            ],
            proximo_cursor: dados.proximo_cursor,
          },
        };
      });
      definirPagina(dados.proximo_cursor ? undefined : 'fim');
    } catch (erro) {
      if (controle.signal.aborted) return;
      if (erroHttp(erro, 401) || erroHttp(erro, 403)) negarPortal(erro);
      else if (erroHttp(erro, 404)) usarLegado();
      else if (erroHttp(erro, 422)) reiniciar();
      else definirPagina('erro');
    } finally {
      paginacao.current = null;
    }
  }

  async function marcar() {
    if (feed.fase !== 'pronta' || marcacao.current || paginacao.current) return;
    const corte = acesso.marca.corte ?? feed.dados.corte;
    acesso.marca.corte = corte;
    const controle = new AbortController();
    marcacao.current = controle;
    definirMarca('lendo');
    try {
      const marcaConfirmada = await acesso.marcarVisto(corte, controle.signal);
      if (controle.signal.aborted) return;
      acesso.marca.corte = undefined;
      const visto = marcaConfirmada.visto_ate;
      vistoConfirmado.current = visto;
      // O GET que está na tela pode ter outro corte. A confirmação só alcança
      // publicações até a marca devolvida pelo servidor, inclusive nas próximas páginas.
      definirFeed((atual) =>
        atual.fase === 'pronta'
          ? {
              fase: 'pronta',
              dados: { ...atual.dados, itens: aplicarVisto(atual.dados.itens, visto) },
            }
          : atual,
      );
      definirMarca('pronta');
    } catch (erro) {
      if (controle.signal.aborted) return;
      if (
        erroHttp(erro, 401) ||
        erroHttp(erro, 403) ||
        (erro instanceof FalhaApi && erro.exigeReautenticacao)
      )
        negarPortal(erro);
      else if (erroHttp(erro, 404)) usarLegado();
      else if (erroHttp(erro, 422)) {
        acesso.marca.corte = undefined;
        definirMarca('recusada');
      } else definirMarca('erro');
    } finally {
      marcacao.current = null;
    }
  }

  if (feed.fase === 'legado') return legado;
  if (feed.fase === 'negada') return null;
  const lido = feed.fase === 'pronta' ? feed.dados : undefined;
  const objetivos = planoPermitido && plano.fase === 'pronta' ? plano.dados.itens : undefined;
  const novos = lido?.itens.some((item) => item.novo);
  const marcaPendente = acesso.marca.corte !== undefined;
  const permitePagina = pagina !== 'lendo' && marca !== 'lendo';
  const hoje = hojeCivil.format(new Date());

  const resumo = acompanhamento.fase === 'pronta' ? acompanhamento.dados : undefined;
  const identidade = resumo?.identidade;
  const ultimo = turno.fase === 'pronta' ? turno.dados : undefined;
  // A espera reserva as regiões desde o primeiro quadro. Só a ausência da rota (404)
  // devolve a composição anterior; erro transitório mantém a região e sua recuperação.
  const comAcompanhamento = acompanhamento.fase !== 'negada';
  const exibirAgenda = comAcompanhamento;
  const exibirTurno = comAcompanhamento || turno.fase !== 'negada';
  const diarioLiberado = secoes.includes('diario');
  // Pedir retorno depende do Diário e do Portal ativo, não da leitura da agenda.
  const atalhosDisponiveis = (comAcompanhamento ? atalhosAcompanhamento : atalhos).filter(
    ({ secao }) => secoes.includes(secao) && (secao !== 'falar-com-equipe' || diarioLiberado),
  );
  const acolhimento = (
    <header className="portal-familia-acolhimento" data-portal-publicacoes={!!resumo || undefined}>
      <h2>
        Bem-vinda, <em>família.</em>
      </h2>
      <p>
        {diarioLiberado
          ? 'No Diário, conte o que mudou, quando aconteceu e o que ajudou. Inclua o que a pessoa acompanhada gostaria que a equipe soubesse.'
          : 'Acompanhe o cuidado e consulte o que foi compartilhado com você.'}
      </p>
      {novos ? (
        <button
          type="button"
          className="portal-familia-novidades"
          onClick={() => {
            tituloFeed.current?.focus({ preventScroll: true });
            tituloFeed.current?.scrollIntoView({ block: 'center' });
          }}
        >
          Ver novidades da equipe <ArrowRight size={16} aria-hidden="true" />
        </button>
      ) : null}
    </header>
  );
  const navegacao = atalhosDisponiveis.length ? (
    <nav className="portal-familia-atalhos" aria-label="Ações do acompanhamento">
      {atalhosDisponiveis.map(({ rotulo, secao, Icone }) => (
        <div className="portal-familia-atalho-com-ajuda" key={secao}>
          <LinkPortal pacienteId={pacienteId} secao={secao}>
            <Icone size={22} aria-hidden="true" />
            <span>{rotulo}</span>
            <ArrowRight className="portal-familia-seta-atalho" size={16} aria-hidden="true" />
          </LinkPortal>
          {secao === 'diario' ? <DicaContextual dica="diarioFamilia" rotulo={rotulo} /> : null}
        </div>
      ))}
    </nav>
  ) : null;
  const avisos = acesso.avisos ? (
    <AvisosFamilia
      key={pacienteId}
      acesso={acesso.avisos}
      pacienteId={pacienteId}
      secoes={secoes}
    />
  ) : null;

  return (
    <div
      className="portal-familia"
      data-portal-familia
      data-acompanhamento={(comAcompanhamento && !escopoIncerto) || undefined}
    >
      {!escopoIncerto
        ? pontos
          ? createPortal(acolhimento, pontos.acolhimento)
          : acolhimento
        : null}
      {!escopoIncerto ? (pontos ? createPortal(navegacao, pontos.atalhos) : navegacao) : null}
      {!escopoIncerto && identidade && pontos
        ? createPortal(<EtiquetasFamilia identidade={identidade} />, pontos.etiquetas)
        : null}
      {!escopoIncerto && identidade?.foto && pontos
        ? createPortal(<FotoPublicada base64={identidade.foto} />, pontos.foto)
        : null}
      {!escopoIncerto ? (pontos ? createPortal(avisos, pontos.avisos) : avisos) : null}
      {!escopoIncerto && lido ? edicaoCadastro : null}
      {!escopoIncerto && lido ? cadastroRelato : null}
      {!escopoIncerto && (exibirAgenda || exibirTurno) ? (
        <div className="portal-familia-destaques">
          {exibirAgenda ? (
            <section className="portal-familia-cartao" aria-labelledby="portal-agenda">
              <div className="portal-familia-cabecalho-destaque">
                <h2 id="portal-agenda" ref={tituloAgenda} tabIndex={-1}>
                  <CalendarDays size={21} aria-hidden="true" /> Próximos compromissos
                </h2>
                {resumo ? (
                  <LinkPortal
                    className="portal-familia-link"
                    pacienteId={pacienteId}
                    secao="agenda-familiar"
                  >
                    Ver agenda <ArrowRight size={16} aria-hidden="true" />
                  </LinkPortal>
                ) : null}
              </div>
              {resumo ? (
                <CompromissosFamilia itens={resumo.compromissos.slice(0, 3)} resumo />
              ) : acompanhamento.fase === 'lendo' ? (
                <Esqueleto ocupado className="portal-familia-esqueleto" />
              ) : (
                <>
                  <p role="alert">
                    Não conseguimos abrir a agenda e as mensagens agora. Tente de novo em instantes.
                  </p>
                  <Tentar
                    titulo={tituloAgenda}
                    aoAtivar={() => definirRelerAcompanhamento((n) => n + 1)}
                  >
                    Tentar acompanhamento novamente
                  </Tentar>
                </>
              )}
            </section>
          ) : null}
          {exibirTurno ? (
            <section
              className="portal-familia-cartao portal-familia-turno"
              aria-labelledby="portal-turno"
            >
              <div className="portal-familia-cabecalho-destaque">
                <h2 id="portal-turno" ref={tituloTurno} tabIndex={-1}>
                  <Clock3 size={21} aria-hidden="true" /> Último turno compartilhado
                </h2>
                {ultimo && secoes.includes('relatorios-turno') ? (
                  <LinkPortal
                    pacienteId={pacienteId}
                    secao="relatorios-turno"
                    className="portal-familia-link"
                  >
                    Ver relatórios <ArrowRight size={16} aria-hidden="true" />
                  </LinkPortal>
                ) : null}
              </div>
              <Esqueleto ocupado={turno.fase === 'lendo'} className="portal-familia-esqueleto">
                {ultimo ? (
                  <div className="portal-familia-ultimo-turno">
                    <span className="portal-familia-meta">
                      {ultimo.profissional ? (
                        <>
                          <strong>{ultimo.profissional}</strong> ·{' '}
                        </>
                      ) : null}
                      <Instante valor={ultimo.instante} />
                    </span>
                    <p>{ultimo.descricao}</p>
                  </div>
                ) : null}
                {turno.fase === 'pronta' && !ultimo ? (
                  <p>Quando a equipe compartilhar um registro de turno, ele aparece aqui.</p>
                ) : null}
                {turno.fase === 'negada' ? (
                  <p>O último turno não está disponível para o seu acesso.</p>
                ) : null}
                {turno.fase === 'erro' ? (
                  <>
                    <p role="alert">
                      Não conseguimos abrir o último turno agora. Tente de novo em instantes.
                    </p>
                    <Tentar titulo={tituloTurno} aoAtivar={() => definirRelerTurno((n) => n + 1)}>
                      Tentar turno novamente
                    </Tentar>
                  </>
                ) : null}
              </Esqueleto>
            </section>
          ) : null}
          {comAcompanhamento ? (
            <section className="portal-familia-cartao" aria-labelledby="portal-mensagens">
              <div className="portal-familia-cabecalho-destaque">
                <h2 id="portal-mensagens">
                  <MessageSquareText size={21} aria-hidden="true" /> Mensagens da equipe
                </h2>
                {resumo ? (
                  <LinkPortal
                    className="portal-familia-link"
                    pacienteId={pacienteId}
                    secao="mensagens-familia"
                  >
                    Ver todas <ArrowRight size={16} aria-hidden="true" />
                  </LinkPortal>
                ) : null}
              </div>
              {resumo ? (
                <MensagensFamilia
                  dados={resumo}
                  apenasUltima
                  pacienteId={pacienteId}
                  diarioLiberado={diarioLiberado}
                />
              ) : acompanhamento.fase === 'lendo' ? (
                <Esqueleto ocupado className="portal-familia-esqueleto" />
              ) : (
                <>
                  <p>As mensagens da equipe voltam junto com a agenda.</p>
                  {diarioLiberado ? (
                    <LinkPortal
                      className="portal-familia-link"
                      pacienteId={pacienteId}
                      secao="diario"
                    >
                      Ver conversas no Diário <ArrowRight size={16} aria-hidden="true" />
                    </LinkPortal>
                  ) : null}
                </>
              )}
            </section>
          ) : null}
        </div>
      ) : null}
      <div className="portal-familia-regioes">
        <section
          className="portal-familia-cartao"
          aria-labelledby="portal-atualizacoes"
          hidden={escopoIncerto}
        >
          <h2 id="portal-atualizacoes" ref={tituloFeed} tabIndex={-1}>
            <Layers size={21} aria-hidden="true" /> Atualizações do caso
          </h2>
          <Esqueleto ocupado={feed.fase === 'lendo'} className="portal-familia-esqueleto">
            {feed.fase === 'erro' ? (
              <>
                <p role="alert">
                  Não conseguimos abrir as atualizações agora. Tente de novo em instantes.
                </p>
                <Tentar titulo={tituloFeed} aoAtivar={() => definirRelerFeed((valor) => valor + 1)}>
                  Tentar atualizações novamente
                </Tentar>
              </>
            ) : null}
            {lido?.itens.length === 0 ? (
              <p>Quando a equipe compartilhar uma novidade, ela aparece aqui.</p>
            ) : null}
            {lido?.itens.length ? (
              <ul className="portal-familia-lista">
                {lido.itens.map((item) => {
                  const { rotulo, secao, Icone } = publicacoes[item.tipo];
                  const permitido = secoes.includes(secao);
                  const metadado = (
                    <>
                      <Icone size={18} aria-hidden="true" />
                      <span>
                        {!permitido && item.tipo === 'documento'
                          ? 'Documento compartilhado'
                          : rotulo}
                      </span>
                      {item.novo ? <small>Novo</small> : null}
                      <time dateTime={item.publicado_em}>
                        {dia.format(new Date(item.publicado_em))}
                      </time>
                    </>
                  );
                  return (
                    <li key={chaveItem(item)}>
                      {permitido ? (
                        <LinkPortal pacienteId={pacienteId} secao={secao}>
                          {metadado}
                        </LinkPortal>
                      ) : (
                        <div className="portal-familia-metadado">{metadado}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </Esqueleto>
          {pagina === 'reiniciar' ? (
            <>
              <output>A lista mudou. Atualize para voltar à primeira página.</output>
              <Tentar titulo={tituloFeed} aoAtivar={() => definirRelerFeed((valor) => valor + 1)}>
                Atualizar lista
              </Tentar>
            </>
          ) : lido?.proximo_cursor || pagina === 'fim' ? (
            <Botao
              ref={controlePagina}
              peso="discreto"
              className="justify-self-start"
              aria-disabled={!permitePagina || pagina === 'fim'}
              aoAtivar={() => {
                if (permitePagina) void carregarMais();
              }}
            >
              <ArrowDown size={16} aria-hidden="true" />
              {pagina === 'lendo'
                ? 'Carregando atualizações…'
                : pagina === 'erro'
                  ? 'Tentar próxima página novamente'
                  : pagina === 'fim'
                    ? 'Todas as atualizações exibidas'
                    : 'Mostrar mais atualizações'}
            </Botao>
          ) : null}
          {lido && (novos || marca || marcaPendente) ? (
            <Botao
              peso="secundario"
              className="justify-self-start"
              aria-disabled={!permitePagina || (!novos && !marcaPendente)}
              aoAtivar={() => {
                if (permitePagina && (novos || marcaPendente)) void marcar();
              }}
            >
              {marca === 'lendo'
                ? 'Marcando como visto…'
                : marca === 'erro' || marcaPendente
                  ? 'Tentar marcar como visto'
                  : marca === 'pronta' && !novos
                    ? 'Atualizações marcadas'
                    : 'Marcar como visto'}
            </Botao>
          ) : null}
          {marca === 'erro' ? (
            <p role="alert">Não conseguimos marcar como visto agora. Tente de novo.</p>
          ) : null}
          {marca === 'recusada' ? (
            <p role="alert">
              Não foi possível marcar essas atualizações como vistas. Atualize a lista e tente de
              novo.
            </p>
          ) : null}
        </section>
        <div className="portal-familia-apoio">
          <section className="portal-familia-cartao" aria-labelledby="portal-plano">
            <h2 id="portal-plano" ref={tituloPlano} tabIndex={-1}>
              <ClipboardList size={21} aria-hidden="true" />
              {escopoIncerto ? 'Confirmação do acesso' : 'Objetivos do Plano'}
            </h2>
            <Esqueleto
              ocupado={planoPermitido && plano.fase === 'lendo'}
              className="portal-familia-esqueleto"
            >
              {planoPermitido && plano.fase === 'erro' ? (
                <>
                  <p role="alert">
                    {escopoIncerto
                      ? 'Não conseguimos confirmar o seu acesso agora. Tente de novo.'
                      : 'Não conseguimos abrir os objetivos agora. Tente de novo em instantes.'}
                  </p>
                  <Tentar
                    titulo={tituloPlano}
                    aoAtivar={() => definirRelerPlano((valor) => valor + 1)}
                  >
                    {escopoIncerto ? 'Confirmar acesso novamente' : 'Tentar objetivos novamente'}
                  </Tentar>
                </>
              ) : null}
              {!planoPermitido || plano.fase === 'negada' ? (
                <p>Os objetivos não estão disponíveis para o seu acesso.</p>
              ) : null}
              {objetivos?.length === 0 ? (
                <p>Os objetivos do cuidado aparecem aqui quando a equipe os compartilhar.</p>
              ) : null}
              {objetivos?.length ? (
                <ul className="portal-familia-lista portal-familia-objetivos">
                  {objetivos.map(({ id, descricao, estado, dataRevisao }) => (
                    <li key={id}>
                      <strong>{rotuloExibicao(descricao)}</strong>
                      <span className="portal-familia-meta">{estadoParaFamilia[estado]}</span>
                      {dataRevisao ? (
                        <span className="portal-familia-meta">
                          {dataRevisao >= hoje
                            ? 'Revisão prevista para '
                            : 'A revisão estava prevista para '}
                          <time dateTime={dataRevisao}>
                            {diaRevisao.format(new Date(dataRevisao))}
                          </time>
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </Esqueleto>
            {planoPermitido && plano.fase === 'pronta' ? (
              <LinkPortal pacienteId={pacienteId} secao="plano" className="portal-familia-link">
                {plano.dados.mais ? 'Ver mais objetivos no Plano' : 'Ver Plano de cuidado'}
                <ArrowRight size={16} aria-hidden="true" />
              </LinkPortal>
            ) : null}
          </section>
          {lido && !escopoIncerto ? (
            <section
              className="portal-familia-cartao portal-familia-equipe"
              aria-labelledby="portal-equipe"
            >
              <h2 id="portal-equipe">
                <Users size={21} aria-hidden="true" /> Equipe de cuidado
              </h2>
              <p>Os nomes de quem acompanha o cuidado ainda não estão disponíveis nesta seção.</p>
              {diarioLiberado && secoes.includes('falar-com-equipe') ? (
                <LinkPortal
                  pacienteId={pacienteId}
                  secao="falar-com-equipe"
                  className="portal-familia-link"
                >
                  Pedir retorno à equipe <ArrowRight size={16} aria-hidden="true" />
                </LinkPortal>
              ) : null}
            </section>
          ) : null}
        </div>
      </div>
      {!escopoIncerto && lido?.pedidos_acesso_disponiveis ? pedidosAcesso : null}
      {!escopoIncerto && lido ? circulo : null}
      {acesso.rede && !escopoIncerto ? (
        <SecaoRedeFamilia key={pacienteId} acesso={acesso.rede} />
      ) : null}
    </div>
  );
}
