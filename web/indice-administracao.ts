/** Índice administrativo agrupado (tarefa 3.1, SC-VIS-023-A).
 *
 * Substitui a faixa de abas que cortava os destinos. Os grupos seguem o mapa das
 * diretrizes (`docs/auditoria-visual-2026-12/DIRETRIZES-DE-EXPERIENCIA.md`, Administração):
 * mesmas URLs e mesmos predicados de `main.ts`; aqui só se decide onde cada área aparece.
 * Grupo sem área autorizada não é desenhado. Em largura útil ampla o índice fica ao lado
 * do painel; quando faltaria espaço, a mesma lista abre por um único botão com o grupo e
 * a área atuais (a troca é feita por container query em `estilos/administracao.css`).
 *
 * A apresentação não autoriza nada: quem recebe a lista de áreas já filtrou pelo acesso
 * vigente, e o servidor continua decidindo cada leitura e escrita. */

import { BIBLIOTECA_PLANOS, pedirAjuste, ROTEIRO_ANAMNESE } from './foco-ajuste.js';
import './estilos/central-pessoas-acessos.css';

export type GrupoAdministracao =
  | 'Pessoas e acessos'
  | 'Modelos de cuidado'
  | 'Operação financeira'
  | 'Registros e privacidade'
  | 'Regras de funcionamento';

type Lugar = {
  grupo: GrupoAdministracao;
  /** Rótulo no índice quando difere do rótulo da área. */
  rotulo?: string;
  /** Área endereçável por comando contextual: não ocupa linha própria no índice e
   *  destaca a área de origem (ex.: Convidar alguém → Equipe). */
  dentroDe?: string;
};

const ORDEM_GRUPOS: readonly GrupoAdministracao[] = [
  'Pessoas e acessos',
  'Modelos de cuidado',
  'Regras de funcionamento',
  'Operação financeira',
  'Registros e privacidade',
];

/** Ordem dentro de cada grupo = ordem desta tabela. */
const LUGARES: Readonly<Record<string, Lugar>> = {
  acessos: { grupo: 'Pessoas e acessos', rotulo: 'Contas e permissões' },
  'dar-acesso': { grupo: 'Pessoas e acessos', rotulo: 'Dar acesso a alguém' },
  equipe: { grupo: 'Pessoas e acessos', dentroDe: 'acessos' },
  'convidar-equipe': { grupo: 'Pessoas e acessos', dentroDe: 'equipe' },
  'financeiro-concessao': {
    grupo: 'Pessoas e acessos',
    rotulo: 'Delegar acesso financeiro',
    dentroDe: 'acessos',
  },
  'plano-de-crise': { grupo: 'Pessoas e acessos', dentroDe: 'acessos' },
  'plano-cuidado': { grupo: 'Modelos de cuidado', rotulo: 'Campos do plano de cuidado' },
  'modelo-ficha-plantao': { grupo: 'Modelos de cuidado', rotulo: 'Modelo da ficha de plantão' },
  'papel-declarado': { grupo: 'Modelos de cuidado', rotulo: 'Papéis na rede de cuidado' },
  'estado-emocional': { grupo: 'Modelos de cuidado', rotulo: 'Opções de estado emocional' },
  financeiro: { grupo: 'Operação financeira' },
  auditoria: { grupo: 'Registros e privacidade', rotulo: 'Histórico de ações' },
  solicitacoes: { grupo: 'Registros e privacidade', rotulo: 'Pedidos de dados pessoais' },
  configuracao: { grupo: 'Regras de funcionamento', rotulo: 'Configuração do sistema' },
  integracoes: { grupo: 'Regras de funcionamento', rotulo: 'Integrações' },
};

export type AreaIndice = { id: string; rotulo: string };

export type SecaoIndice = {
  grupo: GrupoAdministracao;
  areas: { id: string; rotulo: string }[];
};

/** Áreas fora do mapa caem em Regras de funcionamento, para nunca sumirem do índice por esquecimento. */
function lugarDe(id: string): Lugar {
  return LUGARES[id] ?? { grupo: 'Regras de funcionamento' };
}

