import { uuidSchema } from '../packages/contracts/src/comum.js';
import {
  normalizarTermoBusca,
  type ConsultaBusca,
  type RespostaBusca,
  type TipoBusca,
} from '../packages/contracts/src/busca-global.js';
import * as Dialog from '@radix-ui/react-dialog';
import {
  Bell,
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  Download,
  Ellipsis,
  FileText,
  HandCoins,
  HeartHandshake,
  House,
  LayoutDashboard,
  type LucideIcon,
  LogOut,
  Menu,
  MessageSquareText,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  ReceiptText,
  Search,
  Shield,
  UserCog,
  UserRound,
  UsersRound,
  Wallet,
  X,
  CalendarRange,
  BookUser,
  ListChecks,
} from 'lucide-react';
import {
  type KeyboardEvent as EventoTecladoReact,
  type MouseEvent,
  type Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';
import assinatura from './assets/francescato-assinatura-branca.png';
import { ROTA_PENDENCIAS, ROTA_REVISOES } from './atalhos-caso.js';
import { useAnotacoesAjustes } from './anotacoes-ajustes-casca.js';
import { telaAnotacao } from './anotacoes-ajustes.js';
import { TelaAvisos, type ServicoAvisos } from './avisos.js';
import { useTravaRolagem } from './componentes/ui/trava-rolagem.js';
import { hashFicha, lerRotaFicha } from './ficha-paciente.js';
import { AvatarConta, MinhaFoto, type ServicoFotoConta } from './foto-perfil.js';
import {
  abaDaRotaFinanceira,
  assinarRota,
  destinosFinanceiro,
  ROTA_FINANCEIRO,
} from './navegacao-financeiro.js';

const destinos = {
  home: { id: 'home', hash: '#home', rotulo: 'Seu dia', Icone: House },
  agenda: { id: 'agenda', hash: '#agenda', rotulo: 'Agenda', Icone: CalendarDays },
  carteira: {
    id: 'carteira',
    hash: '#carteira',
    rotulo: 'Casos',
    Icone: UsersRound,
  },
  administracao: {
    id: 'administracao',
    hash: '#administracao/configuracao',
    rotulo: 'Administração',
    Icone: Shield,
  },
  regras: { id: 'regras', hash: '#regras', rotulo: 'Como funciona', Icone: BookOpen },
} as const;
const secoesContextuais = [
  { id: 'visao', rotulo: 'Visão do caso', Icone: LayoutDashboard },
  { id: 'diario', rotulo: 'Diário', Icone: NotebookPen },
  { id: 'pendencias', rotulo: 'Pendências', Icone: Bell },
  { id: 'tarefas', rotulo: 'Tarefas', Icone: ClipboardCheck },
  { id: 'documentos', rotulo: 'Documentos', Icone: FileText },
  { id: 'plano', rotulo: 'Plano de cuidado', Icone: HeartHandshake },
  { id: 'orientacoes', rotulo: 'Orientações', Icone: MessageSquareText },
  { id: 'relatorios-turno', rotulo: 'Relatórios do cuidado', Icone: ClipboardList },
  { id: 'relatorio-mensal', rotulo: 'Relatório à família', Icone: FileText },
  { id: 'meu-turno', rotulo: 'Meu turno', Icone: ClipboardList },
  { id: 'execucao-cuidado', rotulo: 'Execução e relatórios', Icone: ClipboardList },
  { id: 'rede', rotulo: 'Rede de cuidado', Icone: UsersRound },
] as const;
/** Gestão do caso (decisão D3 de 04/12): aparece para quem a Ficha oferece estas seções. */
const secoesGestao = [
  { id: 'cadastro', rotulo: 'Cadastro', Icone: UserCog },
  { id: 'equipe', rotulo: 'Equipe com acesso', Icone: UsersRound },
  { id: 'acesso-familia', rotulo: 'Acesso da família', Icone: HeartHandshake },
  { id: 'exportacao', rotulo: 'Exportação', Icone: Download },
] as const;

type LinkCasca = {
  id: string;
  rotulo: string;
  Icone: LucideIcon;
  ativo?: boolean;
  contextual?: boolean;
  /** Rótulo visível na barra do celular, quando o completo não cabe. */
  curto?: string;
  /** Só na lateral e em "Mais", fora da barra inferior do celular. */
  foraDaBarra?: boolean;
} & ({ hash: string; executar?: never } | { hash?: never; executar: () => void });

type SeguirLink = (
  evento: MouseEvent<HTMLAnchorElement>,
  hash: string,
  antesDeNavegar?: () => void,
) => void;

export type DestinoCasca = keyof typeof destinos;
export type EntradaFamiliar = 'sem-vinculo' | 'escolher' | { id: string };
export type EstadoNavegacao = {
  visivel: boolean;
  destino: DestinoCasca;
  home: boolean;
  coordenacao?: boolean;
  administracao: boolean;
  perfil: string;
  pessoa: string;
  area: string;
  rota?: string;
  revisaoAcesso?: number;
  contaAnotacoes?: string;
  sessaoAnotacoes?: string;
  fotoConta?: { identidade: string; servico: ServicoFotoConta };
  areaAdministrativa?: string;
  entradaAdministracao?: string;
  cadastro?: boolean;
  agenda?: 'abrir' | 'configurar';
  avisos: {
    identidade: string;
    revisao: number;
    servico: ServicoAvisos;
    aoConcluir?: () => void;
  } | null;
  familia?: boolean;
  /** Só da primeira página familiar confirmada, com o cursor original. */
  entradaFamiliar?: EntradaFamiliar | null;
  /** Só depois de validar o caso. As seções vêm do mesmo mapa que monta a Ficha. */
  caso?: { id: string; secoes: readonly string[]; secao: string } | null;
  equipe?: boolean;
  /** Item próprio no menu para quem tem o Financeiro entre outras áreas (mesma rota da área). */
  financeiroNoMenu?: boolean;
  /** Conta do Financeiro (fatia 7): lateral só com a área financeira e Como funciona. */
  financeiro?: boolean;
};

const iconesFinanceiro = {
  'fechar-mes': ListChecks,
  mensal: CalendarRange,
  familias: BookUser,
  valores: Wallet,
  despesas: ReceiptText,
  apuracao: HandCoins,
  'notas-fiscais': FileText,
} as const;
export type ComandoGaveta = { fechar(): void; origem(): HTMLButtonElement | null };

const CHAVE_RECOLHIDA = 'navegacao-recolhida';
function preferenciaRecolhida(): boolean {
  try {
    return localStorage.getItem(CHAVE_RECOLHIDA) === 'sim';
  } catch {
    return false;
  }
}

const janelaEstreita = () =>
  window.matchMedia?.('(max-width: 1023px)').matches ?? window.innerWidth < 1024;

export function navegacaoFamiliar(estado: EstadoNavegacao): boolean {
  return estado.familia ?? (estado.perfil === 'Família' || estado.perfil === 'Familiar');
}

function destinoDaFicha(id: string, secao: string): string | undefined {
  const hash = hashFicha(id, secao);
  return lerRotaFicha(hash) ? hash : undefined;
}

function Marca() {
  const [falhou, definirFalhou] = useState(false);
  return falhou ? (
    <span className="casca-marca-texto">Francescato</span>
  ) : (
    <img
      className="casca-assinatura"
      src={assinatura}
      width={1980}
      height={575}
      alt="Francescato Family Case Management"
      onError={() => definirFalhou(true)}
    />
  );
}

function Destino({
  link,
  seguir,
  trilho = false,
  resultado = false,
  rotuloVisivel,
}: {
  link: LinkCasca;
  seguir: SeguirLink;
  trilho?: boolean;
  resultado?: boolean;
  rotuloVisivel?: string | undefined;
}) {
  const [legendaDispensada, definirLegendaDispensada] = useState(false);
  const [sobPonteiro, definirSobPonteiro] = useState(false);
  useEffect(() => {
    if (!trilho || !sobPonteiro) return;
    const dispensar = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape') definirLegendaDispensada(true);
    };
    document.addEventListener('keydown', dispensar);
    return () => document.removeEventListener('keydown', dispensar);
  }, [trilho, sobPonteiro]);
  const { id, hash, rotulo, Icone, ativo, contextual, executar } = link;
  const atual = contextual ? ('location' as const) : ('page' as const);
  const atributos = {
    id: resultado ? undefined : `nav-${id}`,
    'aria-current': !resultado && ativo ? atual : undefined,
    'aria-label': rotulo,
    className: 'casca-destino',
    onBlur: () => definirLegendaDispensada(false),
    onPointerEnter: () => {
      if (!trilho) return;
      definirSobPonteiro(true);
      definirLegendaDispensada(false);
    },
    onPointerLeave: () => {
      if (trilho) definirSobPonteiro(false);
    },
    onKeyDown: (evento: EventoTecladoReact) => {
      if (trilho && evento.key === 'Escape') definirLegendaDispensada(true);
    },
  };
  const conteudo = (
    <>
      <Icone aria-hidden="true" size={20} strokeWidth={1.5} />
      <span className="casca-rotulo">{rotuloVisivel ?? rotulo}</span>
      {trilho && !legendaDispensada ? (
        <span className="casca-rotulo-trilho" aria-hidden="true">
          {rotulo}
        </span>
      ) : null}
    </>
  );
  return executar ? (
    <button type="button" {...atributos} onClick={executar}>
      {conteudo}
    </button>
  ) : (
    <a {...atributos} href={hash} onClick={(evento) => seguir(evento, hash)}>
      {conteudo}
    </a>
  );
}

