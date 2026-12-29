import { nomeExibicao } from './rotulo-exibicao.js';
import {
  PASSOS_CADASTRO,
  type ModoPassoCadastro,
  passoPreAnamnese,
  secaoDoCadastroGuiado,
  passoDaSecaoCadastro,
  secaoDoPassoCadastro,
  secaoInicialCadastroGuiado,
} from './cadastro-guiado.js';
import type { ReactElement } from 'react';
import type { SituacaoCaso } from '../packages/contracts/src/cadastro.js';

export type PacienteFicha = {
  id: string;
  nome: string;
  nome_preferencia: string | null;
  /** Só a lista do Administrador traz a situação; sem ela o cabeçalho não afirma nada. */
  situacao?: SituacaoCaso | null;
};

export type PontosPortalFamiliar = {
  acolhimento: HTMLElement;
  foto: HTMLElement;
  etiquetas: HTMLElement;
  atalhos: HTMLElement;
  avisos: HTMLElement;
};

export type SecaoFicha = {
  id: string;
  rotulo: string;
  rotuloAtalho?: string;
  /** Seção carregada sob demanda e renderizada no painel React da ficha. */
  compor?: (
    pendente: (pendente: boolean) => void,
    pontosPortal?: PontosPortalFamiliar,
    modoCadastro?: ModoPassoCadastro,
  ) => Promise<ReactElement>;
  portalFamiliar?: true;
  /** Passo com navegação própria, fora das abas. */
  guiaCadastro?: true;
  /** Destino canônico anunciado pelos atalhos do Portal, visível no índice quando aberto. */
  destinoPortal?: true;
  /** Aviso de descarte quando a seção tem alteração não confirmada. */
  descarte?: string;
};

export type AcaoFichaEquipe =
  | 'registrar-evolucao'
  | 'anexar-documento'
  | 'novo-objetivo'
  | 'agendar-compromisso';

export type OpcoesFicha = {
  paciente: PacienteFicha;
  secoes: SecaoFicha[];
  consultarRetrato?: (sinal: AbortSignal) => Promise<{ foto: string | null }>;
  aoRecusarRetrato?: (erro: unknown, sinal: AbortSignal) => void;
  nivelTitulo?: 1 | 2;
  acoesEquipe?: readonly AcaoFichaEquipe[];
  aoAbrirDestino?: (acao: AcaoFichaEquipe) => void;
  /** Ids das abas fixas; os demais entram em "Mais" (equipe) ou "Mais seções". Sem esta lista, ou
   * se ela cobrir todas as seções recebidas, a ficha mantém a faixa única de sempre. */
  primarias?: readonly string[];
  /** Assíncrona desde que a confirmação passou a ser desenhada na própria página. */
  confirmar: (mensagem: string) => Promise<boolean>;
  aoSelecionar: (secao: string) => void;
  aoVoltar: () => void;
};

