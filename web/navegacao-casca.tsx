import * as Dialog from '@radix-ui/react-dialog';
import {
  Bell,
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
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
  UserRound,
  UsersRound,
  Wallet,
  X,
  CalendarRange,
  BookUser,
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
import {
  type AtalhoCaso,
  atalhoDaRota,
  atalhosCaso,
  rotaSeletor,
  ROTA_PENDENCIAS,
} from './atalhos-caso.js';
import { TelaAvisos, type ServicoAvisos } from './avisos.js';
import { useTravaRolagem } from './componentes/ui/trava-rolagem.js';
import { hashFicha, lerRotaFicha } from './ficha-paciente.js';
import { abaDaRotaFinanceira, assinarRota, destinosFinanceiro } from './navegacao-financeiro.js';

const assinatura = '/convite-familiar/assets/francescato-assinatura.jpg';
const destinos = {
  home: { id: 'home', hash: '#home', rotulo: 'Seu dia', Icone: House },
  agenda: { id: 'agenda', hash: '#agenda', rotulo: 'Agenda', Icone: CalendarDays },
  carteira: {
    id: 'carteira',
    hash: '#carteira',
    rotulo: 'Pessoas acompanhadas',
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
  { id: 'meu-turno', rotulo: 'Meu turno', Icone: ClipboardList },
  { id: 'execucao-cuidado', rotulo: 'Execução e relatórios', Icone: ClipboardList },
  { id: 'rede', rotulo: 'Rede de cuidado', Icone: UsersRound },
] as const;

const iconesDosSeletores = {
  documentos: FileText,
  'anexar-documento': FileText,
  diario: NotebookPen,
  'registrar-evolucao': NotebookPen,
  'meu-turno': ClipboardList,
  tarefas: ClipboardCheck,
  rede: UsersRound,
  'execucao-cuidado': ClipboardList,
} satisfies Record<AtalhoCaso, LucideIcon>;

type LinkCasca = {
  id: string;
  rotulo: string;
  Icone: LucideIcon;
  ativo?: boolean;
  contextual?: boolean;
  /** Rótulo visível na barra do celular, quando o completo não cabe. */
  curto?: string;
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
  administracao: boolean;
  perfil: string;
  pessoa: string;
  area: string;
  rota?: string;
  revisaoAcesso?: number;
  areaAdministrativa?: string;
  entradaAdministracao?: string;
  cadastro?: boolean;
  atalhosCaso?: readonly AtalhoCaso[];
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
  /** Conta do Financeiro (fatia 7): lateral só com a área financeira e Como funciona. */
  financeiro?: boolean;
};

const iconesFinanceiro = {
  mensal: CalendarRange,
  familias: BookUser,
  valores: Wallet,
  despesas: ReceiptText,
  apuracao: HandCoins,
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
      width={1280}
      height={1280}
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

const normalizarBusca = (texto: string) =>
  texto.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR').trim();

function BuscaDestinos({
  estreita,
  destinos,
  seguir,
  registrarResultado,
}: {
  estreita: boolean;
  destinos: readonly LinkCasca[];
  seguir: SeguirLink;
  registrarResultado: Ref<HTMLLIElement>;
}) {
  const [aberta, definirAberta] = useState(false);
  const [texto, definirTexto] = useState('');
  const campo = useRef<HTMLInputElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const resultados = useRef<HTMLUListElement>(null);
  const consulta = normalizarBusca(texto);
  const encontrados = aberta
    ? destinos.filter(({ rotulo }) => normalizarBusca(rotulo).includes(consulta))
    : [];

  useLayoutEffect(() => {
    if (estreita && aberta) campo.current?.focus();
  }, [estreita, aberta]);

  function fechar(devolverFoco: boolean) {
    if (devolverFoco) (estreita ? botao.current : campo.current)?.focus();
    definirAberta(false);
    definirTexto('');
  }

  return (
    <search
      aria-label="Destinos"
      className="casca-busca"
      onBlur={(evento) => {
        if (!evento.currentTarget.contains(evento.relatedTarget)) fechar(false);
      }}
      onKeyDown={(evento) => {
        if (evento.key !== 'Escape' || !aberta) return;
        evento.preventDefault();
        fechar(true);
      }}
    >
      {estreita ? (
        <button
          type="button"
          ref={botao}
          className="casca-menu casca-busca-abrir"
          aria-label="Buscar destinos"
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
            else resultados.current?.querySelector<HTMLElement>('a, button')?.focus();
          }}
        >
          <label className="casca-busca-campo">
            <Search size={19} strokeWidth={1.5} aria-hidden="true" />
            <span className="sr-only">Buscar destinos</span>
            <input
              ref={campo}
              type="search"
              value={texto}
              placeholder="Buscar destinos"
              autoComplete="off"
              spellCheck={false}
              aria-describedby={aberta ? 'casca-busca-escopo' : undefined}
              onFocus={() => definirAberta(true)}
              onClick={() => definirAberta(true)}
              onChange={(evento) => {
                definirTexto(evento.currentTarget.value);
                definirAberta(true);
              }}
            />
          </label>
        </form>
        {aberta ? (
          <div className="casca-busca-resultados">
            <p id="casca-busca-escopo">Destinos disponíveis para seu perfil.</p>
            <output className={encontrados.length > 0 ? 'sr-only' : undefined}>
              {encontrados.length === 0
                ? 'Nenhum destino encontrado.'
                : `${encontrados.length} ${encontrados.length === 1 ? 'destino' : 'destinos'}`}
            </output>
            <ul ref={resultados}>
              {encontrados.map((link) => (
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
              ))}
            </ul>
          </div>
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
}: {
  barra: HTMLElement;
  lateral: HTMLElement;
  estado: EstadoNavegacao;
  comando: Ref<ComandoGaveta>;
  aoNavegar: (hash: string) => void;
  aoSair: () => void;
  aoCadastrar: () => void;
  aoAbrirAgenda: () => void;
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

  if (!estado.visivel) return null;

  const familia = navegacaoFamiliar(estado);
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
  const seletor = atalhoDaRota(estado.rota ?? '');
  const emPendencias = estado.rota === ROTA_PENDENCIAS;

  const contextuais = caso
    ? secoesContextuais.flatMap(({ id, rotulo, Icone }) => {
        if (!caso.secoes.includes(id) || (familia && id === 'meu-turno')) return [];
        const hash = destinoDaFicha(caso.id, id);
        return hash
          ? [{ id, rotulo, Icone, hash, ativo: caso.secao === id, contextual: !familia }]
          : [];
      })
    : [];
  const abaFinanceira = abaDaRotaFinanceira(enderecoAtual) ?? 'valores';
  const principais: LinkCasca[] = estado.financeiro
    ? destinosFinanceiro.map(({ aba, rotulo, curto, hash }) => ({
        id: `financeiro-${aba}`,
        rotulo,
        curto,
        hash,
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
            (caso || (!seletor && !emPendencias)) &&
            (!familia || !contextuais.some((link) => link.ativo)),
        },
      ];
  const operacao: LinkCasca[] =
    !familia && !estado.financeiro
      ? [
          ...(!caso && estado.home
            ? [
                {
                  id: 'ver-pendencias',
                  hash: ROTA_PENDENCIAS,
                  rotulo: 'Ver pendências',
                  Icone: Bell,
                  ativo: emPendencias,
                },
                ...(estado.atalhosCaso ?? []).map((id) => ({
                  id,
                  hash: rotaSeletor(id),
                  rotulo: atalhosCaso[id].rotulo,
                  Icone: iconesDosSeletores[id],
                  ativo: id === seletor,
                })),
              ]
            : []),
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
  const gestao: LinkCasca[] =
    !familia && !estado.financeiro && estado.administracao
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
          {
            ...destinos.administracao,
            hash: estado.entradaAdministracao ?? destinos.administracao.hash,
            ativo: estado.destino === 'administracao' && !(estado.equipe && areaDeEquipe),
          },
        ]
      : [];
  const utilidades: LinkCasca[] = [
    { ...destinos.regras, ativo: estado.destino === 'regras' },
    ...(familia && caso && !vinculoUnico
      ? [{ id: 'escolher', rotulo: 'Escolher pessoa', hash: '#carteira', Icone: UsersRound }]
      : []),
  ];
  const frequentesFamilia = familia
    ? contextuais.filter(({ id }) => id === 'diario' || id === 'documentos')
    : [];
  const outrosContextuais = contextuais.filter((link) => !frequentesFamilia.includes(link));
  const maisAtivo =
    !principais.some(({ ativo }) => ativo) &&
    [...operacao, ...gestao, ...utilidades, ...outrosContextuais].some(({ ativo }) => ativo);
  const titulo = destino === 'carteira' ? principais.at(-1)?.rotulo : destinos[destino].rotulo;
  // Administração traz caminho e título da área no próprio painel (redesign 3.1).
  const tituloNoConteudo =
    !familia &&
    (destino === 'home' ||
      destino === 'agenda' ||
      destino === 'administracao' ||
      (destino === 'carteira' && !caso));

  const caminho = destino === 'administracao' ? '' : estado.pessoa || estado.area;
  const buscaveis = [...principais, ...operacao, ...contextuais, ...gestao, ...utilidades];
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
  const busca = familia ? null : (
    <BuscaDestinos
      key={contextoBusca}
      estreita={estreita}
      destinos={buscaveis}
      seguir={seguir}
      registrarResultado={registrarResultado}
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
          compacto ? (!familia && link.id === 'carteira' ? 'Pessoas' : link.curto) : undefined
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
    <button type="button" id="logout" className="casca-menu" onClick={aoSair}>
      <LogOut aria-hidden="true" size={18} /> Sair
    </button>
  );

  return (
    <Dialog.Root open={gavetaVisivel} onOpenChange={definirAberta}>
      {createPortal(
        <header
          className="casca-topbar"
          data-busca={!familia || undefined}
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
                  if (evento.key !== 'Escape' || !evento.currentTarget.open) return;
                  evento.currentTarget.open = false;
                  evento.currentTarget.querySelector('summary')?.focus();
                }}
              >
                <summary aria-label="Conta" title="Conta">
                  <UserRound aria-hidden="true" size={20} strokeWidth={1.5} />
                </summary>
                <div className="casca-conta-painel">
                  <span id="session-role">{estado.perfil}</span>
                  {sair}
                </div>
              </details>
            )}
          </div>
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
              {links(principais, true)}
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
                {links(operacao)}
                {links(outrosContextuais)}
                {links(gestao)}
                {links(utilidades)}
              </nav>
              <div className="casca-conta-movel">
                <span>Conta</span>
                <span id="session-role">{estado.perfil}</span>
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
              {contextuais.length ? lista('Neste caso', contextuais) : null}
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