export type BuscarGlobal = (consulta: ConsultaBusca, sinal: AbortSignal) => Promise<RespostaBusca>;

const gruposBusca = {
  caso: { rotulo: 'Casos', Icone: HeartHandshake },
  pessoa: { rotulo: 'Pessoas', Icone: UserRound },
  documento: { rotulo: 'Documentos', Icone: FileText },
  compromisso: { rotulo: 'Compromissos', Icone: CalendarDays },
} satisfies Record<TipoBusca, { rotulo: string; Icone: LucideIcon }>;
const tiposBusca = Object.keys(gruposBusca) as TipoBusca[];

function BuscaDestinos({
  estreita,
  destinos,
  seguir,
  registrarResultado,
  buscarGlobal,
  familia,
}: {
  estreita: boolean;
  destinos: readonly LinkCasca[];
  seguir: SeguirLink;
  registrarResultado: Ref<HTMLLIElement>;
  buscarGlobal?: BuscarGlobal | undefined;
  familia: boolean;
}) {
  const [aberta, definirAberta] = useState(false);
  const [texto, definirTexto] = useState('');
  const [tipo, definirTipo] = useState<TipoBusca>();
  const [tentativa, tentarNovamente] = useState(0);
  const [leitura, definirLeitura] = useState<{
    chave: string;
    dados?: RespostaBusca;
  }>();
  const campo = useRef<HTMLInputElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const resultados = useRef<HTMLElement>(null);
  const consulta = normalizarTermoBusca(texto);
  const encontrados = aberta
    ? destinos.filter(({ rotulo }) => normalizarTermoBusca(rotulo).includes(consulta))
    : [];
  const chave = JSON.stringify([texto.trim(), tipo, tentativa]);
  const consultaAtiva = Boolean(aberta && buscarGlobal && consulta.length >= 2);
  const dicaBusca = buscarGlobal
    ? consultaAtiva
      ? undefined
      : 'Digite pelo menos dois caracteres.'
    : 'Destinos disponíveis para seu perfil.';
  const leituraAtual = consultaAtiva && leitura?.chave === chave ? leitura : undefined;
  const itens = leituraAtual?.dados?.itens ?? [];
  const total = encontrados.length + itens.length;
  const descricaoBusca = dicaBusca
    ? 'casca-busca-escopo'
    : total > 0
      ? 'casca-busca-teclado'
      : undefined;
  const carteira = destinos.find(({ id }) => id === 'carteira');
  const rotuloBusca = buscarGlobal ? 'Buscar no Francescato' : 'Buscar destinos';

  useEffect(() => {
    if (!consultaAtiva || !buscarGlobal) return;
    const controle = new AbortController();
    const temporizador = window.setTimeout(() => {
      const entrada = { q: texto.trim(), ...(tipo ? { tipo } : {}) };
      buscarGlobal(entrada, controle.signal).then(
        (dados) => {
          if (!controle.signal.aborted) definirLeitura({ chave, dados });
        },
        () => {
          if (!controle.signal.aborted) definirLeitura({ chave });
        },
      );
    }, 260);
    return () => {
      window.clearTimeout(temporizador);
      controle.abort();
    };
  }, [buscarGlobal, consultaAtiva, texto, tipo, chave]);

  useEffect(() => {
    const atalho = (evento: KeyboardEvent) => {
      if (
        !(evento.ctrlKey || evento.metaKey) ||
        evento.key.toLowerCase() !== 'k' ||
        evento.defaultPrevented
      )
        return;
      if (document.querySelector('[role=dialog][data-state=open]')) return;
      evento.preventDefault();
      definirAberta(true);
      campo.current?.focus();
    };
    window.addEventListener('keydown', atalho);
    return () => window.removeEventListener('keydown', atalho);
  }, []);

  useLayoutEffect(() => {
    if (estreita && aberta) campo.current?.focus();
  }, [estreita, aberta]);

  const resultado = (link: LinkCasca) => (
    <li key={link.id} ref={registrarResultado}>
      <Destino
        resultado
        link={
          link.executar
            ? {
                ...link,
                executar: () => {
                  fechar(true);
                  link.executar();
                },
              }
            : link
        }
        seguir={(evento, hash) => seguir(evento, hash, () => fechar(true))}
      />
    </li>
  );
  function fechar(devolverFoco: boolean) {
    if (devolverFoco) (estreita ? botao.current : campo.current)?.focus();
    definirAberta(false);
    definirTexto('');
    definirTipo(undefined);
    definirLeitura(undefined);
  }

  return (
    <search
      aria-label="Destinos"
      className="casca-busca"
      onBlur={(evento) => {
        if (!evento.currentTarget.contains(evento.relatedTarget)) fechar(false);
      }}
      onKeyDown={(evento) => {
        if (!aberta) return;
        if (evento.key === 'Escape') {
          evento.preventDefault();
          fechar(true);
          return;
        }
        if (evento.key !== 'ArrowDown' && evento.key !== 'ArrowUp') return;
        if (evento.target instanceof HTMLSelectElement) return;
        const opcoes = [
          ...(resultados.current?.querySelectorAll<HTMLElement>('ul a, ul button') ?? []),
        ];
        if (!opcoes.length) return;
        evento.preventDefault();
        const indice = opcoes.indexOf(document.activeElement as HTMLElement);
        const proximo =
          evento.key === 'ArrowDown'
            ? (indice + 1) % opcoes.length
            : indice <= 0
              ? opcoes.length - 1
              : indice - 1;
        opcoes[proximo]?.focus();
      }}
    >
      {estreita ? (
        <button
          type="button"
          ref={botao}
          className="casca-menu casca-busca-abrir"
          aria-label={rotuloBusca}
          aria-expanded={aberta}
          aria-controls="casca-busca-painel"
          onClick={() => {
            if (aberta) fechar(true);
            else definirAberta(true);
          }}
        >
          <Search size={20} strokeWidth={1.5} aria-hidden="true" />
        </button>
      ) : null}
      <div id="casca-busca-painel" className="casca-busca-painel" hidden={estreita && !aberta}>
        <form
          className="casca-busca-forma"
          onSubmit={(evento) => {
            evento.preventDefault();
            if (!aberta) definirAberta(true);
            else resultados.current?.querySelector<HTMLElement>('ul a, ul button')?.focus();
          }}
        >
          <label className="casca-busca-campo">
            <Search size={19} strokeWidth={1.5} aria-hidden="true" />
            <span className="sr-only">{rotuloBusca}</span>
            <input
              ref={campo}
              type="search"
              value={texto}
              placeholder={rotuloBusca}
              autoComplete="off"
              maxLength={100}
              aria-keyshortcuts="Control+K Meta+K"
              spellCheck={false}
              aria-controls={aberta ? 'casca-busca-resultados' : undefined}
              aria-describedby={aberta ? descricaoBusca : undefined}
              onFocus={() => definirAberta(true)}
              onClick={() => definirAberta(true)}
              onChange={(evento) => {
                definirTexto(evento.currentTarget.value);
                tentarNovamente((atual) => atual + 1);
                definirAberta(true);
              }}
            />
          </label>
        </form>
        {aberta ? (
          <section
            id="casca-busca-resultados"
            className="casca-busca-resultados"
            aria-label="Resultados da busca"
            ref={resultados}
          >
            {dicaBusca ? (
              <p id="casca-busca-escopo">{dicaBusca}</p>
            ) : total > 0 ? (
              <span className="sr-only" id="casca-busca-teclado">
                Use as setas para percorrer os resultados e Enter para abrir.
              </span>
            ) : null}
            <output
              className={
                total > 0 && (!consultaAtiva || leituraAtual?.dados) ? 'sr-only' : undefined
              }
            >
              {consultaAtiva && !leituraAtual
                ? 'Procurando…'
                : consultaAtiva && !leituraAtual?.dados
                  ? 'Não foi possível concluir a busca.'
                  : total === 0
                    ? 'Nada encontrado.'
                    : `${total} ${total === 1 ? 'resultado' : 'resultados'}`}
            </output>
            {consultaAtiva && leituraAtual && !leituraAtual.dados ? (
              <button
                type="button"
                className="casca-busca-tentar"
                onClick={() => {
                  campo.current?.focus();
                  tentarNovamente((atual) => atual + 1);
                }}
              >
                Tentar novamente
              </button>
            ) : null}
            {leituraAtual?.dados?.parcial.length ? (
              <p>
                Busca parcial. Selecione um tipo
                {carteira && !familia && carteira.hash ? (
                  <>
                    {' '}
                    ou abra{' '}
                    <a
                      href={carteira.hash}
                      onClick={(evento) =>
                        seguir(evento, carteira.hash ?? '#carteira', () => fechar(true))
                      }
                    >
                      Casos
                    </a>
                  </>
                ) : null}
                .
              </p>
            ) : null}
            {tiposBusca.map((tipo) => {
              const grupo = itens.filter((item) => item.tipo === tipo);
              if (!grupo.length) return null;
              const { rotulo, Icone } = gruposBusca[tipo];
              return (
                <div className="casca-busca-secao" key={tipo}>
                  <p className="casca-busca-grupo" id={`casca-busca-${tipo}`}>
                    {rotulo}
                  </p>
                  <ul aria-labelledby={`casca-busca-${tipo}`}>
                    {grupo.map((item) =>
                      resultado({
                        id: `${item.paciente_id}-${item.id}-${item.tipo}`,
                        rotulo: item.rotulo,
                        Icone,
                        hash:
                          item.tipo === 'compromisso'
                            ? familia
                              ? hashFicha(item.paciente_id, 'agenda-familiar', item.id)
                              : `#agenda/compromisso/${item.id}/${item.dia}`
                            : hashFicha(
                                item.paciente_id,
                                item.secao,
                                item.tipo !== 'caso' && uuidSchema.safeParse(item.id).success
                                  ? item.id
                                  : undefined,
                              ),
                      }),
                    )}
                  </ul>
                </div>
              );
            })}
            {encontrados.length ? (
              <>
                {buscarGlobal ? (
                  <p className="casca-busca-grupo" id="casca-busca-destinos">
                    Destinos
                  </p>
                ) : null}
                <ul aria-labelledby={buscarGlobal ? 'casca-busca-destinos' : undefined}>
                  {encontrados.map(resultado)}
                </ul>
              </>
            ) : null}
            {buscarGlobal ? (
              <label className="casca-busca-filtro">
                <span>Filtrar por</span>
                <select
                  value={tipo ?? ''}
                  onChange={({ currentTarget }) => {
                    const selecionado = tiposBusca.find((item) => item === currentTarget.value);
                    definirTipo(selecionado);
                    tentarNovamente((atual) => atual + 1);
                  }}
                >
                  <option value="">Todos</option>
                  {tiposBusca
                    .filter(
                      (item) =>
                        (!familia || item !== 'pessoa') &&
                        (item !== 'compromisso' ||
                          leitura?.dados?.compromissosDisponiveis ||
                          tipo === item),
                    )
                    .map((item) => (
                      <option value={item} key={item}>
                        {gruposBusca[item].rotulo}
                      </option>
                    ))}
                </select>
              </label>
            ) : null}
          </section>
        ) : null}
        {aberta ? (
          <button
            type="button"
            className="casca-menu casca-busca-fechar"
            aria-label="Fechar busca"
            onClick={() => fechar(true)}
          >
            <X size={20} strokeWidth={1.5} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </search>
  );
}

export function NavegacaoCasca({
  barra,
  lateral,
  estado,
  comando,
  aoNavegar,
  aoSair,
  aoCadastrar,
  aoAbrirAgenda,
  buscarGlobal,
}: {
  barra: HTMLElement;
  lateral: HTMLElement;
  estado: EstadoNavegacao;
  comando: Ref<ComandoGaveta>;
  aoNavegar: (hash: string) => void;
  aoSair: () => void;
  aoCadastrar: () => void;
  aoAbrirAgenda: () => void;
  /** Busca global (jornadas, fatia 1): encontra pessoas da carteira, além dos destinos. */
  buscarGlobal?: BuscarGlobal;
}) {
  const [recolhida, definirRecolhida] = useState(preferenciaRecolhida);
  const [aberta, definirAberta] = useState(false);
  const [revisaoBusca, redefinirBusca] = useState(0);
  const menu = useRef<HTMLButtonElement>(null);
  const recolher = useRef<HTMLButtonElement>(null);
  const gaveta = useRef<HTMLDivElement>(null);
  const barraMovel = useRef<HTMLElement>(null);
  const primeiroControle = useRef<HTMLButtonElement>(null);
  const conta = useRef<HTMLDetailsElement>(null);
  const focoAoFechar = useRef<HTMLButtonElement | null>(null);
  const transferirFoco = useRef<{ origem: Element; destino: 'busca' | 'menu' } | null>(null);
  const registrarResultado = useCallback((linha: HTMLLIElement | null) => {
    if (!linha) return;
    return () => {
      // A ref sai antes do nó. Depois da remoção, o navegador já pode ter focado o body.
      const origem = document.activeElement;
      if (origem && linha.contains(origem)) transferirFoco.current = { origem, destino: 'busca' };
    };
  }, []);
  const assinarJanela = useCallback(
    (notificar: () => void) => {
      let eraEstreita = janelaEstreita();
      const redimensionar = () => {
        const agoraEstreita = janelaEstreita();
        if (agoraEstreita !== eraEstreita) {
          const ativo = document.activeElement;
          const busca = barra.querySelector('.casca-busca');
          if (ativo && busca?.contains(ativo)) {
            transferirFoco.current = { origem: ativo, destino: 'busca' };
          } else if (
            ativo &&
            (ativo === menu.current ||
              lateral.contains(ativo) ||
              gaveta.current?.contains(ativo) ||
              barraMovel.current?.contains(ativo) ||
              conta.current?.contains(ativo))
          ) {
            transferirFoco.current = { origem: ativo, destino: 'menu' };
          } else {
            transferirFoco.current = null;
          }
          eraEstreita = agoraEstreita;
        }
        notificar();
      };
      window.addEventListener('resize', redimensionar);
      return () => window.removeEventListener('resize', redimensionar);
    },
    [barra, lateral],
  );
  const estreita = useSyncExternalStore(assinarJanela, janelaEstreita);
  // A aba ativa da conta do Financeiro segue o endereço, inclusive a troca feita na própria tela.
  const enderecoAtual = useSyncExternalStore(assinarRota, () => window.location.hash);
  const gavetaVisivel = estado.visivel && estreita && aberta;
  useTravaRolagem(gavetaVisivel);

  useLayoutEffect(() => {
    const transferencia = transferirFoco.current;
    transferirFoco.current = null;
    if (
      !transferencia ||
      (document.activeElement !== document.body && document.activeElement !== transferencia.origem)
    )
      return;
    const alvo =
      transferencia.destino === 'busca'
        ? (barra.querySelector<HTMLElement>('.casca-busca-painel:not([hidden]) input') ??
          barra.querySelector<HTMLElement>('.casca-busca-abrir'))
        : estreita
          ? menu.current
          : recolher.current;
    alvo?.focus();
  });

  useLayoutEffect(() => {
    document.body.classList.toggle('casca-recolhida', recolhida && !estreita && estado.visivel);
    return () => document.body.classList.remove('casca-recolhida');
  }, [recolhida, estreita, estado.visivel]);

  useEffect(() => {
    if (!estreita || !estado.visivel) definirAberta(false);
  }, [estreita, estado.visivel]);

  useImperativeHandle(
    comando,
    () => ({
      origem: () => focoAoFechar.current,
      fechar() {
        focoAoFechar.current = null;
        definirAberta(false);
        redefinirBusca((atual) => atual + 1);
        if (conta.current) conta.current.open = false;
      },
    }),
    [],
  );

  function alternarLateral() {
    const proxima = !recolhida;
    definirRecolhida(proxima);
    try {
      if (proxima) localStorage.setItem(CHAVE_RECOLHIDA, 'sim');
      else localStorage.removeItem(CHAVE_RECOLHIDA);
    } catch {
      // A preferência muda nesta janela mesmo sem armazenamento.
    }
  }

  function abrirGaveta(evento: MouseEvent<HTMLButtonElement>) {
    focoAoFechar.current = evento.currentTarget;
    definirAberta(true);
  }

  const seguir: SeguirLink = (evento, hash, antesDeNavegar) => {
    if (evento.button !== 0 || evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey)
      return;
    evento.preventDefault();
    // A confirmação de descarte precisa devolver foco a um controle que continue montado.
    antesDeNavegar?.();
    aoNavegar(hash);
  };

  const anotacoes = useAnotacoesAjustes(
    estado.visivel ? estado.contaAnotacoes : undefined,
    telaAnotacao({
      destino: estado.destino,
      secao: estado.caso?.secao,
      areaAdministrativa: estado.areaAdministrativa,
      familia: estado.familia,
      financeiro: estado.financeiro || estado.areaAdministrativa === 'financeiro',
      instalacao: estado.rota === '#regras/instalar',
    }),
    aoSair,
    // Só fecha o editor ao trocar de caso ou aba. O armazenamento recebe somente o rótulo.
    JSON.stringify([estado.caso?.id, estado.rota]),
    estado.visivel ? estado.sessaoAnotacoes : undefined,
    estado.perfil === 'Administrador',
  );

  if (!estado.visivel) return null;

  const familia = navegacaoFamiliar(estado);
  const fotoConta = familia ? undefined : estado.fotoConta;
  const destino =
    familia && (estado.destino === 'home' || estado.destino === 'administracao')
      ? 'carteira'
      : estado.destino;
  const caso = estado.destino === 'carteira' && estado.pessoa ? estado.caso : null;
  const vinculoUnico =
    familia && estado.entradaFamiliar && typeof estado.entradaFamiliar === 'object'
      ? estado.entradaFamiliar.id
      : undefined;
  const idAcompanhamento = caso?.id ?? vinculoUnico;
  const acompanhamento =
    familia && idAcompanhamento ? destinoDaFicha(idAcompanhamento, 'dados') : undefined;
  const somenteFinanceiro = !familia && estado.financeiro === true;
  const doCaso = (lista: readonly { id: string; rotulo: string; Icone: LucideIcon }[]) =>
    caso && !somenteFinanceiro
      ? lista.flatMap(({ id, rotulo, Icone }) => {
          if (!caso.secoes.includes(id) || (familia && id === 'meu-turno')) return [];
          const hash = destinoDaFicha(caso.id, id);
          // Um nome só por audiência: a família lê "Relatório do mês", como na própria ficha.
          const nome = familia && id === 'relatorio-mensal' ? 'Relatório do mês' : rotulo;
          return hash
            ? [{ id, rotulo: nome, Icone, hash, ativo: caso.secao === id, contextual: !familia }]
            : [];
        })
      : [];
  const contextuais: LinkCasca[] = doCaso(secoesContextuais);
  // Prefixo próprio: "equipe" já identifica o destino Equipe do sistema (id e chave únicos).
  const gestaoDoCaso: LinkCasca[] = familia
    ? []
    : doCaso(secoesGestao).map((link) => ({ ...link, id: `caso-${link.id}` }));
  const acompanhamentos: LinkCasca[] =
    estado.coordenacao && estado.home && !familia && !somenteFinanceiro
      ? [
          { id: 'abertas', rotulo: 'Pendências abertas', hash: ROTA_PENDENCIAS, Icone: ListChecks },
          {
            id: 'revisoes',
            rotulo: 'Revisões vencidas',
            hash: ROTA_REVISOES,
            Icone: CalendarRange,
          },
        ].map((link) => ({ ...link, ativo: destino === 'carteira' && estado.rota === link.hash }))
      : [];
  const abaFinanceira = abaDaRotaFinanceira(enderecoAtual) ?? 'valores';
  const principais: LinkCasca[] = somenteFinanceiro
    ? destinosFinanceiro.map(({ aba, rotulo, curto, hash, foraDaBarra }) => ({
        id: `financeiro-${aba}`,
        rotulo,
        curto,
        hash,
        foraDaBarra,
        Icone: iconesFinanceiro[aba],
        ativo: estado.destino === 'administracao' && abaFinanceira === aba,
      }))
    : [
        ...(!familia && estado.home
          ? [
              { ...destinos.home, ativo: estado.destino === 'home' },
              { ...destinos.agenda, ativo: destino === 'agenda' },
            ]
          : []),
        {
          ...destinos.carteira,
          ...(familia ? { Icone: House, rotulo: 'Meu acompanhamento' } : {}),
          hash: acompanhamento ?? destinos.carteira.hash,
          ativo:
            destino === 'carteira' &&
            !acompanhamentos.some((link) => link.ativo) &&
            (!familia || !contextuais.some((link) => link.ativo)),
        },
      ];
  // Jornadas, fatia 1: a lateral só leva a telas próprias. Os atalhos "Escolher caso para…"
  // abriam a mesma lista de pessoas; as ações de caso vivem no cabeçalho da Ficha, e a busca
  // do topo encontra a pessoa.
  const operacao: LinkCasca[] =
    !familia && !somenteFinanceiro
      ? [
          ...(estado.agenda
            ? [
                {
                  id: 'agenda-google',
                  rotulo: estado.agenda === 'configurar' ? 'Configurar agenda' : 'Abrir agenda',
                  Icone: CalendarDays,
                  executar: aoAbrirAgenda,
                },
              ]
            : []),
          ...(estado.cadastro
            ? [{ id: 'novo-caso', rotulo: 'Novo caso', Icone: Plus, executar: aoCadastrar }]
            : []),
        ]
      : [];
  // Convidar alguém é ação de Equipe (redesign 3.1): o atalho lateral continua marcado.
  const areaDeEquipe =
    estado.areaAdministrativa === 'equipe' || estado.areaAdministrativa === 'convidar-equipe';
  const areaFinanceira = estado.areaAdministrativa === 'financeiro';
  const gestao: LinkCasca[] =
    !familia && !somenteFinanceiro && estado.administracao
      ? [
          ...(estado.equipe
            ? [
                {
                  id: 'equipe',
                  rotulo: 'Equipe',
                  hash: '#administracao/equipe',
                  Icone: UsersRound,
                  ativo: estado.destino === 'administracao' && areaDeEquipe,
                },
              ]
            : []),
          ...(estado.financeiroNoMenu
            ? [
                {
                  id: 'financeiro',
                  rotulo: 'Financeiro',
                  hash: ROTA_FINANCEIRO,
                  Icone: Wallet,
                  ativo: estado.destino === 'administracao' && areaFinanceira,
                },
              ]
            : []),
          {
            ...destinos.administracao,
            hash: estado.entradaAdministracao ?? destinos.administracao.hash,
            ativo:
              estado.destino === 'administracao' &&
              !(estado.equipe && areaDeEquipe) &&
              !(estado.financeiroNoMenu && areaFinanceira),
          },
        ]
      : [];
  const utilidades: LinkCasca[] = [
    { ...destinos.regras, ativo: estado.destino === 'regras' },
    ...(familia && caso && !vinculoUnico
      ? [
          {
            id: 'escolher',
            rotulo: 'Escolher pessoa acompanhada',
            hash: '#carteira',
            Icone: UsersRound,
          },
        ]
      : []),
  ];
  const frequentesFamilia = familia
    ? contextuais.filter(({ id }) => id === 'diario' || id === 'documentos')
    : [];
  const outrasSecoes = !familia
    ? doCaso([
        { id: 'anamnese', rotulo: 'Anamnese', Icone: ClipboardList },
        { id: 'contexto', rotulo: 'Rotina e recursos', Icone: HeartHandshake },
        { id: 'saude', rotulo: 'Saúde', Icone: HeartHandshake },
        { id: 'linha-tempo', rotulo: 'Linha do tempo', Icone: CalendarRange },
        { id: 'preferencias', rotulo: 'Preferências do caso', Icone: UserCog },
      ])
    : [];
  // O índice completo continua na ficha. Estes são os atalhos de uso diário do caso confirmado.
  const atalhos = [...contextuais, ...outrasSecoes, ...gestaoDoCaso];
  const selecionar = (ids: readonly string[]) =>
    ids.flatMap((id) => atalhos.filter((link) => link.id === id));
  const contextuaisNaLateral = familia
    ? contextuais
    : selecionar(['visao', 'anamnese', 'tarefas', 'diario', 'meu-turno']);
  const pessoasEAjustes = familia
    ? []
    : selecionar(['rede', 'caso-acesso-familia', 'preferencias']);
  const outrosContextuais = contextuaisNaLateral.filter(
    (link) => !frequentesFamilia.includes(link),
  );
  // Destino fora da barra (ex.: Valor por turno no celular) acende o "Mais".
  const maisAtivo =
    principais.some(({ ativo, foraDaBarra }) => ativo && foraDaBarra) ||
    (!principais.some(({ ativo }) => ativo) &&
      [
        ...operacao,
        ...acompanhamentos,
        ...gestao,
        ...utilidades,
        ...outrosContextuais,
        ...pessoasEAjustes,
      ].some(({ ativo }) => ativo));
  const titulo = destino === 'carteira' ? principais.at(-1)?.rotulo : destinos[destino].rotulo;
  // Administração traz caminho e título da área no próprio painel (redesign 3.1).
  const tituloNoConteudo =
    !familia &&
    (destino === 'home' ||
      destino === 'agenda' ||
      destino === 'administracao' ||
      (destino === 'carteira' && !caso));

  const caminho = destino === 'administracao' ? '' : estado.pessoa || estado.area;
  const buscaveis = [
    ...principais,
    ...operacao,
    ...acompanhamentos,
    ...contextuais,
    ...outrasSecoes,
    ...gestaoDoCaso,
    ...gestao,
    ...utilidades,
  ];
  // Na Ficha, o fragmento já identifica a navegação. Os destinos vêm do caso confirmado.
  const rotaFicha = lerRotaFicha(estado.rota ?? '');
  const contextoBusca = JSON.stringify([
    estreita,
    revisaoBusca,
    estado.revisaoAcesso,
    estado.rota,
    estado.perfil,
    estado.entradaAdministracao,
    ...(rotaFicha ? [] : [estado.destino, estado.areaAdministrativa, caso?.id, caso?.secao]),
  ]);
  const busca = (
    <BuscaDestinos
      key={contextoBusca}
      estreita={estreita}
      destinos={buscaveis}
      seguir={seguir}
      registrarResultado={registrarResultado}
      buscarGlobal={somenteFinanceiro ? undefined : buscarGlobal}
      familia={familia}
    />
  );
  const trilho = recolhida && !estreita;
  const links = (grupo: readonly LinkCasca[], compacto = false) =>
    grupo.map((link) => (
      <Destino
        key={link.id}
        link={link}
        seguir={seguir}
        trilho={trilho}
        rotuloVisivel={
          compacto ? (!familia && link.id === 'carteira' ? 'Casos' : link.curto) : undefined
        }
      />
    ));
  const lista = (rotulo: string, grupo: readonly LinkCasca[]) => (
    <ul className="casca-grupo" aria-label={rotulo}>
      {links(grupo).map((link) => (
        <li key={link.key}>{link}</li>
      ))}
    </ul>
  );

  const sair = (
    <button
      type="button"
      id="logout"
      className="casca-menu"
      onClick={anotacoes?.pedirSaida ?? aoSair}
    >
      <LogOut aria-hidden="true" size={18} /> Sair
    </button>
  );

  return (
    <Dialog.Root open={gavetaVisivel} onOpenChange={definirAberta}>
      {anotacoes?.dialogo}
      {anotacoes?.confirmacaoSaida}
      {createPortal(
        <header
          className="casca-topbar"
          data-busca
          id={tituloNoConteudo ? 'titulo-casca' : undefined}
          tabIndex={tituloNoConteudo ? -1 : undefined}
          aria-labelledby={tituloNoConteudo ? 'casca-rota-atual' : undefined}
        >
          <h1
            id={tituloNoConteudo ? 'casca-rota-atual' : 'titulo-casca'}
            className={tituloNoConteudo ? 'sr-only' : undefined}
            tabIndex={tituloNoConteudo ? undefined : -1}
          >
            {titulo}
          </h1>
          {estreita ? (
            <>
              <button
                type="button"
                id="toggle-sidebar"
                ref={menu}
                className="casca-menu casca-menu-movel"
                aria-label="Abrir menu"
                aria-haspopup="dialog"
                aria-controls="patients-sidebar"
                aria-expanded={gavetaVisivel}
                onClick={abrirGaveta}
              >
                <Menu aria-hidden="true" size={22} strokeWidth={1.5} />
              </button>
              <span className="casca-identidade-movel">
                <Marca />
              </span>
            </>
          ) : null}
          {estreita ? null : busca}
          <div id="session-actions" className="casca-acoes">
            {estreita ? busca : null}
            {!familia && estado.avisos ? (
              <div
                className="relative [&_#avisos-painel]:right-0 [&_#avisos-painel]:left-auto [&_#avisos-painel]:text-francescato-tinta"
                id="avisos"
                key={estado.avisos.identidade}
              >
                <TelaAvisos
                  servico={estado.avisos.servico}
                  revisao={estado.avisos.revisao}
                  aoConcluir={estado.avisos.aoConcluir}
                />
              </div>
            ) : null}
            {estreita ? null : (
              <details
                className="casca-conta"
                ref={conta}
                onKeyDown={(evento) => {
                  if (
                    evento.defaultPrevented ||
                    evento.key !== 'Escape' ||
                    !evento.currentTarget.open
                  )
                    return;
                  evento.currentTarget.open = false;
                  evento.currentTarget.querySelector('summary')?.focus();
                }}
              >
                <summary className="relative" aria-label="Conta" title="Conta">
                  <UserRound aria-hidden="true" size={20} strokeWidth={1.5} />
                  {fotoConta ? (
                    <AvatarConta key={fotoConta.identidade} servicoInicial={fotoConta.servico} />
                  ) : null}
                </summary>
                <div className="casca-conta-painel">
                  <span id="session-role">{estado.perfil}</span>
                  {fotoConta ? (
                    <MinhaFoto key={fotoConta.identidade} servico={fotoConta.servico} />
                  ) : null}
                  {anotacoes?.conta}
                  {sair}
                </div>
              </details>
            )}
          </div>
          {anotacoes?.acao}
          <nav className="casca-contexto" aria-label="Caminho atual" hidden={!caminho}>
            <span id="crumb-paciente" hidden={!estado.pessoa}>
              {estado.pessoa}
            </span>
            {estado.area ? <span aria-current="page">{estado.area}</span> : null}
          </nav>
        </header>,
        barra,
      )}
      {estreita ? (
        <>
          {createPortal(
            <nav
              ref={barraMovel}
              className="casca-barra-movel"
              data-familia={familia || undefined}
              aria-label="Área de trabalho"
            >
              {links(
                principais.filter((link) => !link.foraDaBarra),
                true,
              )}
              {links(frequentesFamilia)}
              <button
                type="button"
                className="casca-destino"
                aria-haspopup="dialog"
                aria-controls="patients-sidebar"
                aria-expanded={gavetaVisivel}
                data-ativo={maisAtivo || undefined}
                onClick={abrirGaveta}
              >
                <Ellipsis aria-hidden="true" size={20} strokeWidth={1.5} />
                <span className="casca-rotulo">Mais</span>
              </button>
            </nav>,
            barra,
          )}
          <Dialog.Portal>
            {/* O Overlay do Radix injeta uma folha bloqueada pela CSP. O fundo é
                apenas visual; useTravaRolagem e o Content modal cuidam da interação. */}
            <div id="sidebar-backdrop" className="casca-fundo-gaveta" aria-hidden="true" />
            <Dialog.Content
              id="patients-sidebar"
              ref={gaveta}
              className="casca-gaveta"
              aria-describedby={undefined}
              onOpenAutoFocus={(evento) => {
                evento.preventDefault();
                primeiroControle.current?.focus();
              }}
              onCloseAutoFocus={(evento) => {
                evento.preventDefault();
                focoAoFechar.current?.focus();
                focoAoFechar.current = null;
              }}
            >
              <div className="casca-cabecalho-gaveta">
                <Dialog.Title>Mais</Dialog.Title>
                <Dialog.Close asChild>
                  <button
                    type="button"
                    id="close-sidebar"
                    className="casca-menu"
                    ref={primeiroControle}
                    aria-label="Fechar menu"
                  >
                    <X aria-hidden="true" size={22} />
                  </button>
                </Dialog.Close>
              </div>
              <nav aria-label="Outros destinos" className="casca-destinos">
                {links(principais.filter((link) => link.foraDaBarra))}
                {links(operacao)}
                {links(acompanhamentos)}
                {outrosContextuais.length && !familia
                  ? lista('Neste caso', outrosContextuais)
                  : links(outrosContextuais)}
                {pessoasEAjustes.length ? lista('Pessoas e ajustes', pessoasEAjustes) : null}
                {links(gestao)}
                {links(utilidades)}
              </nav>
              <div className="casca-conta-movel">
                <span>Conta</span>
                <span id="session-role">{estado.perfil}</span>
                {fotoConta ? (
                  <MinhaFoto key={fotoConta.identidade} servico={fotoConta.servico} />
                ) : null}
                {anotacoes?.conta}
                {sair}
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        </>
      ) : (
        createPortal(
          <aside id="patients-sidebar" aria-label="Área de trabalho" className="casca-lateral">
            <div className="casca-moldura-marca">
              <button
                type="button"
                id="collapse-sidebar"
                ref={recolher}
                className="casca-recolher casca-menu"
                aria-controls="patients-sidebar"
                aria-expanded={!recolhida}
                aria-label={recolhida ? 'Expandir navegação' : 'Compactar navegação'}
                title={recolhida ? 'Expandir navegação' : 'Compactar navegação'}
                onClick={alternarLateral}
              >
                {recolhida ? (
                  <PanelLeftOpen aria-hidden="true" size={20} strokeWidth={1.5} />
                ) : (
                  <PanelLeftClose aria-hidden="true" size={20} strokeWidth={1.5} />
                )}
              </button>
              <Marca />
            </div>
            <nav aria-label="Navegação principal" className="casca-destinos">
              {lista(familia ? 'Acompanhamento' : estado.financeiro ? 'Financeiro' : 'Operação', [
                ...principais,
                ...operacao,
              ])}
              {acompanhamentos.length ? lista('Acompanhar', acompanhamentos) : null}
              {contextuaisNaLateral.length ? lista('Neste caso', contextuaisNaLateral) : null}
              {pessoasEAjustes.length ? lista('Pessoas e ajustes', pessoasEAjustes) : null}
              {gestao.length ? lista('Gestão', gestao) : null}
              {lista('Utilidades', utilidades)}
            </nav>
          </aside>,
          lateral,
        )
      )}
    </Dialog.Root>
  );
}
