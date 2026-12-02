import * as Dialog from '@radix-ui/react-dialog';
import {
  BookOpen,
  ClipboardList,
  Ellipsis,
  FileText,
  HeartHandshake,
  House,
  type LucideIcon,
  LogOut,
  Menu,
  MessageSquareText,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Shield,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react';
import {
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
import { TelaAvisos, type ServicoAvisos } from './avisos.js';
import { useTravaRolagem } from './componentes/ui/trava-rolagem.js';
import { hashFicha, lerRotaFicha } from './ficha-paciente.js';

const assinatura = '/convite-familiar/assets/francescato-assinatura.jpg';
const destinos = {
  home: { id: 'home', hash: '#home', rotulo: 'Seu dia', Icone: House },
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
  { id: 'diario', rotulo: 'Diário', Icone: NotebookPen },
  { id: 'documentos', rotulo: 'Documentos', Icone: FileText },
  { id: 'plano', rotulo: 'Plano de cuidado', Icone: HeartHandshake },
  { id: 'orientacoes', rotulo: 'Orientações', Icone: MessageSquareText },
  { id: 'relatorios-turno', rotulo: 'Relatórios do cuidado', Icone: ClipboardList },
  { id: 'meu-turno', rotulo: 'Meu turno', Icone: ClipboardList },
] as const;

type LinkCasca = {
  id: string;
  hash: string;
  rotulo: string;
  Icone: LucideIcon;
  ativo?: boolean;
};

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
  busca: string | null;
  avisos: { identidade: string; revisao: number; servico: ServicoAvisos } | null;
  familia?: boolean;
  /** Só da primeira página familiar confirmada, com o cursor original. */
  entradaFamiliar?: EntradaFamiliar | null;
  /** Só depois de validar o caso. As seções vêm do mesmo mapa que monta a Ficha. */
  caso?: { id: string; secoes: readonly string[]; secao: string } | null;
  equipe?: boolean;
};
export type ComandoGaveta = { fechar(): void };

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
}: {
  link: LinkCasca;
  seguir: (evento: MouseEvent<HTMLAnchorElement>, hash: string) => void;
  trilho?: boolean;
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
  const { id, hash, rotulo, Icone, ativo } = link;
  return (
    <a
      id={`nav-${id}`}
      href={hash}
      aria-current={ativo ? 'page' : undefined}
      aria-label={rotulo}
      className="casca-destino"
      onClick={(evento) => seguir(evento, hash)}
      onBlur={() => definirLegendaDispensada(false)}
      onPointerEnter={() => {
        if (!trilho) return;
        definirSobPonteiro(true);
        definirLegendaDispensada(false);
      }}
      onPointerLeave={() => {
        if (trilho) definirSobPonteiro(false);
      }}
      onKeyDown={(evento) => {
        if (trilho && evento.key === 'Escape') definirLegendaDispensada(true);
      }}
    >
      <Icone aria-hidden="true" size={20} strokeWidth={1.5} />
      <span className="casca-rotulo">{rotulo}</span>
      {trilho && !legendaDispensada ? (
        <span className="casca-rotulo-trilho" aria-hidden="true">
          {rotulo}
        </span>
      ) : null}
    </a>
  );
}