export function grupoDaArea(id: string): GrupoAdministracao {
  return lugarDe(id).grupo;
}

/** Área do índice que representa a área aberta (a própria ou a de origem do comando). */
export function areaNoIndice(id: string, areas?: readonly AreaIndice[]): string {
  const origem = lugarDe(id).dentroDe;
  if (!origem || (areas && !areas.some((area) => area.id === origem))) return id;
  return areaNoIndice(origem, areas);
}

export function agruparAreas(areas: readonly AreaIndice[]): SecaoIndice[] {
  const ids = new Set(areas.map(({ id }) => id));
  const posicao = (id: string) => {
    const indice = Object.keys(LUGARES).indexOf(id);
    return indice === -1 ? Number.MAX_SAFE_INTEGER : indice;
  };
  return ORDEM_GRUPOS.map((grupo) => ({
    grupo,
    areas: areas
      .filter(({ id }) => {
        const lugar = lugarDe(id);
        // Comando contextual só some do índice quando a área de origem está liberada;
        // sem ela, continua alcançável por linha própria.
        return lugar.grupo === grupo && areaNoIndice(id, areas) === id;
      })
      .sort((a, b) => posicao(a.id) - posicao(b.id))
      .map(({ id, rotulo }) => ({ id, rotulo: lugarDe(id).rotulo ?? rotulo })),
  })).filter(
    ({ grupo, areas: doGrupo }) =>
      doGrupo.length > 0 ||
      (grupo === 'Modelos de cuidado' && ids.has('configuracao') && ids.size > 1),
  );
}

function criar<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  classe: string,
  texto?: string,
): HTMLElementTagNameMap[K] {
  const no = document.createElement(tag);
  no.className = classe;
  if (texto !== undefined) no.textContent = texto;
  return no;
}

function listaAgrupada(secoes: readonly SecaoIndice[], prefixo: string): HTMLElement {
  const raiz = criar('div', 'administracao-indice-grupos');
  const configuracao = secoes.some(({ areas }) => areas.some(({ id }) => id === 'configuracao'));
  for (const [posicao, secao] of secoes.entries()) {
    const id = `${prefixo}-${posicao}`;
    const bloco = criar('div', 'administracao-indice-grupo');
    bloco.dataset.grupo = secao.grupo;
    const titulo = criar('p', 'administracao-indice-titulo', secao.grupo);
    titulo.id = id;
    const lista = criar('ul', 'administracao-indice-lista');
    lista.setAttribute('aria-labelledby', id);
    for (const area of secao.areas) {
      const item = document.createElement('li');
      const link = criar('a', 'administracao-indice-link', area.rotulo);
      link.href = `#administracao/${area.id}`;
      link.dataset.area = area.id;
      if (area.id === 'dar-acesso') {
        link.setAttribute('aria-label', area.rotulo);
        link.append(criar('span', 'administracao-indice-escopo', 'Conta e vínculo com casos'));
      }
      item.append(link);
      lista.append(item);
    }
    if (configuracao && secao.grupo === 'Modelos de cuidado') {
      for (const [rotulo, chave] of [
        ['Roteiro de anamnese', ROTEIRO_ANAMNESE],
        ['Modelos de plano', BIBLIOTECA_PLANOS],
      ] as const) {
        const item = document.createElement('li');
        const link = criar('a', 'administracao-indice-link', rotulo);
        link.href = '#administracao/configuracao';
        link.addEventListener('click', (evento) => {
          if (
            evento.button !== 0 ||
            evento.ctrlKey ||
            evento.metaKey ||
            evento.altKey ||
            evento.shiftKey
          )
            return;
          const nav = link.closest('nav, #administracao-abas');
          if (nav?.querySelector('a[data-area="configuracao"][aria-current="page"]')) {
            evento.preventDefault();
            const seletor = link.closest('details');
            if (seletor && nav.getAttribute('data-modo') === 'compacto') seletor.open = false;
          }
          pedirAjuste(chave);
        });
        item.append(link);
        lista.append(item);
      }
    }
    bloco.append(titulo, lista);
    raiz.append(bloco);
  }
  return raiz;
}