export type Ficha = {
  secaoAtual(): string;
  pendencia(): { secao: string; mensagem: string } | null;
  selecionar(secao: string, opcoes?: { confirmar?: boolean }): Promise<boolean>;
  /** Remove o conteúdo carregado da seção atual e invalida respostas pendentes. */
  limparSecao(): void;
  remontarSecao(): void;
  secaoVazia(): boolean;
  focarTitulo(): void;
  desmontar(): void;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type RotaFicha = { id: string; secao: string; item?: string };

/** O fragmento nunca vai ao servidor; mesmo assim só um identificador opaco entra nele. */
export function lerRotaFicha(hash: string): RotaFicha | null {
  const encontrada = /^#paciente\/([^/]+)\/([a-z-]{1,24})(?:\/([^/]+))?$/.exec(hash);
  if (!encontrada) return null;
  const [, id, secao, item] = encontrada;
  if (!id || !secao || !UUID.test(id)) return null;
  if (passoDaSecaoCadastro(secao)) return null;
  if (secao === secaoInicialCadastroGuiado && item) {
    if (item === passoPreAnamnese)
      return { id: id.toLowerCase(), secao: secaoDoPassoCadastro(passoPreAnamnese) };
    const passo = PASSOS_CADASTRO.find(({ id }) => id === item);
    return passo ? { id: id.toLowerCase(), secao: secaoDoPassoCadastro(passo.id) } : null;
  }
  if (
    item &&
    (!['diario', 'documentos', 'rede', 'equipe', 'agenda-familiar'].includes(secao) ||
      !UUID.test(item))
  )
    return null;
  if (!item) return { id: id.toLowerCase(), secao };
  // A Ficha regrava o endereço sem o item antes de a seção montar: o destaque espera aqui.
  if (secao === 'agenda-familiar')
    destaquePendente = { id: id.toLowerCase(), item: item.toLowerCase() };
  return { id: id.toLowerCase(), secao, item: item.toLowerCase() };
}

let destaquePendente: { id: string; item: string } | null = null;

/** Entrega uma vez o compromisso em destaque pedido para este paciente. */
export function tomarDestaqueAgendaFamilia(pacienteId: string): string | undefined {
  if (destaquePendente?.id !== pacienteId.toLowerCase()) return undefined;
  const { item } = destaquePendente;
  destaquePendente = null;
  return item;
}

/** Todas as seções que a Ficha sabe montar, de qualquer perfil. Endereço com uma delas fora
 *  do acesso da conta é recusa anunciada; outro texto é só endereço desconhecido. */
const SECOES_CONHECIDAS = new Set([
  'visao',
  'linha-tempo',
  'diario',
  'pendencias',
  'preferencias',
  'tarefas',
  'documentos',
  'plano',
  'orientacoes',
  'encaminhamentos',
  'anamnese',
  'saude',
  'crise',
  'contexto',
  'rede',
  'meu-turno',
  'execucao-cuidado',
  'escala-turnos',
  'cadastro',
  'equipe',
  'gestao-caso',
  'exportacao',
  'acesso-familia',
  'dados',
  'relatorios-turno',
  'relatorio-mensal',
  'agenda-familiar',
  'falar-com-equipe',
  'mensagens-familia',
]);
export const ACESSO_NEGADO_SECAO = 'Você não tem acesso a esta seção.';

/** Seções do CM responsável (gestão do caso). Para a conta Profissional, só entram depois que
 *  a leitura de "meus casos" confirma a gestão. */
export const SECOES_DE_GESTAO: ReadonlySet<string> = new Set([
  'relatorio-mensal',
  'equipe',
  'gestao-caso',
  'exportacao',
  'acesso-familia',
]);

/** Endereço direto (ou recarga) numa seção de gestão antes de a gestão ser conhecida: a recusa
 *  espera a confirmação, e a seção abre se a conta for a gestora (caderno v2, CM-04). */
export function secaoAguardaGestao(secao: string, gestao: boolean | undefined): boolean {
  return gestao === undefined && SECOES_DE_GESTAO.has(secao);
}

export function secaoConhecidaDaFicha(secao: string): boolean {
  return SECOES_CONHECIDAS.has(secao) || secaoDoCadastroGuiado(secao);
}

/** Caso aberto pelo clique no aviso de novo vínculo: só ele abre a ficha do profissional por ID,
 * sem depender da lista da Carteira. Uso único; os demais caminhos seguem o fluxo de sempre. */
let casoAbertoPeloAviso: string | null = null;
export function marcarAberturaPeloAviso(pacienteId: string): void {
  casoAbertoPeloAviso = pacienteId;
}
/** Só o clique simples (botão principal, sem tecla modificadora) navega nesta aba; os demais abrem
 *  outra aba ou nada, e não podem deixar a marca pendente. */
export function marcarAberturaPeloClique(
  evento: {
    button: number;
    ctrlKey: boolean;
    metaKey: boolean;
    shiftKey: boolean;
    altKey: boolean;
  },
  pacienteId: string,
): void {
  if (evento.button !== 0 || evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey)
    return;
  marcarAberturaPeloAviso(pacienteId);
}
/** Troca ou encerramento de sessão: a marca de uma conta não vale para a próxima. */
export function esquecerAberturaPeloAviso(): void {
  casoAbertoPeloAviso = null;
}
export function consumirAberturaPeloAviso(pacienteId: string): boolean {
  const doAviso = casoAbertoPeloAviso === pacienteId;
  casoAbertoPeloAviso = null;
  return doAviso;
}

export function hashFicha(id: string, secao: string, item?: string): string {
  const passo = passoDaSecaoCadastro(secao);
  if (passo) return `#paciente/${id}/${secaoInicialCadastroGuiado}/${passo}`;
  return `#paciente/${id}/${secao}${item ? `/${item}` : ''}`;
}

/** Destino da busca global (J14) para a família: a Agenda com o compromisso em destaque. */
export function hashCompromissoFamilia(pacienteId: string, compromissoId: string): string {
  return `#paciente/${pacienteId}/agenda-familiar/${compromissoId}`;
}

/** O código externo continua visível, em uma linha própria, sem mudar o nome cadastrado. */
export function identificarCaso(texto: string) {
  const limpo = nomeExibicao(texto);
  const partes = /^(.+) · (CM-\d{4}-\d+)$/.exec(limpo);
  return partes
    ? { nome: partes[1] ?? limpo, codigo: partes[2] }
    : { nome: limpo, codigo: undefined };
}

export function iniciais(nome: string): string {
  // Só letras e números contam (caderno v2, ADM-11/CM-11): "[TESTE] Família" virava "[F".
  const partes = identificarCaso(nome)
    .nome.trim()
    .split(/\s+/)
    .map((parte) => /[\p{L}\p{N}]/u.exec(parte)?.[0] ?? '')
    .filter(Boolean);
  const primeira = partes[0];
  if (!primeira) return '?';
  const ultima = partes.length > 1 ? partes[partes.length - 1] : '';
  return `${primeira}${ultima ?? ''}`.toLocaleUpperCase('pt-BR');
}

/** Abas fixas da ficha da equipe (item 34, problema 8): a única navegação do caso. Cada
 * perfil só vê as que já recebe em `secoesDaFicha`; o restante fica em "Mais", agrupado por
 * tarefa. Anamnese é informação principal e fica logo depois da Visão (14/12/2026). Tarefas fica logo depois de Pendências (atribuição por conta, 07/12/2026); vale para
 * todo perfil cuja audiência entrega a seção — profissional hoje, e a Administradora quando a
 * atribuição por conta (#300) lhe der leitura de tarefas em qualquer caso.
 *
 * Família não tem "Visão do caso" e sua lista é curta: sem "visao" como âncora, a ficha usa
 * a faixa única (`ficha-paciente.ts` cai nela quando nenhum id de `primarias` bate). */
export const abasFixasDaFicha = [
  'visao',
  'anamnese',
  'diario',
  'plano',
  'pendencias',
  'tarefas',
  'documentos',
  'linha-tempo',
  'meu-turno',
] as const;

export function destinosPrimarios(secoes: readonly Pick<SecaoFicha, 'id'>[]): string[] {
  const disponiveis = new Set(secoes.map((secao) => secao.id));
  if (!disponiveis.has('visao')) return [];
  return abasFixasDaFicha.filter((id) => disponiveis.has(id));
}
