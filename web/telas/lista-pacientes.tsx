import { ChevronLeft, ChevronRight, ClipboardList, Layers3, Plus } from 'lucide-react';
import { useId, useRef, useState, type ReactNode } from 'react';
import type { output } from 'zod';
import type { FiltrosCarteira, PacienteLista } from '../../packages/contracts/src/cadastro.js';
import type { distribuicaoEtapasCasoSchema } from '../../packages/contracts/src/etapas-caso.js';
import type { ItemListaCasos } from '../../packages/contracts/src/lista-casos.js';
import { avisoSinalOperacional } from '../../packages/contracts/src/pendencia.js';
import type { ResponsavelOpcao } from '../acompanhamento-caso.js';
import {
  BuscaPacientesLocal,
  correspondeBuscaPacienteLocal,
  ROTULO_BUSCA,
} from '../busca-pacientes-local.js';
import { Botao } from '../componentes/ui/botao.js';
import { BarreiraDaLinha, mensagemFalhaLinha } from '../componentes/ui/barreira-da-linha.js';
import { Esqueleto } from '../componentes/ui/esqueleto.js';
import { hashFicha, iniciais } from '../ficha-paciente.js';
import {
  type AoFiltrar,
  BarraFiltrosCarteira,
  filtroRapidoDeAtencao,
  type FiltrosListaCasos,
} from '../filtros-carteira.js';
import { PainelAgendaEditorial, type PropsPainelAgenda } from '../home-profissional.js';
import { LimiteErroPainel } from '../limite-erro-painel.js';
import { rotulosEtapa, TabelaCasos } from '../linhas-carteira.js';
import {
  DistribuicaoCarteira,
  PainelResumoCarteira,
  type PropsResumoCarteira,
} from '../resumo-carteira.js';

export { ROTULO_BUSCA };
export type OrigemFocoCarteira = 'pendencias' | 'atencao';

type LeituraDistribuicaoEtapas =
  | { estado: 'carregando' }
  | {
      estado: 'pronta';
      dados: output<typeof distribuicaoEtapasCasoSchema>;
      atualizando?: boolean;
    }
  | { estado: 'erro'; aoTentarNovamente: () => void };

export type PropsDistribuicaoEtapas =
  | LeituraDistribuicaoEtapas
  | { estado: 'indisponivel' | 'negada' };

export type PropsListaPacientes = {
  lembretesDeRevisao?: ReactNode;
  /** Página já autorizada, antes da busca local. */
  pacientes: readonly PacienteLista[];
  /** Página rica autorizada. Um vetor vazio seleciona o modo também antes da primeira resposta. */
  casosRicos?: readonly ItemListaCasos[];
  buscaAplicada?: string;
  aoAplicarBusca?: (texto: string) => void;
  filtrosRicos?: FiltrosListaCasos;
  aoFiltrarRicos?: (filtros: FiltrosListaCasos) => void;
  carregando?: boolean;
  /** Releitura em curso com a página vigente do mesmo acesso e recorte, inclusive vazia. */
  atualizando?: boolean;
  /** Página que continua vigente para o mesmo recorte e acesso após uma falha transitória. */
  paginaConfirmada?: boolean;
  erro?: string;
  aoTentarNovamente?: () => void;
  administrador: boolean;
  /** Projeção da lista administrativa, independente das capacidades para filtrar. */
  projecaoAdministrativa?: boolean;
  responsaveis?: readonly ResponsavelOpcao[];
  aoSolicitarResponsaveis?: () => void;
  filtros?: FiltrosCarteira;
  aoFiltrar: AoFiltrar;
  aoAbrir: (paciente: PacienteLista) => void;
  aoAbrirPendencias?: (paciente: PacienteLista, atalhoDoApoio?: HTMLAnchorElement) => void;
  seletor?: { acao: string; rotuloVoltar: string; aoVoltar: () => void };
  aoFalharLinha?: (erro: unknown) => void;
  nivelTitulo?: 1 | 2;
  /** Quando controlada, a coordenação preserva a busca no contexto de retorno autorizado. */
  busca?: string;
  aoBuscar?: (texto: string) => void;
  /** Número apresentado à pessoa, começando em 1. Cursores ficam com o chamador. */
  paginacao?: { pagina: number; aoAnterior?: () => void; aoProxima?: () => void };
  /** A audiência da agenda é verificada separadamente da leitura dos casos. */
  agenda?: PropsPainelAgenda;
  resumoCarteira?: PropsResumoCarteira;
  /** Painel de etapas fornecido pelo consumidor após confirmar a audiência e a leitura. */
  distribuicaoEtapas?: PropsDistribuicaoEtapas;
  /** Releitura com resumo pronto e ainda vigente. */
  atualizandoResumo?: boolean;
  aoCadastrar?: () => void;
};

