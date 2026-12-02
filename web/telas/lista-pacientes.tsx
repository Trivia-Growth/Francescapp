import { ChevronLeft, ChevronRight, ClipboardList, Plus } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import type { FiltrosCarteira, PacienteLista } from '../../packages/contracts/src/cadastro.js';
import { avisoSinalOperacional } from '../../packages/contracts/src/pendencia.js';
import type { ResponsavelOpcao } from '../acompanhamento-caso.js';
import {
  BuscaPacientesLocal,
  correspondeBuscaPacienteLocal,
  ROTULO_BUSCA,
} from '../busca-pacientes-local.js';
import { Botao } from '../componentes/ui/botao.js';
import { BarreiraDaLinha, mensagemFalhaLinha } from '../componentes/ui/barreira-da-linha.js';
import { hashFicha, iniciais } from '../ficha-paciente.js';
import { type AoFiltrar, BarraFiltrosCarteira } from '../filtros-carteira.js';
import { PainelAgendaEditorial, type PropsPainelAgenda } from '../home-profissional.js';
import { LimiteErroPainel } from '../limite-erro-painel.js';
import { TabelaCasos } from '../linhas-carteira.js';
import {
  DistribuicaoCarteira,
  PainelResumoCarteira,
  type PropsResumoCarteira,
} from '../resumo-carteira.js';

export { ROTULO_BUSCA };

export type PropsListaPacientes = {
  /** Página já autorizada, antes da busca local. */
  pacientes: readonly PacienteLista[];
  carregando?: boolean;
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
  aoAbrirPendencias?: (paciente: PacienteLista) => void;
  aoVoltarDoSeletor?: () => void;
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
  aoCadastrar?: () => void;
};

// A raiz continua montada durante a Ficha. Guarda só qual dos dois atalhos de
// Pendências originou o percurso, usando o retorno autorizado já resolvido pela casca.
const retornoDoApoio = new WeakSet<HTMLElement>();

/** Chamar depois de exibir novamente a lista autorizada. Se o item não estiver mais
 *  na página, foca o título e anuncia a alteração sem repetir o nome da pessoa. */
export function restaurarFocoCarteira(
  raiz: HTMLElement,
  pacienteId: string,
  origem?: 'pendencias',
  opcoes?: FocusOptions,
): boolean {
  const voltarAoApoio = retornoDoApoio.delete(raiz);
  const apoio =
    origem === 'pendencias' && voltarAoApoio
      ? Array.from(raiz.querySelectorAll<HTMLAnchorElement>('[data-apoio-pendencias]')).find(
          (elemento) => elemento.dataset.apoioPendencias === pacienteId,
        )
      : undefined;
  const pendencias =
    origem === 'pendencias'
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
  else raiz.querySelector<HTMLElement>('[data-titulo-carteira]')?.focus();
  return linha !== undefined;
}