const destinosPessoas = [
  ['acessos', 'Pessoas e contas', 'Cadastros e vínculos'],
  ['equipe', 'Equipe', 'Convites, perfis e fotos'],
  ['financeiro-concessao', 'Financeiro', 'Delegar acesso financeiro'],
  ['plano-de-crise', 'Plano de crise', 'Escolher quem aprova'],
] as const;

/** A central só navega. Cada destino monta a sua própria consulta, com a permissão vigente. */
function desenharCentralPessoas(
  caminho: HTMLElement,
  areas: readonly AreaIndice[],
  atual: AreaIndice,
) {
  const anterior = caminho.nextElementSibling;
  const existente = anterior?.classList.contains('central-pessoas-acessos') ? anterior : null;
  const ids = new Set(areas.map(({ id }) => id));
  const destinos = destinosPessoas.filter(([id]) => ids.has(id));
  if (grupoDaArea(atual.id) !== 'Pessoas e acessos' || !ids.has('acessos') || destinos.length < 2) {
    existente?.remove();
    return;
  }
  const assinatura = destinos.map(([id]) => id).join('|');
  const central = existente ?? criar('nav', 'central-pessoas-acessos');
  if (!existente) {
    central.setAttribute('aria-label', 'Pessoas e acessos');
    caminho.after(central);
  }
  if (central.getAttribute('data-destinos') !== assinatura) {
    central.setAttribute('data-destinos', assinatura);
    central.replaceChildren(
      ...destinos.map(([id, titulo, descricao]) => {
        const link = criar('a', 'central-pessoas-destino');
        link.href = `#administracao/${id}`;
        link.dataset.destino = id;
        link.append(
          criar('strong', 'central-pessoas-titulo', titulo),
          criar('span', 'central-pessoas-acao', descricao),
        );
        return link;
      }),
    );
  }
  for (const link of central.querySelectorAll<HTMLAnchorElement>('a[data-destino]')) {
    if (link.dataset.destino === atual.id) link.setAttribute('aria-current', 'page');
    else if (atual.id === 'convidar-equipe' && link.dataset.destino === 'equipe')
      link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}

/** Largura útil do painel administrativo a partir da qual o índice fica ao lado. */
export const LARGURA_INDICE_AMPLO = 920;

const observados = new WeakMap<HTMLElement, ResizeObserver>();

/** Amplo: lista sempre aberta ao lado do painel. Compacto: botão que abre a lista. */
function aplicarModo(nav: HTMLElement, largura: number): void {
  if (largura <= 0 && nav.dataset.modo) return;
  const modo = largura >= LARGURA_INDICE_AMPLO ? 'amplo' : 'compacto';
  const seletor = nav.querySelector('details');
  if (nav.dataset.modo === modo) return;
  nav.dataset.modo = modo;
  if (seletor) seletor.open = modo === 'amplo';
}

function observarLargura(nav: HTMLElement): void {
  const grade = nav.parentElement;
  if (!grade || observados.has(nav)) return;
  aplicarModo(nav, grade.getBoundingClientRect().width);
  if (typeof ResizeObserver === 'undefined') return;
  const observador = new ResizeObserver(([entrada]) => {
    if (entrada) aplicarModo(nav, entrada.contentRect.width);
  });
  observador.observe(grade);
  observados.set(nav, observador);
}

/** Desenha (ou atualiza) o índice em `nav` e o caminho em `caminho`.
 *
 * Uma única lista de links: em modo amplo o `<details>` fica aberto e o botão oculto;
 * em modo compacto o botão mostra grupo e área atuais e abre a mesma lista.
 * A estrutura só é refeita quando o conjunto autorizado muda: refazê-la a cada troca
 * descartava o elemento sob o cursor e o foco, e a faixa piscava junto com o painel. */
export function desenharIndiceAdministracao(
  nav: HTMLElement,
  caminho: HTMLElement,
  areas: readonly AreaIndice[],
  atual: AreaIndice,
  opcoes: { abrirSeletor?: boolean } = {},
): void {
  const assinatura = areas.map(({ id }) => id).join('|');
  const manterAberto =
    nav.dataset.modo === 'compacto' && nav.querySelector('details')?.open === true;
  if (nav.dataset.areas !== assinatura) {
    nav.dataset.areas = assinatura;
    const seletor = criar('details', 'administracao-indice-seletor');
    const resumo = criar('summary', 'administracao-indice-botao');
    resumo.append(
      criar('span', 'administracao-indice-botao-grupo'),
      criar('span', 'administracao-indice-botao-area'),
    );
    const painel = criar('div', 'administracao-indice-painel');
    painel.append(listaAgrupada(agruparAreas(areas), 'administracao-grupo'));
    seletor.append(resumo, painel);
    // Esc fecha e devolve o foco ao botão; escolher uma área também fecha.
    seletor.addEventListener('keydown', (evento) => {
      if (nav.dataset.modo === 'amplo' || evento.key !== 'Escape' || !seletor.open) return;
      evento.preventDefault();
      seletor.open = false;
      resumo.focus();
    });
    // No modo amplo o botão fica oculto; o índice não pode ser recolhido por clique.
    resumo.addEventListener('click', (evento) => {
      if (nav.dataset.modo === 'amplo') evento.preventDefault();
    });
    nav.replaceChildren(seletor);
    delete nav.dataset.modo;
    observados.get(nav)?.disconnect();
    observados.delete(nav);
  }
  observarLargura(nav);
  // Uma área só (a conta do Financeiro, ou quem só tem a audiência financeira): índice e
  // caminho repetiriam o título da página, então saem de cena (fatia 7).
  const unica = areas.length === 1;
  nav.hidden = unica;
  caminho.hidden = unica;

  desenharCentralPessoas(caminho, areas, atual);
  const grupo = grupoDaArea(atual.id);
  const destacada = areaNoIndice(atual.id, areas);
  for (const link of nav.querySelectorAll<HTMLAnchorElement>('a[data-area]')) {
    if (link.dataset.area === atual.id) link.setAttribute('aria-current', 'page');
    // A área de origem de um comando contextual fica destacada, sem fingir ser a página.
    else if (link.dataset.area === destacada) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
  for (const bloco of nav.querySelectorAll<HTMLElement>('.administracao-indice-grupo')) {
    if (bloco.dataset.grupo === grupo) bloco.dataset.atual = '';
    else delete bloco.dataset.atual;
  }
  const rotuloAtual =
    agruparAreas(areas)
      .flatMap(({ areas: doGrupo }) => doGrupo)
      .find(({ id }) => id === atual.id)?.rotulo ?? atual.rotulo;
  const botaoGrupo = nav.querySelector('.administracao-indice-botao-grupo');
  const botaoArea = nav.querySelector('.administracao-indice-botao-area');
  if (botaoGrupo) botaoGrupo.textContent = grupo;
  if (botaoArea) botaoArea.textContent = rotuloAtual;
  // Entrada geral com várias áreas: o seletor compacto já chega aberto (SC-VIS-023-A). Ele
  // fecha quando a área muda; redesenhar a mesma área (revalidação) não o fecha.
  const seletor = nav.querySelector('details');
  const mudouArea = nav.dataset.atual !== atual.id;
  nav.dataset.atual = atual.id;
  if (seletor) {
    if (
      nav.dataset.modo === 'amplo' ||
      opcoes.abrirSeletor === true ||
      (manterAberto && !mudouArea)
    )
      seletor.open = true;
    else if (mudouArea) seletor.open = false;
  }

  const origem = areas.find(
    ({ id }) => id === lugarDe(atual.id).dentroDe && atual.id === 'convidar-equipe',
  );
  const partes = ['Administração', grupo, ...(origem ? [origem.rotulo] : [])];
  caminho.replaceChildren(
    ...partes.map((parte) => criar('span', 'administracao-caminho-parte', parte)),
  );
}