/** Chamar depois de exibir novamente a lista autorizada. Se o item não estiver mais
 *  na página, foca o título e anuncia a alteração sem repetir o nome da pessoa. */
export function restaurarFocoCarteira(
  raiz: HTMLElement,
  pacienteId: string,
  origem?: OrigemFocoCarteira,
  opcoes?: FocusOptions,
): HTMLElement | undefined {
  const apoio =
    origem === 'atencao'
      ? Array.from(raiz.querySelectorAll<HTMLAnchorElement>('[data-apoio-pendencias]')).find(
          (elemento) => elemento.dataset.apoioPendencias === pacienteId,
        )
      : undefined;
  const pendencias = origem
    ? Array.from(raiz.querySelectorAll<HTMLAnchorElement>('[data-pendencias-paciente-id]')).find(
        (elemento) => elemento.dataset.pendenciasPacienteId === pacienteId,
      )
    : undefined;
  const linha =
    apoio ??
    pendencias ??
    Array.from(raiz.querySelectorAll<HTMLElement>('[data-paciente-id]')).find(
      (elemento) => elemento.dataset.pacienteId === pacienteId,
    );
  const retorno = raiz.querySelector<HTMLElement>('[data-retorno-carteira]');
  if (retorno) retorno.textContent = linha ? '' : 'O caso não está mais nesta lista.';
  if (linha) linha.focus(opcoes);
  else raiz.querySelector<HTMLElement>('[data-titulo-carteira]')?.focus(opcoes);
  return linha;
}

function AtalhoPendencias({
  paciente,
  aoAbrir,
}: {
  paciente: PacienteLista;
  aoAbrir: (paciente: PacienteLista, atalho: HTMLAnchorElement) => void;
}) {
  const nome = paciente.nome_preferencia || paciente.nome;
  return (
    <a
      href={hashFicha(paciente.id, 'pendencias')}
      data-apoio-pendencias={paciente.id}
      onClick={(evento) => {
        if (
          evento.button !== 0 ||
          evento.ctrlKey ||
          evento.metaKey ||
          evento.shiftKey ||
          evento.altKey
        )
          return;
        evento.preventDefault();
        aoAbrir(paciente, evento.currentTarget);
      }}
    >
      <span className="francescato-avatar" aria-hidden="true">
        {iniciais(nome)}
      </span>
      <span>
        <span className="sr-only">Abrir pendências de </span>
        <strong>{nome}</strong>
        <small>{paciente.sinal?.motivos.join(' · ')}</small>
      </span>
      <ChevronRight size={16} aria-hidden="true" />
    </a>
  );
}

function BuscaIntegralCarteira({
  texto,
  aoEditar,
  aoAplicar,
}: {
  texto: string;
  aoEditar: (texto: string) => void;
  aoAplicar: (texto: string) => void;
}) {
  const idEscopo = useId();
  return (
    <form
      aria-label="Busca de casos"
      className="francescato-busca francescato-casos-busca-integral"
      onSubmit={(evento) => {
        evento.preventDefault();
        aoAplicar(texto.trim());
      }}
    >
      <label className="francescato-busca-campo">
        <span className="sr-only">Buscar por nome ou código do caso</span>
        <input
          id="busca-carteira"
          type="search"
          autoComplete="off"
          maxLength={120}
          aria-describedby={idEscopo}
          placeholder="Helena ou CAS-123"
          value={texto}
          onChange={(evento) => aoEditar(evento.currentTarget.value)}
        />
      </label>
      <Botao tipo="submit" peso="secundario">
        Buscar
      </Botao>
      <small id={idEscopo}>Busca em todos os casos disponíveis para sua conta.</small>
    </form>
  );
}