function AtalhoPendencias({
  paciente,
  aoAbrir,
}: {
  paciente: PacienteLista;
  aoAbrir: (paciente: PacienteLista) => void;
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
        aoAbrir(paciente);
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

export function TelaListaPacientes({
  pacientes,
  carregando = false,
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
  aoVoltarDoSeletor,
  aoFalharLinha,
  nivelTitulo = 1,
  busca,
  aoBuscar,
  paginacao,
  agenda,
  resumoCarteira,
  aoCadastrar,
}: PropsListaPacientes) {
  const tela = useRef<HTMLElement>(null);
  const [buscaLocal, definirBuscaLocal] = useState('');
  const [tentativaFiltros, definirTentativaFiltros] = useState(0);
  const texto = busca ?? buscaLocal;
  const aoEditarBusca = (valor: string) => {
    if (busca === undefined) definirBuscaLocal(valor);
    aoBuscar?.(valor);
  };
  const idTitulo = useId();
  const idAtencao = useId();
  const Titulo = nivelTitulo === 1 ? 'h1' : 'h2';
  const nivelPainel = nivelTitulo === 1 ? 2 : 3;
  const TituloPainel = nivelTitulo === 1 ? 'h2' : 'h3';
  const resumo = aoVoltarDoSeletor ? undefined : resumoCarteira;
  const dados =
    resumo?.estado === 'pronto' && resumo.dados.distribuicao_por_situacao !== null
      ? resumo.dados
      : undefined;
  const buscaAtiva = texto.trim() !== '';
  const visiveis = buscaAtiva
    ? pacientes.filter((paciente) =>
        correspondeBuscaPacienteLocal(
          { name: paciente.nome, preferredName: paciente.nome_preferencia ?? undefined },
          texto,
        ),
      )
    : pacientes;
  const mensagem = buscaAtiva
    ? `${visiveis.length} de ${pacientes.length} nesta página correspondem à busca.`
    : `${pacientes.length} ${pacientes.length === 1 ? 'pessoa' : 'pessoas'} nesta página.`;
  const casosComAtencao =
    !aoVoltarDoSeletor && aoAbrirPendencias
      ? visiveis.filter(({ sinal }) => sinal?.estado === 'atencao_operacional').slice(0, 3)
      : [];
  const abrirPendencias = (paciente: PacienteLista, peloApoio = false) => {
    const raiz = tela.current?.parentElement;
    if (raiz) {
      if (peloApoio) retornoDoApoio.add(raiz);
      else retornoDoApoio.delete(raiz);
    }
    aoAbrirPendencias?.(paciente);
  };

  return (
    <section ref={tela} className="francescato-tela francescato-casos" aria-labelledby={idTitulo}>
      <header className="francescato-casos-cabecalho">
        <div>
          <Titulo id={idTitulo} tabIndex={-1} data-titulo-carteira="">
            {aoVoltarDoSeletor ? 'Escolher caso para consultar documentos' : 'Casos'}
          </Titulo>
          {aoVoltarDoSeletor ? null : <p>Consulte e acompanhe os casos da sua carteira.</p>}
        </div>
        {aoVoltarDoSeletor ? (
          <Botao peso="secundario" aoAtivar={aoVoltarDoSeletor}>
            Voltar ao Seu dia
          </Botao>
        ) : null}
        {aoCadastrar ? (
          <Botao peso="principal" aoAtivar={aoCadastrar}>
            <Plus size={18} aria-hidden="true" /> Novo caso
          </Botao>
        ) : null}
      </header>
      <output className="sr-only" data-retorno-carteira="" />
      <div className="francescato-casos-grade">
        <div className="francescato-casos-principal">
          <div className="francescato-painel francescato-casos-controles">
            <BuscaPacientesLocal aoBuscar={aoEditarBusca} valor={texto} apresentacao="carteira" />
            <LimiteErroPainel
              key={tentativaFiltros}
              aoTentarNovamente={() => definirTentativaFiltros((valor) => valor + 1)}
            >
              <BarraFiltrosCarteira
                administrador={administrador}
                {...(responsaveis ? { responsaveis } : {})}
                {...(filtros ? { inicial: filtros } : {})}
                {...(aoSolicitarResponsaveis ? { aoSolicitarResponsaveis } : {})}
                aoFiltrar={aoFiltrar}
                apresentacao="editorial"
              />
            </LimiteErroPainel>
          </div>
          <div className="francescato-painel francescato-casos-resultados">
            <output className="francescato-escopo">
              {carregando ? 'Carregando pessoas…' : erro && !pacientes.length ? '' : mensagem}
            </output>
            {erro ? (
              <div className="francescato-estado">
                <p role="alert">
                  <strong>Não foi possível consultar os casos.</strong> {erro}
                </p>
                {aoTentarNovamente ? (
                  <Botao peso="secundario" marca="tentar-carteira" aoAtivar={aoTentarNovamente}>
                    Tentar novamente
                  </Botao>
                ) : null}
              </div>
            ) : null}
            {visiveis.length ? (
              <TabelaCasos
                pacientes={visiveis}
                carregando={carregando}
                administrador={projecaoAdministrativa}
                aoAbrir={aoAbrir}
                {...(aoVoltarDoSeletor ? { acaoPessoa: 'Consultar documentos de' } : {})}
                {...(responsaveis ? { responsaveis } : {})}
                {...(aoAbrirPendencias ? { aoAbrirPendencias: abrirPendencias } : {})}
                {...(aoFalharLinha ? { aoFalharLinha } : {})}
              />
            ) : !carregando && !erro ? (
              <div className="francescato-estado">
                <p>
                  {buscaAtiva
                    ? 'Nenhuma correspondência nesta página.'
                    : 'Nenhuma pessoa nesta página.'}
                </p>
                {!buscaAtiva && aoCadastrar && !paginacao?.aoAnterior && !paginacao?.aoProxima ? (
                  <p>Cadastre o primeiro paciente informando todos os campos exigidos.</p>
                ) : null}
                {buscaAtiva && paginacao?.aoProxima ? (
                  <p>Avance para as próximas páginas para continuar procurando.</p>
                ) : null}
                {buscaAtiva ? (
                  <Botao peso="secundario" marca="limpar-busca" aoAtivar={() => aoEditarBusca('')}>
                    Limpar busca
                  </Botao>
                ) : null}
              </div>
            ) : null}
            {paginacao && (paginacao.aoAnterior || paginacao.aoProxima) ? (
              <nav className="francescato-casos-paginacao" aria-label="Páginas dos casos">
                <Botao
                  peso="secundario"
                  disabled={carregando || !paginacao.aoAnterior}
                  onClick={paginacao.aoAnterior}
                >
                  <ChevronLeft size={16} aria-hidden="true" /> Anterior
                </Botao>
                <span>Página {paginacao.pagina}</span>
                <Botao
                  peso="secundario"
                  disabled={carregando || !paginacao.aoProxima}
                  onClick={paginacao.aoProxima}
                >
                  Próxima <ChevronRight size={16} aria-hidden="true" />
                </Botao>
              </nav>
            ) : null}
          </div>
        </div>
        {resumo ? <PainelResumoCarteira leitura={resumo} nivelTitulo={nivelPainel} /> : null}
        {agenda || dados || casosComAtencao.length ? (
          <div className="francescato-casos-apoio">
            {agenda ? <PainelAgendaEditorial {...agenda} nivelTitulo={nivelPainel} /> : null}
            {dados ? <DistribuicaoCarteira dados={dados} nivelTitulo={nivelPainel} /> : null}
            {casosComAtencao.length ? (
              <section className="francescato-painel" aria-labelledby={idAtencao}>
                <header className="francescato-painel-cabecalho">
                  <TituloPainel id={idAtencao}>
                    <ClipboardList size={22} aria-hidden="true" /> Casos que exigem atenção
                  </TituloPainel>
                </header>
                <p className="francescato-escopo">Até 3 casos do recorte desta página.</p>
                <ul className="francescato-fila">
                  {casosComAtencao.map((paciente) => (
                    <li key={paciente.id}>
                      <BarreiraDaLinha aoFalhar={aoFalharLinha} fallback={mensagemFalhaLinha}>
                        <AtalhoPendencias
                          paciente={paciente}
                          aoAbrir={(item) => abrirPendencias(item, true)}
                        />
                      </BarreiraDaLinha>
                    </li>
                  ))}
                </ul>
                <p className="francescato-escopo francescato-atencao-aviso">
                  {avisoSinalOperacional}
                </p>
              </section>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
