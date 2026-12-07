/** Navegação da conta do Financeiro (fatia 7, decisão D1 de 04/12/2026).
 *
 *  A conta `financeiro` não tem Seu dia, Pessoas acompanhadas, Ficha, Diário, Meu turno nem
 *  Tarefas: a lateral dela é a área financeira, com as abas como destinos próprios, mais
 *  Como funciona. Esconder destinos é conforto, não autorização: cada rota clínica continua
 *  negada no servidor e no banco para este perfil. */

import { ROTA_INSTALACAO } from './instalacao.js';

export type AbaFinanceiro =
  | 'fechar-mes'
  | 'mensal'
  | 'familias'
  | 'valores'
  | 'despesas'
  | 'apuracao'
  | 'notas-fiscais';

export const ROTA_FINANCEIRO = '#administracao/financeiro';

/** `curto` é o rótulo visível na barra do celular. O nome completo continua como nome
 *  acessível do link. */
export const destinosFinanceiro: readonly {
  aba: AbaFinanceiro;
  rotulo: string;
  curto: string;
  hash: string;
  /** Fora da barra inferior do celular (continua na lateral e em "Mais"): com o roteiro
   *  "Fechar o mês", sete destinos mais "Mais" quebravam os rótulos a 390 px. */
  foraDaBarra?: true;
}[] = [
  {
    aba: 'fechar-mes',
    curto: 'Fechar',
    rotulo: 'Fechar o mês',
    hash: `${ROTA_FINANCEIRO}/fechar-mes`,
  },
  { aba: 'mensal', curto: 'Mês', rotulo: 'Cobranças do mês', hash: `${ROTA_FINANCEIRO}/mensal` },
  {
    aba: 'familias',
    curto: 'Família',
    rotulo: 'Extrato da família',
    hash: `${ROTA_FINANCEIRO}/familias`,
  },
  {
    aba: 'valores',
    curto: 'Turno',
    rotulo: 'Valor por turno',
    hash: `${ROTA_FINANCEIRO}/valores`,
    foraDaBarra: true,
  },
  {
    aba: 'despesas',
    curto: 'Gastos',
    rotulo: 'Despesas do caso',
    hash: `${ROTA_FINANCEIRO}/despesas`,
  },
  { aba: 'apuracao', curto: 'Apurar', rotulo: 'Apuração', hash: `${ROTA_FINANCEIRO}/apuracao` },
  {
    aba: 'notas-fiscais',
    curto: 'Notas',
    rotulo: 'Notas fiscais',
    hash: `${ROTA_FINANCEIRO}/notas-fiscais`,
  },
];

const ROTA =
  /^#administracao\/financeiro(?:\/(fechar-mes|mensal|familias|valores|despesas|apuracao|notas-fiscais))?$/;

/** A aba pedida pelo endereço, ou null quando o endereço não escolhe aba. */
export function abaDaRotaFinanceira(hash: string): AbaFinanceiro | null {
  return (ROTA.exec(hash)?.[1] as AbaFinanceiro | undefined) ?? null;
}

/** Endereços que a conta do Financeiro abre; qualquer outro volta para a área financeira. */
export function rotaDoFinanceiro(hash: string): boolean {
  return ROTA.test(hash) || hash === '#regras' || hash === ROTA_INSTALACAO;
}

/** Aviso de troca de endereço feita por `history` (sem `hashchange`), para quem mostra a aba
 *  ativa: a lateral e a própria tela do Financeiro. */
const EVENTO_ROTA = 'ffcm:rota';

export function avisarRota(): void {
  window.dispatchEvent(new Event(EVENTO_ROTA));
}

export function assinarRota(aoMudar: () => void): () => void {
  const eventos = ['popstate', 'hashchange', EVENTO_ROTA] as const;
  for (const evento of eventos) window.addEventListener(evento, aoMudar);
  return () => {
    for (const evento of eventos) window.removeEventListener(evento, aoMudar);
  };
}

/** A troca de aba dentro da tela acompanha o endereço sem criar entrada de histórico nem
 *  mover o foco: o endereço só registra onde a pessoa está, para a lateral e para o voltar. */
export function registrarAbaNoEndereco(aba: AbaFinanceiro): void {
  if (!ROTA.test(window.location.hash)) return;
  const destino = `${ROTA_FINANCEIRO}/${aba}`;
  if (window.location.hash === destino) return;
  const { pathname, search } = window.location;
  window.history.replaceState(window.history.state, '', `${pathname}${search}${destino}`);
  avisarRota();
}