const numeroEtapas = new Intl.NumberFormat('pt-BR');

function PainelDistribuicaoEtapas({
  leitura,
  nivelTitulo,
}: {
  leitura: LeituraDistribuicaoEtapas;
  nivelTitulo: 2 | 3;
}) {
  const idTitulo = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const Titulo = nivelTitulo === 2 ? 'h2' : 'h3';
  const dados = leitura.estado === 'pronta' ? leitura.dados : undefined;
  const atualizando = leitura.estado === 'pronta' && Boolean(leitura.atualizando);
  return (
    <section className="francescato-painel francescato-etapas-carteira" aria-labelledby={idTitulo}>
      <header className="francescato-painel-cabecalho">
        <Titulo id={idTitulo} ref={titulo} tabIndex={-1}>
          <Layers3 size={22} aria-hidden="true" /> Distribuição por etapa
        </Titulo>
      </header>
      <p className="francescato-escopo">Casos disponíveis para sua conta</p>
      {leitura.estado === 'carregando' || atualizando ? (
        <output className="sr-only">
          {atualizando
            ? 'Atualizando a distribuição por etapa…'
            : 'Carregando a distribuição por etapa…'}
        </output>
      ) : null}
      {leitura.estado === 'erro' ? (
        <div className="francescato-estado">
          <p role="alert">Não foi possível consultar a distribuição por etapa.</p>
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
      ) : (
        <Esqueleto ocupado={leitura.estado === 'carregando' || atualizando}>
          {dados ? (
            <>
              <p className="francescato-etapas-total">
                <strong>{numeroEtapas.format(dados.total)}</strong>{' '}
                {dados.total === 1 ? 'caso no total' : 'casos no total'}
              </p>
              {dados.total > 0 ? (
                <dl className="francescato-etapas-legenda">
                  {[
                    ...dados.etapas,
                    { etapa: 'sem_etapa', quantidade: dados.sem_etapa } as const,
                  ].map(({ etapa, quantidade }) => (
                    <div key={etapa}>
                      <dt>{etapa === 'sem_etapa' ? 'Sem etapa' : rotulosEtapa[etapa]}</dt>
                      <dd>{numeroEtapas.format(quantidade)}</dd>
                      <meter min={0} max={dados.total} value={quantidade} aria-hidden="true" />
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="francescato-escopo">Nenhum caso disponível para sua conta.</p>
              )}
            </>
          ) : null}
        </Esqueleto>
      )}
    </section>
  );
}

export function TelaListaPacientes({
  pacientes,
  casosRicos,
  buscaAplicada,
  aoAplicarBusca,
  filtrosRicos,
  aoFiltrarRicos,
  carregando = false,
  atualizando = false,
  paginaConfirmada = false,
  erro,
  aoTentarNovamente,
  administrador,
  projecaoAdministrativa = administrador,
  responsaveis,
  aoSolicitarResponsaveis,
  filtros,
  aoFiltrar,
  aoAbrir,
  aoAbrirPendencias,
  seletor,
  aoFalharLinha,
  nivelTitulo = 1,
  busca,
  aoBuscar,
  paginacao,
  agenda,
  resumoCarteira,
  distribuicaoEtapas,
  atualizandoResumo = false,
  aoCadastrar,
  lembretesDeRevisao,
}: PropsListaPacientes) {
  const [buscaLocal, definirBuscaLocal] = useState('');
  const [tentativaFiltros, definirTentativaFiltros] = useState(0);
  const itensRicos = seletor ? undefined : casosRicos;
  const modoRico = itensRicos !== undefined;
  const itens = itensRicos ?? pacientes;
  const recorte = modoRico ? filtrosRicos : filtros;
  const filtrar = modoRico ? aoFiltrarRicos : aoFiltrar;
  const texto = busca ?? buscaLocal;
  const aoEditarBusca = (valor: string) => {
    if (busca === undefined) definirBuscaLocal(valor);
    aoBuscar?.(valor);
  };
  const limparBusca = () => {
    aoEditarBusca('');
    if (modoRico) aoAplicarBusca?.('');
  };
  const controleBusca = modoRico ? (
    aoAplicarBusca ? (
      <BuscaIntegralCarteira texto={texto} aoEditar={aoEditarBusca} aoAplicar={aoAplicarBusca} />
    ) : null
  ) : (
    <BuscaPacientesLocal aoBuscar={aoEditarBusca} valor={texto} apresentacao="carteira" />
  );
  const idTitulo = useId();
  const tituloCarteira = useRef<HTMLHeadingElement>(null);
  const filtrosRapidos = useRef<{ voltarATodos(): void }>(null);
  const idAtencao = useId();
  const Titulo = nivelTitulo === 1 ? 'h1' : 'h2';
  const nivelPainel = nivelTitulo === 1 ? 2 : 3;
  const TituloPainel = nivelTitulo === 1 ? 'h2' : 'h3';
  const resumo = seletor ? undefined : resumoCarteira;
  const etapasDisponiveis =
    modoRico &&
    projecaoAdministrativa &&
    (distribuicaoEtapas?.estado === 'carregando' ||
      distribuicaoEtapas?.estado === 'pronta' ||
      distribuicaoEtapas?.estado === 'erro')
      ? distribuicaoEtapas
      : undefined;
  const dados =
    resumo?.estado === 'pronto' && resumo.dados.distribuicao_por_situacao !== null
      ? resumo.dados
      : undefined;
  const listaOcupada = !erro && (carregando || atualizando);
  const paginaDisponivel =
    paginaConfirmada || (!erro && (!carregando || atualizando || itens.length > 0));
  const atencaoElegivel = !seletor && Boolean(aoAbrirPendencias) && (!erro || paginaDisponivel);
  const temFiltro = Object.values(recorte ?? {}).some(Boolean);
  const temFiltroRapidoDeAtencao = Object.entries(recorte ?? {}).some(([nome, valor]) =>
    filtroRapidoDeAtencao(nome, valor),
  );
  const termoAplicado = modoRico ? (buscaAplicada ?? '') : texto.trim();
  const buscaAtiva = termoAplicado !== '';
  const visiveis =
    !modoRico && buscaAtiva
      ? itens.filter((paciente) =>
          correspondeBuscaPacienteLocal(
            { name: paciente.nome, preferredName: paciente.nome_preferencia ?? undefined },
            texto,
          ),
        )
      : itens;
  const contagem = `${itens.length} ${itens.length === 1 ? 'pessoa' : 'pessoas'} nesta página`;
  const mensagem = !buscaAtiva
    ? `${contagem}.`
    : modoRico
      ? `${contagem} para “${termoAplicado}”.`
      : `${visiveis.length} de ${itens.length} nesta página correspondem à busca.`;
  const casosComAtencao =
    atencaoElegivel && paginaDisponivel
      ? visiveis.filter(({ sinal }) => sinal?.estado === 'atencao_operacional').slice(0, 3)
      : [];
  return (
    <section
      className="francescato-tela francescato-casos"
      data-modo-rico={modoRico || undefined}
      aria-labelledby={idTitulo}
    >
      <header className="francescato-casos-cabecalho">
        <div>
          <Titulo id={idTitulo} ref={tituloCarteira} tabIndex={-1} data-titulo-carteira="">
            {seletor ? `Escolher caso para ${seletor.acao}` : 'Casos'}
          </Titulo>
          {seletor ? null : <p>Consulte e acompanhe os casos disponíveis para sua conta.</p>}
        </div>
        {seletor ? (
          <Botao peso="secundario" aoAtivar={seletor.aoVoltar}>
            {seletor.rotuloVoltar}
          </Botao>
        ) : null}
        {!seletor && aoCadastrar ? (
          <Botao peso="principal" aoAtivar={aoCadastrar}>
            <Plus size={18} aria-hidden="true" /> Novo caso
          </Botao>
        ) : null}
      </header>
      {lembretesDeRevisao}
      <output className="sr-only" data-retorno-carteira="" />
      <div className="francescato-casos-grade">
        <div className="francescato-casos-principal">
          <div className="francescato-painel francescato-casos-controles">
            <LimiteErroPainel
              key={tentativaFiltros}
              aoTentarNovamente={() => definirTentativaFiltros((valor) => valor + 1)}
            >
              {filtrar ? (
                <BarraFiltrosCarteira
                  key={modoRico ? 'rico' : 'compativel'}
                  administrador={administrador}
                  {...(responsaveis ? { responsaveis } : {})}
                  {...(recorte ? { inicial: recorte } : {})}
                  {...(aoSolicitarResponsaveis ? { aoSolicitarResponsaveis } : {})}
                  aoFiltrar={filtrar}
                  modoRico={modoRico}
                  apresentacao="editorial"
                  mostrarRapidos={!seletor}
                  voltarATodosRef={filtrosRapidos}
                  busca={controleBusca}
                />
              ) : (
                controleBusca
              )}
            </LimiteErroPainel>
          </div>
          <div className="francescato-painel francescato-casos-resultados">
            <output className="francescato-escopo">
              {listaOcupada
                ? paginaDisponivel
                  ? `Atualizando casos… ${mensagem}`
                  : 'Carregando pessoas…'
                : paginaDisponivel
                  ? mensagem
                  : ''}
            </output>
            {erro ? (
              <div className="francescato-estado">
                <p role="alert">
                  <strong>Não foi possível consultar os casos.</strong> {erro}
                </p>
                {aoTentarNovamente ? (
                  <Botao
                    peso="secundario"
                    marca="tentar-carteira"
                    aoAtivar={(evento) => {
                      if (evento.currentTarget === document.activeElement)
                        tituloCarteira.current?.focus();
                      aoTentarNovamente();
                    }}
                  >
                    Tentar novamente
                  </Botao>
                ) : null}
              </div>
            ) : null}
            {!erro || paginaDisponivel ? (
              <Esqueleto ocupado={listaOcupada} className="francescato-casos-leitura">
                {paginaDisponivel && visiveis.length ? (
                  <TabelaCasos
                    pacientes={visiveis}
                    carregando={listaOcupada}
                    administrador={projecaoAdministrativa}
                    modoRico={modoRico}
                    aoAbrir={aoAbrir}
                    {...(seletor
                      ? {
                          acaoPessoa: `${seletor.acao.charAt(0).toUpperCase()}${seletor.acao.slice(1)} de`,
                        }
                      : {})}
                    {...(responsaveis ? { responsaveis } : {})}
                    {...(!seletor && aoAbrirPendencias ? { aoAbrirPendencias } : {})}
                    {...(aoFalharLinha ? { aoFalharLinha } : {})}
                  />
                ) : paginaDisponivel ? (
                  <div className="francescato-estado">
                    <p>
                      {buscaAtiva
                        ? modoRico
                          ? 'Nenhuma pessoa nesta página para a busca aplicada.'
                          : 'Nenhuma correspondência nesta página.'
                        : temFiltro
                          ? 'Nenhuma pessoa nesta página com os filtros aplicados.'
                          : 'Nenhuma pessoa nesta página.'}
                    </p>
                    {!seletor &&
                    !buscaAtiva &&
                    !temFiltro &&
                    aoCadastrar &&
                    !paginacao?.aoAnterior &&
                    !paginacao?.aoProxima ? (
                      <p>Selecione Novo caso para fazer o primeiro cadastro.</p>
                    ) : null}
                    {!modoRico && buscaAtiva && paginacao?.aoProxima ? (
                      <p>Avance para as próximas páginas para continuar procurando.</p>
                    ) : null}
                    {buscaAtiva && (!modoRico || aoAplicarBusca) ? (
                      <Botao peso="secundario" marca="limpar-busca" aoAtivar={limparBusca}>
                        Limpar busca
                      </Botao>
                    ) : null}
                    {!erro && !seletor && filtrar && temFiltroRapidoDeAtencao ? (
                      <Botao
                        peso="secundario"
                        aoAtivar={() => filtrosRapidos.current?.voltarATodos()}
                      >
                        Voltar a todos
                      </Botao>
                    ) : null}
                  </div>
                ) : null}
              </Esqueleto>
            ) : null}
            {paginacao && (paginacao.aoAnterior || paginacao.aoProxima) ? (
              <nav className="francescato-casos-paginacao" aria-label="Páginas dos casos">
                <Botao
                  peso="secundario"
                  aria-disabled={listaOcupada || !paginacao.aoAnterior}
                  onClick={paginacao.aoAnterior}
                >
                  <ChevronLeft size={16} aria-hidden="true" /> Anterior
                </Botao>
                <span>Página {paginacao.pagina}</span>
                <Botao
                  peso="secundario"
                  aria-disabled={listaOcupada || !paginacao.aoProxima}
                  onClick={paginacao.aoProxima}
                >
                  Próxima <ChevronRight size={16} aria-hidden="true" />
                </Botao>
              </nav>
            ) : null}
          </div>
        </div>
        {resumo ? (
          <div className="francescato-casos-indicadores">
            {atualizandoResumo && resumo.estado === 'pronto' ? (
              <output className="sr-only">Atualizando indicadores da carteira…</output>
            ) : null}
            <Esqueleto ocupado={atualizandoResumo && resumo.estado === 'pronto'}>
              <PainelResumoCarteira leitura={resumo} nivelTitulo={nivelPainel} />
            </Esqueleto>
          </div>
        ) : null}
        {!seletor && (agenda || dados || etapasDisponiveis || atencaoElegivel) ? (
          <div className="francescato-casos-apoio">
            {agenda ? (
              <div>
                <PainelAgendaEditorial
                  {...(agenda.aoAbrir ? { limite: 3 } : {})}
                  {...agenda}
                  nivelTitulo={nivelPainel}
                />
              </div>
            ) : null}
            {etapasDisponiveis ? (
              <PainelDistribuicaoEtapas leitura={etapasDisponiveis} nivelTitulo={nivelPainel} />
            ) : null}
            {dados ? (
              <Esqueleto ocupado={atualizandoResumo}>
                <DistribuicaoCarteira dados={dados} nivelTitulo={nivelPainel} />
              </Esqueleto>
            ) : null}
            {atencaoElegivel && aoAbrirPendencias ? (
              <section className="francescato-painel" aria-labelledby={idAtencao}>
                <header className="francescato-painel-cabecalho">
                  <TituloPainel id={idAtencao}>
                    <ClipboardList size={22} aria-hidden="true" /> Casos que exigem atenção
                  </TituloPainel>
                </header>
                {!paginaDisponivel ? (
                  <output className="sr-only">Carregando casos que exigem atenção…</output>
                ) : null}
                <Esqueleto ocupado={listaOcupada}>
                  {casosComAtencao.length ? (
                    <>
                      <p className="francescato-escopo">Até 3 casos desta página.</p>
                      <ul className="francescato-fila">
                        {casosComAtencao.map((paciente) => (
                          <li key={paciente.id}>
                            <BarreiraDaLinha aoFalhar={aoFalharLinha} fallback={mensagemFalhaLinha}>
                              <AtalhoPendencias paciente={paciente} aoAbrir={aoAbrirPendencias} />
                            </BarreiraDaLinha>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : paginaDisponivel ? (
                    <p className="francescato-escopo">
                      Nenhum caso com sinal de atenção neste recorte.
                    </p>
                  ) : null}
                </Esqueleto>
              </section>
            ) : null}
          </div>
        ) : null}
      </div>
      {visiveis.some(({ sinal }) => sinal) ? (
        <p className="francescato-escopo francescato-atencao-aviso">{avisoSinalOperacional}</p>
      ) : null}
    </section>
  );
}
