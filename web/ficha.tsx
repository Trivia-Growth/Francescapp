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
import { iniciais, type Ficha, type OpcoesFicha, type SecaoFicha } from './ficha-paciente.js';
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

/** Grupos de "Mais" na ficha da equipe: só as seções fora das abas fixas, cada uma num lugar.
 * A dica diz para que serve o grupo, para quem procura sem saber o nome da seção. */
const gruposSecoes = [
  {
    rotulo: 'Acompanhamento',
    dica: 'Orientações dadas e encaminhamentos feitos.',
    ids: ['visao', 'linha-tempo', 'diario', 'pendencias', 'orientacoes', 'encaminhamentos'],
  },
  {
    rotulo: 'Plano e contexto',
    dica: 'História, saúde, crise e quem apoia a pessoa.',
    ids: ['plano', 'anamnese', 'saude', 'crise', 'contexto', 'rede'],
  },
  {
    rotulo: 'Trabalho e plantão',
    dica: 'Turnos, escala e o que foi feito no cuidado.',
    ids: ['tarefas', 'meu-turno', 'execucao-cuidado', 'escala-turnos'],
  },
  {
    rotulo: 'Documentos e relatórios',
    dica: 'Relatório à família e cópia dos dados do caso.',
    ids: ['documentos', 'relatorio-mensal', 'exportacao'],
  },
  {
    rotulo: 'Gestão do caso',
    dica: 'Cadastro, quem tem acesso e responsáveis.',
    ids: ['cadastro', 'equipe', 'acesso-familia', 'gestao-caso'],
  },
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
  const mais = useRef<HTMLDetailsElement>(null);
  const botoes = useRef(new Map<string, HTMLButtonElement>()).current;
  const porId = new Map(secoes.map((secao) => [secao.id, secao]));
  const equipe = porId.has('visao');
  const primariosEncontrados = (primarias ?? [])
    .map((id) => porId.get(id))
    .filter((secao): secao is SecaoFicha => secao !== undefined);
  const noGuia = porId.get(selecionada)?.guiaCadastro;
  const secoesDoIndice = secoes.filter(
    (secao) => !secao.guiaCadastro && (!secao.destinoPortal || secao.id === selecionada),
  );
  const grupoPrimario = primariosEncontrados.length ? primariosEncontrados : secoesDoIndice;
  const secundarias = secoesDoIndice.filter((secao) => !grupoPrimario.includes(secao));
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
    const secundaria = secundarias.includes(secao);
    flushSync(() => {
      definirSelecionada(id);
      definirAbaFocavel(secundaria ? (grupoPrimario[0]?.id ?? '') : id);
    });
    if (mais.current) mais.current.open = secundaria && !equipe;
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

  function aba(secao: SecaoFicha, secundaria: boolean) {
    const ativa = selecionada === secao.id;
    return (
      <button
        type="button"
        key={secao.id}
        id={`ficha-aba-${secao.id}`}
        className={juntar(classeAbaFicha, equipe && 'ficha-equipe-aba')}
        aria-controls="ficha-painel"
        role={secundaria ? undefined : 'tab'}
        aria-current={secundaria ? ativa : undefined}
        aria-selected={secundaria ? undefined : ativa}
        tabIndex={secundaria ? undefined : abaFocavel === secao.id ? 0 : -1}
        ref={(botao) => {
          if (botao) botoes.set(secao.id, botao);
          else botoes.delete(secao.id);
        }}
        onClick={() =>
          void selecionar(secao.id).then((mudou) => {
            if (mudou && equipe && secundaria) {
              // Também quando a seção escolhida já era a aberta: "Mais" fecha com a escolha.
              if (mais.current) mais.current.open = false;
              painel.current?.focus();
            } else if (!mudou && estado.atual) {
              const atual = botoes.get(estado.atual.id);
              const escondido =
                equipe && atual && mais.current?.contains(atual) && !mais.current.open;
              (escondido ? mais.current?.querySelector('summary') : atual)?.focus();
            }
          })
        }
      >
        {rotuloDaSecao(secao)}
        {disponivel(secao) ? null : (
          <>
            {' '}
            <MarcaEstado tom="suave">em breve</MarcaEstado>
          </>
        )}
      </button>
    );
  }

  const secaoAtual = porId.get(selecionada);
  const destinosIndice = secundarias;
  const maisAtivo = equipe && secaoAtual !== undefined && secundarias.includes(secaoAtual);
  const outrosDestinos = destinosIndice.filter(
    ({ id }) => !gruposSecoes.some((grupo) => grupo.ids.includes(id)),
  );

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
              nome={paciente.nome}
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
              {paciente.nome}
            </Titulo>
            {!equipe ||
            (paciente.nome_preferencia && paciente.nome_preferencia !== paciente.nome) ? (
              <p className="m-0 wrap-anywhere text-corpo text-sistema-texto-secundario">
                {paciente.nome_preferencia
                  ? `Nome de preferência: ${paciente.nome_preferencia}`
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
        {destinosIndice.length ? (
          <details
            id="ficha-mais-secoes"
            className={
              equipe ? 'group ficha-equipe-indice' : 'group border-b border-sistema-divisor'
            }
            ref={mais}
            onKeyDown={equipe ? fecharMaisComEsc : undefined}
            onBlur={equipe ? fecharMaisAoSairFoco : undefined}
          >
            <summary
              data-ativo={maisAtivo || undefined}
              className={classesBotao({
                peso: 'discreto',
                className: 'my-sistema-1 list-none [&::-webkit-details-marker]:hidden',
              })}
            >
              <span>
                {equipe ? 'Mais' : 'Mais seções'}
                {maisAtivo && secaoAtual ? ` · ${rotuloDaSecao(secaoAtual)}` : null}
              </span>
              <ChevronDown
                aria-hidden="true"
                size={16}
                className="shrink-0 group-open:rotate-180"
              />
            </summary>
            {equipe ? (
              /* O WebKit foca o ancestral antes do clique por toque ou mouse. -1 evita uma parada de Tab. */
              <div className="ficha-equipe-grupos" tabIndex={-1}>
                {gruposSecoes.map(({ rotulo, dica, ids }) => {
                  const destinos = destinosIndice.filter(({ id }) => ids.includes(id));
                  return destinos.length ? (
                    <fieldset key={rotulo}>
                      <legend>{rotulo}</legend>
                      <p className="ficha-equipe-dica">{dica}</p>
                      {destinos.map((secao) => aba(secao, true))}
                    </fieldset>
                  ) : null;
                })}
                {outrosDestinos.length ? (
                  <fieldset>
                    <legend>Outras seções</legend>
                    {outrosDestinos.map((secao) => aba(secao, true))}
                  </fieldset>
                ) : null}
              </div>
            ) : (
              <div className="flex min-w-0 flex-wrap gap-x-sistema-1 pb-sistema-3">
                {secundarias.map((secao) => aba(secao, true))}
              </div>
            )}
          </details>
        ) : null}
      </div>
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
    </>
  );
}