export function NavegacaoCasca({
  barra,
  lateral,
  estado,
  comando,
  aoNavegar,
  aoSair,
}: {
  barra: HTMLElement;
  lateral: HTMLElement;
  estado: EstadoNavegacao;
  comando: Ref<ComandoGaveta>;
  aoNavegar: (hash: string) => void;
  aoSair: () => void;
  aoBuscar: (texto: string) => void;
}) {
  const [recolhida, definirRecolhida] = useState(preferenciaRecolhida);
  const [aberta, definirAberta] = useState(false);
  const menu = useRef<HTMLButtonElement>(null);
  const recolher = useRef<HTMLButtonElement>(null);
  const gaveta = useRef<HTMLDivElement>(null);
  const barraMovel = useRef<HTMLElement>(null);
  const primeiroControle = useRef<HTMLButtonElement>(null);
  const conta = useRef<HTMLDetailsElement>(null);
  const focoAoFechar = useRef<HTMLButtonElement | null>(null);
  const transferirFoco = useRef(false);
  const assinarJanela = useCallback(
    (notificar: () => void) => {
      let eraEstreita = janelaEstreita();
      const redimensionar = () => {
        const agoraEstreita = janelaEstreita();
        if (agoraEstreita !== eraEstreita) {
          const ativo = document.activeElement;
          transferirFoco.current =
            ativo === menu.current ||
            lateral.contains(ativo) ||
            Boolean(gaveta.current?.contains(ativo)) ||
            Boolean(barraMovel.current?.contains(ativo)) ||
            Boolean(conta.current?.contains(ativo));
          eraEstreita = agoraEstreita;
        }
        notificar();
      };
      window.addEventListener('resize', redimensionar);
      return () => window.removeEventListener('resize', redimensionar);
    },
    [lateral],
  );
  const estreita = useSyncExternalStore(assinarJanela, janelaEstreita);
  const gavetaVisivel = estado.visivel && estreita && aberta;
  useTravaRolagem(gavetaVisivel);

  useLayoutEffect(() => {
    if (!transferirFoco.current) return;
    transferirFoco.current = false;
    (estreita ? menu.current : recolher.current)?.focus();
  }, [estreita]);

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
      fechar() {
        focoAoFechar.current = null;
        definirAberta(false);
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

  function seguir(evento: MouseEvent<HTMLAnchorElement>, hash: string) {
    if (evento.button !== 0 || evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey)
      return;
    evento.preventDefault();
    aoNavegar(hash);
  }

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

  const contextuais = caso
    ? secoesContextuais.flatMap(({ id, rotulo, Icone }) => {
        if (!caso.secoes.includes(id) || (familia && id === 'meu-turno')) return [];
        const hash = destinoDaFicha(caso.id, id);
        return hash ? [{ id, rotulo, Icone, hash, ativo: caso.secao === id }] : [];
      })
    : [];
  const principais: LinkCasca[] = [
    ...(!familia && estado.home ? [{ ...destinos.home, ativo: estado.destino === 'home' }] : []),
    {
      ...destinos.carteira,
      ...(familia ? { Icone: House, rotulo: 'Meu acompanhamento' } : {}),
      hash: acompanhamento ?? destinos.carteira.hash,
      ativo: destino === 'carteira' && (!familia || !contextuais.some((link) => link.ativo)),
    },
  ];
  const gestao: LinkCasca[] =
    !familia && estado.administracao
      ? [
          ...(estado.equipe
            ? [{ id: 'equipe', rotulo: 'Equipe', hash: '#administracao/equipe', Icone: UsersRound }]
            : []),
          { ...destinos.administracao, ativo: estado.destino === 'administracao' },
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
    [...gestao, ...utilidades, ...outrosContextuais].some(({ ativo }) => ativo);
  const titulo = destino === 'carteira' ? principais.at(-1)?.rotulo : destinos[destino].rotulo;
  const tituloNoConteudo = !familia && (destino === 'home' || (destino === 'carteira' && !caso));

  const caminho = estado.pessoa || estado.area;
  const trilho = recolhida && !estreita;
  const links = (grupo: readonly LinkCasca[]) =>
    grupo.map((link) => <Destino key={link.id} link={link} seguir={seguir} trilho={trilho} />);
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
          ) : tituloNoConteudo ? (
            <span className="casca-identidade-desktop">Francescato</span>
          ) : null}
          <div id="session-actions" className="casca-acoes">
            {!familia && estado.avisos ? (
              <div
                className="relative [&_#avisos-painel]:right-0 [&_#avisos-painel]:left-auto [&_#avisos-painel]:text-francescato-tinta"
                id="avisos"
                key={estado.avisos.identidade}
              >
                <TelaAvisos servico={estado.avisos.servico} revisao={estado.avisos.revisao} />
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
              {links(principais)}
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
              {lista('Acompanhamento', principais)}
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
