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
  ) => Promise<ReactElement>;
  portalFamiliar?: true;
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
  /** Ids que ficam na primeira faixa; os demais entram em "Mais seções". Sem esta lista, ou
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
  if (item && (!['diario', 'documentos'].includes(secao) || !UUID.test(item))) return null;
  return { id: id.toLowerCase(), secao, ...(item && { item: item.toLowerCase() }) };
}

/** Todas as seções que a Ficha sabe montar, de qualquer perfil. Endereço com uma delas fora
 *  do acesso da conta é recusa anunciada; outro texto é só endereço desconhecido. */
const SECOES_CONHECIDAS = new Set([
  'visao',
  'linha-tempo',
  'diario',
  'pendencias',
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

export function secaoConhecidaDaFicha(secao: string): boolean {
  return SECOES_CONHECIDAS.has(secao);
}

export function hashFicha(id: string, secao: string, item?: string): string {
  return `#paciente/${id}/${secao}${item ? `/${item}` : ''}`;
}

export function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  const primeira = partes[0];
  if (!primeira) return '?';
  const ultima = partes.length > 1 ? partes[partes.length - 1] : '';
  return `${Array.from(primeira)[0] ?? ''}${ultima ? (Array.from(ultima)[0] ?? '') : ''}`.toLocaleUpperCase(
    'pt-BR',
  );
}
