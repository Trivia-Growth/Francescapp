import { nomeExibicao, rotuloExibicao } from './rotulo-exibicao.js';
import { ArrowLeft, CalendarDays, ChevronDown, FileUp, NotebookPen } from 'lucide-react';
import {
  type FocusEvent,
  type KeyboardEvent,
  type ReactElement,
  type Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import { rotulosSituacao } from './acompanhamento-caso.js';
import { CLASSES_ABA } from './componentes/ui/abas.js';
import { Botao, classesBotao } from './componentes/ui/botao.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { EstadoErro } from './componentes/ui/estado-erro.js';
import { juntar } from './componentes/ui/juntar.js';
import { MarcaEstado } from './componentes/ui/marca-estado.js';
import {
  identificarCaso,
  iniciais,
  type Ficha,
  type OpcoesFicha,
  type SecaoFicha,
} from './ficha-paciente.js';
import { LimiteErroPainel } from './limite-erro-painel.js';
import { RetratoEquipe } from './retrato-equipe.js';
import './estilos/ficha-equipe.css';

const classeAbaFicha = juntar(
  CLASSES_ABA,
  'max-w-full min-h-alvo-toque gap-sistema-2 px-sistema-3 py-sistema-2 whitespace-normal wrap-anywhere text-controle',
);

const rotulosAtalhos: Readonly<Record<string, string>> = {
  diario: 'Novo relato',
  tarefas: 'Nova tarefa',
  plano: 'Novo objetivo',
};
const acoesCabecalho = {
  'registrar-evolucao': { rotulo: 'Registrar evolução', Icone: NotebookPen, secao: 'diario' },
  'anexar-documento': { rotulo: 'Anexar documento', Icone: FileUp, secao: 'documentos' },
  'agendar-compromisso': {
    rotulo: 'Verificar disponibilidade para agendar',
    Icone: CalendarDays,
    secao: undefined,
  },
} as const;

const idsConfiguracao = ['cadastro', 'equipe', 'acesso-familia', 'gestao-caso'];
const gruposSecoes = [
  {
    rotulo: 'Acompanhamento',
    ids: ['visao', 'linha-tempo', 'diario', 'pendencias', 'orientacoes', 'encaminhamentos'],
  },
  { rotulo: 'Saúde e contexto', ids: ['plano', 'anamnese', 'saude', 'crise', 'contexto', 'rede'] },
  {
    rotulo: 'Trabalho e plantão',
    ids: ['tarefas', 'meu-turno', 'execucao-cuidado', 'escala-turnos'],
  },
  { rotulo: 'Documentos e relatórios', ids: ['documentos', 'relatorio-mensal', 'exportacao'] },
];

// Remover a tradução local quando main.ts puder fornecer o rótulo novo (#341 e #335).
function rotuloDaSecao(secao: SecaoFicha): string {
  return secao.id === 'gestao-caso' ? 'Complexidade e responsável' : secao.rotulo;
}

const descartePadrao =
  'Há alterações não confirmadas. Ao sair, elas serão descartadas. Deseja continuar?';

type Conteudo = {
  secao: SecaoFicha;
  geracao: number;
  fase: 'pronta' | 'carregando' | 'falha';
  tela?: ReactElement;
};

const disponivel = (secao: SecaoFicha) => Boolean(secao.compor);
type EstadoFicha = {
  ativa: boolean;
  atual: SecaoFicha | null;
  pendente: boolean;
  geracao: number;
  vazia: boolean;
};

export function secaoInicialDaFicha(
  secoes: readonly SecaoFicha[],
  preferida?: string,
): string | undefined {
  return (secoes.find((secao) => secao.id === preferida) ?? secoes[0])?.id;
}

export function TelaFicha({
  paciente,
  secoes,
  primarias,
  nivelTitulo = 1,
  confirmar,
  acoesEquipe,
  aoAbrirDestino,
  consultarRetrato,
  aoRecusarRetrato,
  aoSelecionar,
  aoVoltar,
  comando,
}: OpcoesFicha & { comando: Ref<Ficha> }) {
  const [selecionada, definirSelecionada] = useState('');
  const [abaFocavel, definirAbaFocavel] = useState('');
  const [limiteAbas, definirLimiteAbas] = useState(Number.POSITIVE_INFINITY);
  const [grupoAberto, definirGrupoAberto] = useState<string>();
  const [configuracaoAberta, definirConfiguracaoAberta] = useState(false);
  const [conteudo, definirConteudo] = useState<Conteudo | null>(null);
  const estado = useRef<EstadoFicha>({
    ativa: true,
    atual: null,
    pendente: false,
    geracao: 0,
    vazia: true,
  }).current;
  const titulo = useRef<HTMLHeadingElement>(null);
  const acolhimentoPortal = useRef<HTMLDivElement>(null);
  const atalhosPortal = useRef<HTMLDivElement>(null);
  const avisosPortal = useRef<HTMLDivElement>(null);
  const fotoPortal = useRef<HTMLDivElement>(null);
  const etiquetasPortal = useRef<HTMLDivElement>(null);
  const estruturaPortal = secoes.some((secao) => secao.id === selecionada && secao.portalFamiliar);
  const painel = useRef<HTMLDivElement>(null);
  const navegacao = useRef<HTMLDivElement>(null);
  const medidas = useRef<HTMLDivElement>(null);
  const focoAoRecolher = useRef<Element | null>(null);
  const seletorConfiguracao = useRef<HTMLButtonElement>(null);
  const mais = useRef<HTMLDetailsElement>(null);
  const botoes = useRef(new Map<string, HTMLButtonElement>()).current;
  const porId = new Map(secoes.map((secao) => [secao.id, secao]));
  const equipe = porId.has('visao');
  const identificacao = identificarCaso(paciente.nome);
  const primariosEncontrados = (primarias ?? [])
    .map((id) => porId.get(id))
    .filter((secao): secao is SecaoFicha => secao !== undefined);
  const noGuia = porId.get(selecionada)?.guiaCadastro;
  const secoesDoIndice = secoes.filter(
    (secao) => !secao.guiaCadastro && (!secao.destinoPortal || secao.id === selecionada),
  );
  const configuracoes = equipe
    ? idsConfiguracao.flatMap((id) => {
        const secao = secoesDoIndice.find((item) => item.id === id);
        return secao ? [secao] : [];
      })
    : [];
  const configuracaoAtual = configuracoes.find(({ id }) => id === selecionada);
  const entradaConfiguracao = configuracaoAtual ?? configuracoes[0];
  const primariasCandidatas = (
    primariosEncontrados.length ? primariosEncontrados : secoesDoIndice
  ).filter((secao) => !configuracoes.includes(secao));
  const grupoPrimario = equipe ? primariasCandidatas.slice(0, limiteAbas) : primariasCandidatas;
  const recolhidas = equipe ? primariasCandidatas.slice(limiteAbas) : [];
  const secundarias = secoesDoIndice.filter(
    (secao) => !primariasCandidatas.includes(secao) && !configuracoes.includes(secao),
  );
  const temMais = Boolean(entradaConfiguracao || secundarias.length || recolhidas.length);

  // Mede as mesmas abas e o botão Mais com o CSS e a fonte em uso, inclusive após redimensionar.
  useLayoutEffect(() => {
    if (!equipe) return;
    const faixa = navegacao.current;
    const regua = medidas.current;
    if (!faixa || !regua || typeof ResizeObserver === 'undefined') return;
    const atualizar = () => {
      if (!faixa.clientWidth) return;
      const botaoMais = regua.lastElementChild;
      const abas = Array.from(regua.children).slice(0, -1);
      if (!botaoMais || !abas.length) return;
      const inicio = regua.getBoundingClientRect().left;
      const finais = abas.map((aba) => aba.getBoundingClientRect().right - inicio);
      const precisaDeMais =
        botaoMais.hasAttribute('data-necessario') || (finais.at(-1) ?? 0) > faixa.clientWidth;
      const gap = Number.parseFloat(getComputedStyle(faixa).columnGap) || 0;
      const largura =
        faixa.clientWidth - (precisaDeMais ? botaoMais.getBoundingClientRect().width + gap : 0);
      const primeiraSemEspaco = finais.findIndex((fim) => fim > largura);
      const limite =
        primeiraSemEspaco < 0 ? Number.POSITIVE_INFINITY : Math.max(1, primeiraSemEspaco);
      const foco = document.activeElement;
      if (foco && Array.from(faixa.querySelectorAll('[role="tab"]')).indexOf(foco) >= limite) {
        focoAoRecolher.current = foco;
      }
      definirLimiteAbas(limite);
    };
    atualizar();
    const observar = new ResizeObserver(atualizar);
    observar.observe(faixa);
    observar.observe(regua);
    return () => observar.disconnect();
  }, [equipe]);

  useLayoutEffect(() => {
    const foco = focoAoRecolher.current;
    focoAoRecolher.current = null;
    if (foco && !foco.isConnected && document.activeElement === document.body) {
      mais.current?.querySelector('summary')?.focus({ preventScroll: true });
    }
  });

  const atalhosEquipe = (Object.keys(acoesCabecalho) as (keyof typeof acoesCabecalho)[]).filter(
    (acao) => {
      const secao = acoesCabecalho[acao].secao;
      return acoesEquipe?.includes(acao) && (!secao || Boolean(porId.get(secao)?.compor));
    },
  );
  const botoesEquipe = aoAbrirDestino
    ? atalhosEquipe.map((acao) => {
        const { rotulo, Icone } = acoesCabecalho[acao];
        return (
          <Botao
            key={acao}
            peso={acao === 'registrar-evolucao' ? 'principal' : 'secundario'}
            aoAtivar={() => aoAbrirDestino(acao)}
          >
            <Icone size={16} className="shrink-0" aria-hidden="true" />
            {rotulo}
          </Botao>
        );
      })
    : [];
  const atalhos = secoes
    .filter((secao) => rotulosAtalhos[secao.id] && disponivel(secao))
    .slice(0, 2);
  const Titulo = nivelTitulo === 2 ? 'h2' : 'h1';
  const mensagemAtual = () => estado.atual?.descarte ?? descartePadrao;

  const descartar = useCallback(() => {
    estado.geracao += 1;
    estado.pendente = false;
    estado.vazia = true;
  }, [estado]);

  useLayoutEffect(() => {
    estado.ativa = true;
    return () => {
      estado.ativa = false;
      descartar();
    };
  }, [estado, descartar]);

  function montarConteudo(secao: SecaoFicha) {
    const geracao = ++estado.geracao;
    estado.vazia = false;
    const mostrar = (fase: Conteudo['fase'], geracaoDoNo = geracao, tela?: ReactElement) => {
      flushSync(() =>
        definirConteudo({ secao, geracao: geracaoDoNo, fase, ...(tela ? { tela } : {}) }),
      );
    };
    mostrar(secao.compor ? 'carregando' : 'pronta');
    const estaAtiva = () => estado.ativa && estado.geracao === geracao;
    const falhar = () => {
      if (estaAtiva()) mostrar('falha', ++estado.geracao);
    };
    const aoAlterarPendencia = (pendente: boolean) => {
      if (estaAtiva()) estado.pendente = pendente;
    };
    if (!secao.compor) return;
    try {
      const acolhimento = acolhimentoPortal.current;
      const atalhosDoPortal = atalhosPortal.current;
      const avisos = avisosPortal.current;
      const foto = fotoPortal.current;
      const etiquetas = etiquetasPortal.current;
      const pontos =
        secao.portalFamiliar && acolhimento && atalhosDoPortal && avisos && foto && etiquetas
          ? { acolhimento, atalhos: atalhosDoPortal, avisos, foto, etiquetas }
          : undefined;
      void secao.compor(aoAlterarPendencia, pontos).then((tela) => {
        if (estaAtiva()) mostrar('pronta', geracao, tela);
      }, falhar);
    } catch {
      falhar();
    }
  }

  async function selecionar(id: string, { confirmar: perguntar = true } = {}) {
    const secao = porId.get(id);
    if (!estado.ativa || !secao) return false;
    if (estado.atual?.id === id) return true;
    const origem = estado.geracao;
    if (perguntar && estado.pendente && !(await confirmar(mensagemAtual()))) return false;
    if (!estado.ativa || estado.geracao !== origem) return false;
    descartar();
    estado.atual = secao;
    const secundaria = !grupoPrimario.includes(secao);
    definirConfiguracaoAberta(false);
    flushSync(() => {
      definirSelecionada(id);
      definirAbaFocavel(secundaria ? (grupoPrimario[0]?.id ?? '') : id);
    });
    if (mais.current) mais.current.open = secundaria && !equipe;
    if (equipe) definirGrupoAberto(undefined);
    if (!secundaria || !equipe)
      botoes.get(id)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    montarConteudo(secao);
    aoSelecionar(id);
    return true;
  }

  // "Mais" da equipe se sobrepõe ao conteúdo: um toque fora o fecha, como um menu.
  useEffect(() => {
    if (!equipe) return;
    const fecharFora = (evento: PointerEvent) => {
      const indice = mais.current;
      const alvo = evento.target as Element;
      // Toque num diálogo (ex.: confirmar descarte) não é "fora": o diálogo devolve o foco aqui.
      if (indice?.open && !indice.contains(alvo) && !alvo.closest?.('[role="dialog"]'))
        indice.open = false;
    };
    document.addEventListener('pointerdown', fecharFora);
    return () => document.removeEventListener('pointerdown', fecharFora);
  }, [equipe]);

  // Foco que sai do "Mais" aberto (Tab além do último item) não pode ficar escondido sob ele.
  function fecharMaisAoSairFoco(evento: FocusEvent<HTMLDetailsElement>) {
    const indice = mais.current;
    const destino = evento.relatedTarget;
    if (indice?.open && destino instanceof Node && !indice.contains(destino)) {
      if (!(destino instanceof Element && destino.closest('[role="dialog"]'))) indice.open = false;
    }
  }

  function fecharMaisComEsc(evento: KeyboardEvent<HTMLDetailsElement>) {
    const indice = mais.current;
    if (evento.key !== 'Escape' || !indice?.open) return;
    evento.preventDefault();
    indice.open = false;
    definirGrupoAberto(undefined);
    indice.querySelector('summary')?.focus();
  }

  useImperativeHandle(comando, () => ({
    secaoAtual: () => estado.atual?.id ?? '',
    pendencia: () =>
      estado.atual && estado.pendente
        ? { secao: estado.atual.id, mensagem: mensagemAtual() }
        : null,
    selecionar,
    limparSecao() {
      descartar();
      flushSync(() => definirConteudo(null));
    },
    remontarSecao() {
      if (estado.ativa && estado.atual && estado.vazia) montarConteudo(estado.atual);
    },
    secaoVazia: () => estado.vazia,
    focarTitulo: () => titulo.current?.focus(),
    desmontar() {
      estado.ativa = false;
      descartar();
    },
  }));

  function moverFoco(evento: KeyboardEvent<HTMLDivElement>) {
    const ordem = grupoPrimario.map(({ id }) => botoes.get(id));
    const foco = ordem.findIndex((botao) => botao === document.activeElement);
    if (foco < 0) return;
    let indice: number;
    switch (evento.key) {
      case 'ArrowRight':
        indice = (foco + 1) % ordem.length;
        break;
      case 'ArrowLeft':
        indice = (foco - 1 + ordem.length) % ordem.length;
        break;
      case 'Home':
        indice = 0;
        break;
      case 'End':
        indice = ordem.length - 1;
        break;
      default:
        return;
    }
    evento.preventDefault();
    const proximo = ordem[indice];
    const secao = grupoPrimario[indice];
    if (proximo && secao) {
      flushSync(() => definirAbaFocavel(secao.id));
      proximo.focus();
    }
  }

  function escolher(id: string, secundario: boolean) {
    void selecionar(id).then((mudou) => {
      if (mudou && equipe && secundario) {
        if (mais.current) mais.current.open = false;
        definirGrupoAberto(undefined);
        definirConfiguracaoAberta(false);
        painel.current?.focus();
      } else if (!mudou && estado.atual) {
        const atual = botoes.get(estado.atual.id);
        const ocultoNoMenu = atual?.closest('details:not([open]), [hidden]');
        const seletor = seletorConfiguracao.current;
        const ocultoNaConfiguracao =
          seletor && !configuracaoAberta && getComputedStyle(seletor).display !== 'none';
        if (equipe && (ocultoNoMenu || ocultoNaConfiguracao)) {
          (configuracaoAtual
            ? seletorConfiguracao.current
            : mais.current?.querySelector('summary')
          )?.focus();
        } else {
          atual?.focus();
        }
      }
    });
  }

  function rotuloAba(secao: SecaoFicha) {
    return (
      <>
        {rotuloDaSecao(secao)}
        {disponivel(secao) ? null : (
          <>
            {' '}
            <MarcaEstado tom="suave">em breve</MarcaEstado>
          </>
        )}
      </>
    );
  }

  const abaVisivel =
    grupoPrimario.find(({ id }) => id === abaFocavel) ??
    grupoPrimario.find(({ id }) => id === selecionada) ??
    grupoPrimario[0];
  const classeAba = juntar(classeAbaFicha, equipe && 'ficha-equipe-aba');
  const classeResumo = classesBotao({
    peso: 'discreto',
    className: 'my-sistema-1 list-none [&::-webkit-details-marker]:hidden',
  });
  function aba(secao: SecaoFicha, secundaria: boolean) {
    const ativa = selecionada === secao.id;
    return (
      <button
        type="button"
        key={secao.id}
        id={`ficha-aba-${secao.id}`}
        className={classeAba}
        aria-controls="ficha-painel"
        role={secundaria ? undefined : 'tab'}
        aria-current={secundaria ? ativa : undefined}
        aria-selected={secundaria ? undefined : ativa}
        tabIndex={secundaria ? undefined : abaVisivel === secao ? 0 : -1}
        ref={(botao) => {
          if (botao) botoes.set(secao.id, botao);
          else botoes.delete(secao.id);
        }}
        onClick={() => escolher(secao.id, secundaria)}
      >
        {rotuloAba(secao)}
      </button>
    );
  }

  const maisAtivo = equipe && !!selecionada && !grupoPrimario.some(({ id }) => id === selecionada);
  const outrosDestinos = secundarias.filter(
    ({ id }) => !gruposSecoes.some((grupo) => grupo.ids.includes(id)),
  );
  const grupos = [
    { id: 'abas', rotulo: 'Seções da ficha', destinos: recolhidas },
    ...gruposSecoes.map(({ rotulo, ids }, indice) => ({
      id: `grupo-${indice}`,
      rotulo,
      destinos: secundarias.filter(({ id }) => ids.includes(id)),
    })),
    { id: 'outras', rotulo: 'Outras seções', destinos: outrosDestinos },
  ];

  function voltar() {
    void (async () => {
      const origem = estado.geracao;
      if (estado.pendente && !(await confirmar(mensagemAtual()))) return;
      if (estado.ativa && estado.geracao === origem) aoVoltar();
    })();
  }

  const acaoVoltar = (
    <Botao
      id="ficha-voltar"
      rotuloLeitura={estruturaPortal ? 'Voltar para a lista' : undefined}
      className="max-w-full justify-self-start"
      peso="discreto"
      aoAtivar={voltar}
    >
      <ArrowLeft aria-hidden="true" size={16} />
      {equipe ? 'Voltar aos casos' : estruturaPortal ? 'Voltar' : 'Voltar para a lista'}
    </Botao>
  );

  const painelDaSecao = (
    <div
      ref={painel}
      className="min-w-0 pt-sistema-5 pb-sistema-2 focus-visible:[outline-offset:var(--recuo-foco)] lateral:pt-sistema-6"
      id="ficha-painel"
      role={noGuia ? 'region' : 'tabpanel'}
      tabIndex={0}
      aria-label={noGuia ? 'Cadastro guiado' : undefined}
      aria-labelledby={!noGuia && selecionada ? `ficha-aba-${selecionada}` : undefined}
    >
      {conteudo ? (
        <div
          key={conteudo.geracao}
          className="min-w-0 animate-[mov-entrada-troca_var(--mov-troca)_var(--curva-entrada)]"
          data-secao={conteudo.secao.id}
          aria-busy={conteudo.fase === 'carregando' || undefined}
        >
          {conteudo.fase === 'falha' ? (
            equipe ? (
              <EstadoErro
                titulo="Não foi possível abrir esta seção."
                acao={
                  <Botao peso="secundario" aoAtivar={() => montarConteudo(conteudo.secao)}>
                    Tentar novamente
                  </Botao>
                }
              />
            ) : (
              <p className="text-sistema-erro">
                Não foi possível abrir esta seção. Tente novamente.
              </p>
            )
          ) : conteudo.tela ? (
            <LimiteErroPainel
              aoFalhar={() => {
                if (estado.geracao === conteudo.geracao) {
                  estado.geracao += 1;
                  estado.pendente = false;
                }
              }}
              aoTentarNovamente={() => {
                if (estado.atual?.id !== conteudo.secao.id) return;
                descartar();
                montarConteudo(conteudo.secao);
              }}
            >
              {conteudo.tela}
            </LimiteErroPainel>
          ) : disponivel(conteudo.secao) ? (
            equipe ? (
              <Esqueleto ocupado />
            ) : null
          ) : (
            <>
              <h2>{rotuloDaSecao(conteudo.secao)}: em breve</h2>
              <p>
                Esta seção ainda não está disponível nesta versão. Nada foi registrado nem enviado
                aqui.
              </p>
            </>
          )}
        </div>
      ) : null}
    </div>
  );

  return (
    <>
      {estruturaPortal ? <div ref={acolhimentoPortal} data-portal-acolhimento /> : null}
      <header
        className={equipe ? 'ficha-equipe-cabecalho' : 'mb-sistema-5 grid min-w-0 gap-sistema-3'}
        data-portal-identidade={estruturaPortal || undefined}
      >
        {!estruturaPortal ? acaoVoltar : null}
        <div
          className={
            equipe
              ? 'ficha-equipe-identidade'
              : 'grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-sistema-3 lateral:grid-cols-[auto_minmax(0,1fr)_minmax(0,auto)]'
          }
        >
          {estruturaPortal ? <div ref={fotoPortal} data-portal-foto /> : null}
          {equipe && consultarRetrato ? (
            <RetratoEquipe
              key={paciente.id}
              nome={nomeExibicao(paciente.nome)}
              consultar={consultarRetrato}
              aoRecusar={aoRecusarRetrato}
            />
          ) : (
            <span
              data-portal-iniciais={estruturaPortal || undefined}
              className="inline-grid size-10 place-items-center rounded-avatar bg-sistema-hoje text-meta font-semibold text-sistema-acao lateral:size-14 lateral:text-item"
              aria-hidden="true"
            >
              {iniciais(paciente.nome)}
            </span>
          )}
          <div className="grid min-w-0 gap-sistema-1">
            <Titulo
              id="ficha-title"
              className={
                equipe
                  ? 'm-0 wrap-anywhere font-serifada text-pagina lateral:text-pagina-desktop'
                  : 'm-0 wrap-anywhere font-sans text-secao'
              }
              ref={titulo}
              tabIndex={-1}
            >
              {equipe && identificacao.codigo ? (
                <>
                  {identificacao.nome}
                  <span className="block font-sans text-meta text-sistema-texto-secundario">
                    {identificacao.codigo}
                  </span>
                </>
              ) : (
                nomeExibicao(paciente.nome)
              )}
            </Titulo>
            {!equipe ||
            (paciente.nome_preferencia && paciente.nome_preferencia !== paciente.nome) ? (
              <p className="m-0 wrap-anywhere text-corpo text-sistema-texto-secundario">
                {paciente.nome_preferencia
                  ? `Nome de preferência: ${rotuloExibicao(paciente.nome_preferencia)}`
                  : 'Nome de preferência não informado'}
              </p>
            ) : null}
            {estruturaPortal ? <div ref={etiquetasPortal} data-portal-etiquetas /> : null}
            {paciente.situacao ? (
              <MarcaEstado
                className="mt-sistema-1 justify-self-start"
                data-situacao={paciente.situacao}
              >
                {rotulosSituacao[paciente.situacao]}
              </MarcaEstado>
            ) : null}
          </div>
          {equipe ? (
            !noGuia && botoesEquipe.length ? (
              <>
                <div className="ficha-equipe-acoes ficha-equipe-acoes-amplas">{botoesEquipe}</div>
                <div className="ficha-equipe-acoes ficha-equipe-acoes-compactas">
                  {botoesEquipe[0]}
                  {botoesEquipe.length > 1 ? (
                    <details className="group ficha-equipe-acoes-secundarias" key={selecionada}>
                      <summary
                        className={classesBotao({
                          peso: 'discreto',
                          className: 'list-none [&::-webkit-details-marker]:hidden',
                        })}
                      >
                        Mais ações
                        <ChevronDown
                          aria-hidden="true"
                          size={16}
                          className="shrink-0 group-open:rotate-180"
                        />
                      </summary>
                      <div>{botoesEquipe.slice(1)}</div>
                    </details>
                  ) : null}
                </div>
              </>
            ) : null
          ) : atalhos.length ? (
            <div className="col-span-full flex min-w-0 flex-wrap gap-sistema-2 lateral:col-span-1">
              {atalhos.map((secao) => (
                <Botao key={secao.id} peso="secundario" aoAtivar={() => void selecionar(secao.id)}>
                  {secao.rotuloAtalho ?? rotulosAtalhos[secao.id]}
                </Botao>
              ))}
            </div>
          ) : null}
        </div>
        {estruturaPortal ? <div ref={atalhosPortal} data-portal-atalhos /> : null}
      </header>
      {estruturaPortal ? <div ref={avisosPortal} data-portal-avisos /> : null}
      <div
        ref={navegacao}
        className={noGuia ? 'hidden' : equipe ? 'ficha-equipe-navegacao' : undefined}
        data-portal-indice={estruturaPortal || undefined}
      >
        {estruturaPortal ? acaoVoltar : null}
        <div
          className={
            equipe
              ? 'ficha-equipe-abas'
              : 'flex min-w-0 flex-wrap gap-x-sistema-1 border-b border-sistema-divisor'
          }
          role="tablist"
          aria-label="Seções da ficha"
          onKeyDown={moverFoco}
        >
          {grupoPrimario.map((secao) => aba(secao, false))}
        </div>
        {equipe ? (
          <div className="ficha-equipe-regua" aria-hidden="true">
            <div className="ficha-equipe-medidas" ref={medidas}>
              {primariasCandidatas.map((secao) => (
                <span key={secao.id} className={classeAba}>
                  {rotuloAba(secao)}
                </span>
              ))}
              <span
                className={`ficha-equipe-resumo ${classeResumo}`}
                data-necessario={Boolean(entradaConfiguracao || secundarias.length) || undefined}
              >
                Seções <ChevronDown aria-hidden="true" size={16} />
              </span>
            </div>
          </div>
        ) : null}
        {temMais ? (
          <details
            id="ficha-mais-secoes"
            className={
              equipe ? 'group ficha-equipe-indice' : 'group border-b border-sistema-divisor'
            }
            ref={mais}
            onKeyDown={equipe ? fecharMaisComEsc : undefined}
            onBlur={equipe ? fecharMaisAoSairFoco : undefined}
            onToggle={
              equipe
                ? (evento) => {
                    if (!evento.currentTarget.open) definirGrupoAberto(undefined);
                  }
                : undefined
            }
          >
            <summary
              data-ativo={maisAtivo || undefined}
              className={juntar(classeResumo, equipe && 'ficha-equipe-resumo')}
            >
              {equipe ? 'Seções' : 'Mais seções'}
              <ChevronDown
                aria-hidden="true"
                size={16}
                className="shrink-0 group-open:rotate-180"
              />
            </summary>
            {equipe ? (
              // No WebKit, o ancestral recebe foco no toque ou clique. -1 mantém o foco dentro de Mais sem parada de Tab.
              <div className="ficha-equipe-grupos" tabIndex={-1}>
                {entradaConfiguracao ? (
                  <button
                    type="button"
                    className={`${classeAba} ficha-equipe-entrada-configuracao`}
                    aria-controls="ficha-painel"
                    onClick={() => escolher(entradaConfiguracao.id, true)}
                  >
                    Configuração do caso
                    <ChevronDown size={16} aria-hidden="true" className="-rotate-90" />
                  </button>
                ) : null}
                {grupos
                  .filter(({ destinos }) => destinos.length)
                  .map(({ id, rotulo, destinos }) => {
                    const aberto = grupoAberto === id;
                    return (
                      <div key={id}>
                        <button
                          type="button"
                          className={`${classeAba} ficha-equipe-grupo`}
                          aria-expanded={aberto}
                          aria-controls={`ficha-mais-${id}`}
                          onClick={() => definirGrupoAberto(aberto ? undefined : id)}
                        >
                          {rotulo}
                          <ChevronDown
                            size={16}
                            aria-hidden="true"
                            className={aberto ? 'rotate-180' : undefined}
                          />
                        </button>
                        <div
                          id={`ficha-mais-${id}`}
                          className="ficha-equipe-destinos"
                          hidden={!aberto}
                        >
                          {destinos.map((secao) => aba(secao, true))}
                        </div>
                      </div>
                    );
                  })}
              </div>
            ) : (
              <div className="flex min-w-0 flex-wrap gap-x-sistema-1 pb-sistema-3">
                {secundarias.map((secao) => aba(secao, true))}
              </div>
            )}
          </details>
        ) : null}
      </div>
      {configuracaoAtual ? (
        <div className="ficha-equipe-configuracao">
          <nav
            className="ficha-equipe-subnav"
            aria-label="Configuração do caso"
            onKeyDown={(evento) => {
              if (evento.key === 'Escape' && configuracaoAberta) {
                evento.preventDefault();
                definirConfiguracaoAberta(false);
                seletorConfiguracao.current?.focus();
              }
            }}
          >
            <h2>Configuração do caso</h2>
            <button
              type="button"
              ref={seletorConfiguracao}
              className={classeAba}
              aria-expanded={configuracaoAberta}
              aria-controls="ficha-configuracao-secoes"
              onClick={() => definirConfiguracaoAberta(!configuracaoAberta)}
            >
              <span>
                <small>Configuração do caso</small>
                {rotuloDaSecao(configuracaoAtual)}
              </span>
              <ChevronDown
                size={16}
                aria-hidden="true"
                className={configuracaoAberta ? 'rotate-180' : undefined}
              />
            </button>
            <div id="ficha-configuracao-secoes" className="ficha-equipe-configuracao-secoes">
              {configuracoes.map((secao) => aba(secao, true))}
            </div>
          </nav>
          {painelDaSecao}
        </div>
      ) : (
        painelDaSecao
      )}
    </>
  );
}
