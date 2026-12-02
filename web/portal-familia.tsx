import {
  ArrowDown,
  ArrowRight,
  BookOpen,
  ClipboardList,
  FileText,
  Layers,
  NotebookPen,
  Users,
} from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { Objetivo } from '../packages/contracts/src/plano-cuidado.js';
import type { FeedPortalFamilia } from '../packages/contracts/src/portal-familia.js';
import { FalhaApi } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { hashFicha } from './ficha-paciente.js';
import './estilos/portal-familia.css';

type Publicacao = FeedPortalFamilia['itens'][number];

const publicacoes = {
  orientacao: { rotulo: 'Orientação compartilhada', secao: 'orientacoes', Icone: BookOpen },
  documento: { rotulo: 'Documento disponível', secao: 'documentos', Icone: FileText },
  diario: { rotulo: 'Registro compartilhado no Diário', secao: 'diario', Icone: NotebookPen },
} as const;

const atalhos = [
  { rotulo: 'Relatar no Diário', secao: 'diario', Icone: NotebookPen },
  { rotulo: 'Documentos', secao: 'documentos', Icone: FileText },
  { rotulo: 'Orientações', secao: 'orientacoes', Icone: BookOpen },
  { rotulo: 'Relatórios do cuidado', secao: 'relatorios-turno', Icone: ClipboardList },
] as const;

const zona = 'America/Sao_Paulo';
const dia = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: zona });
const diaRevisao = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'UTC' });
const hojeCivil = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: zona });
const chaveItem = ({ tipo, id }: Publicacao) => `${tipo}:${id}`;

type Regiao<T> = { fase: 'lendo' | 'erro' | 'negada' } | { fase: 'pronta'; dados: T };

type ObjetivosPortalFamilia = {
  itens: ({ id: string } & Pick<Objetivo, 'descricao' | 'estado' | 'dataRevisao'>)[];
  mais: boolean;
};

export type AcessoPortalFamilia = {
  consultarFeed: (sinal: AbortSignal, cursor?: string) => Promise<FeedPortalFamilia>;
  consultarPlano: (sinal: AbortSignal) => Promise<ObjetivosPortalFamilia>;
  marcarVisto: (corte: string, sinal: AbortSignal) => Promise<unknown>;
  aoPerderAcesso: (erro: unknown) => void;
  confirmarEscopo: (erro: unknown, sinal: AbortSignal) => Promise<void>;
  aoDesativar: () => void;
  /** Intenção da Ficha atual. Sobrevive à remontagem da seção no mesmo caso. */
  marca: { corte: string | undefined };
};

type Props = {
  pacienteId: string;
  acesso: AcessoPortalFamilia;
  legado: ReactNode;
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

function Tentar({ children, aoAtivar }: { children: ReactNode; aoAtivar: () => void }) {
  return (
    <Botao className="justify-self-start" peso="secundario" aoAtivar={aoAtivar}>
      {children}
    </Botao>
  );
}

export function PortalFamilia({ pacienteId, acesso, legado }: Props) {
  const [feed, definirFeed] = useState<Regiao<FeedPortalFamilia> | { fase: 'legado' }>({
    fase: 'lendo',
  });
  const [plano, definirPlano] = useState<Regiao<ObjetivosPortalFamilia>>({ fase: 'lendo' });
  const [escopoIncerto, definirEscopoIncerto] = useState(false);
  const [relerFeed, definirRelerFeed] = useState(0);
  const [relerPlano, definirRelerPlano] = useState(0);
  const [pagina, definirPagina] = useState<'lendo' | 'erro' | 'reiniciar' | 'fim'>();
  const [marca, definirMarca] = useState<'lendo' | 'erro' | 'pronta' | 'recusada'>();
  const paginacao = useRef<AbortController | null>(null);
  const marcacao = useRef<AbortController | null>(null);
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
        if (!signal.aborted) definirFeed({ fase: 'pronta', dados });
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
  }, [acesso, relerPlano]);

  async function carregarMais() {
    if (feed.fase !== 'pronta' || !feed.dados.proximo_cursor || paginacao.current) return;
    const anterior = feed.dados;
    const cursor = feed.dados.proximo_cursor;
    const controle = new AbortController();
    paginacao.current = controle;
    definirPagina('lendo');
    try {
      const dados = await acesso.consultarFeed(controle.signal, cursor);
      if (controle.signal.aborted) return;
      if (dados.corte !== anterior.corte || dados.proximo_cursor === cursor) {
        definirPagina('reiniciar');
        return;
      }
      definirFeed((atual) => {
        if (atual.fase !== 'pronta') return atual;
        const chaves = new Set(atual.dados.itens.map(chaveItem));
        return {
          fase: 'pronta',
          dados: {
            ...atual.dados,
            itens: [
              ...atual.dados.itens,
              ...dados.itens.filter((item) => !chaves.has(chaveItem(item))),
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
      else definirPagina(erroHttp(erro, 422) ? 'reiniciar' : 'erro');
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
      await acesso.marcarVisto(corte, controle.signal);
      if (controle.signal.aborted) return;
      acesso.marca.corte = undefined;
      if (corte !== feed.dados.corte) {
        // Uma intenção conservada alcança somente o corte original. O feed atual refaz
        // a projeção de "novo" no servidor quando o corte mudou durante a remontagem.
        definirRelerFeed((valor) => valor + 1);
      } else {
        definirFeed((atual) =>
          atual.fase === 'pronta'
            ? {
                fase: 'pronta',
                dados: {
                  ...atual.dados,
                  itens: atual.dados.itens.map((item) => ({ ...item, novo: false })),
                },
              }
            : atual,
        );
      }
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
  if (escopoIncerto)
    return (
      <div className="portal-familia-cartao">
        {plano.fase === 'erro' ? (
          <>
            <p role="alert">Não foi possível confirmar o acesso ao acompanhamento.</p>
            <Tentar aoAtivar={() => definirRelerPlano((valor) => valor + 1)}>
              Confirmar acesso novamente
            </Tentar>
          </>
        ) : (
          <Esqueleto
            ocupado
            className="portal-familia-esqueleto"
            aria-label="Confirmando acesso ao acompanhamento"
          />
        )}
      </div>
    );
  const lido = feed.fase === 'pronta' ? feed.dados : undefined;
  const objetivos = plano.fase === 'pronta' ? plano.dados.itens : undefined;
  const novos = lido?.itens.some((item) => item.novo);
  const marcaPendente = acesso.marca.corte !== undefined;
  const permitePagina = pagina !== 'lendo' && marca !== 'lendo';
  const hoje = hojeCivil.format(new Date());

  return (
    <div className="portal-familia" data-portal-familia>
      <header className="portal-familia-acolhimento">
        <h2>
          Bem-vinda, <em>família.</em>
        </h2>
        <p>Acompanhe o cuidado e consulte o que foi compartilhado com você.</p>
      </header>
      <nav className="portal-familia-atalhos" aria-label="Ações do acompanhamento">
        {atalhos.map(({ rotulo, secao, Icone }) => (
          <LinkPortal key={secao} pacienteId={pacienteId} secao={secao}>
            <Icone size={22} aria-hidden="true" />
            <span>{rotulo}</span>
            <ArrowRight className="portal-familia-seta-atalho" size={16} aria-hidden="true" />
          </LinkPortal>
        ))}
      </nav>
      <div className="portal-familia-regioes">
        <section className="portal-familia-cartao" aria-labelledby="portal-atualizacoes">
          <h2 id="portal-atualizacoes">
            <Layers size={21} aria-hidden="true" /> Atualizações do caso
          </h2>
          <Esqueleto ocupado={feed.fase === 'lendo'} className="portal-familia-esqueleto">
            {feed.fase === 'erro' ? (
              <>
                <p role="alert">Não foi possível consultar as atualizações.</p>
                <Tentar aoAtivar={() => definirRelerFeed((valor) => valor + 1)}>
                  Tentar atualizações novamente
                </Tentar>
              </>
            ) : null}
            {lido?.itens.length === 0 ? (
              <p>Nenhuma atualização compartilhada por enquanto.</p>
            ) : null}
            {lido?.itens.length ? (
              <ul className="portal-familia-lista">
                {lido.itens.map((item) => {
                  const { rotulo, secao, Icone } = publicacoes[item.tipo];
                  return (
                    <li key={chaveItem(item)}>
                      <LinkPortal pacienteId={pacienteId} secao={secao}>
                        <Icone size={18} aria-hidden="true" />
                        <span>{rotulo}</span>
                        {item.novo ? <small>Novo</small> : null}
                        <time dateTime={item.publicado_em}>
                          {dia.format(new Date(item.publicado_em))}
                        </time>
                      </LinkPortal>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </Esqueleto>
          {pagina === 'reiniciar' ? (
            <>
              <output>A lista mudou. Atualize para voltar à primeira página.</output>
              <Tentar aoAtivar={() => definirRelerFeed((valor) => valor + 1)}>
                Atualizar lista
              </Tentar>
            </>
          ) : lido?.proximo_cursor || pagina === 'fim' ? (
            <Botao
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
          {marca === 'erro' ? <p role="alert">Não foi possível confirmar a marca.</p> : null}
          {marca === 'recusada' ? (
            <p role="alert">Não foi possível usar esse corte para marcar.</p>
          ) : null}
        </section>
        <div className="portal-familia-apoio">
          <section className="portal-familia-cartao" aria-labelledby="portal-plano">
            <h2 id="portal-plano">
              <ClipboardList size={21} aria-hidden="true" /> Objetivos do Plano
            </h2>
            <Esqueleto ocupado={plano.fase === 'lendo'} className="portal-familia-esqueleto">
              {plano.fase === 'erro' ? (
                <>
                  <p role="alert">Não foi possível consultar os objetivos.</p>
                  <Tentar aoAtivar={() => definirRelerPlano((valor) => valor + 1)}>
                    Tentar objetivos novamente
                  </Tentar>
                </>
              ) : null}
              {plano.fase === 'negada' ? <p>Objetivos indisponíveis para este acesso.</p> : null}
              {objetivos?.length === 0 ? <p>Nenhum objetivo publicado para a família.</p> : null}
              {objetivos?.length ? (
                <ul className="portal-familia-lista portal-familia-objetivos">
                  {objetivos.map(({ id, descricao, estado, dataRevisao }) => (
                    <li key={id}>
                      <strong>{descricao}</strong>
                      <span className="portal-familia-meta">{estado}</span>
                      {dataRevisao ? (
                        <span className="portal-familia-meta">
                          {dataRevisao >= hoje ? 'Próxima revisão em ' : 'Revisão informada para '}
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
            {plano.fase === 'pronta' ? (
              <LinkPortal pacienteId={pacienteId} secao="plano" className="portal-familia-link">
                {plano.dados.mais ? 'Ver mais objetivos no Plano' : 'Ver Plano de cuidado'}
                <ArrowRight size={16} aria-hidden="true" />
              </LinkPortal>
            ) : null}
          </section>
          {lido ? (
            <section
              className="portal-familia-cartao portal-familia-equipe"
              aria-labelledby="portal-equipe"
            >
              <h2 id="portal-equipe">
                <Users size={21} aria-hidden="true" /> Equipe de cuidado
              </h2>
              <p>A equipe ainda não tem informações publicadas para a família.</p>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
