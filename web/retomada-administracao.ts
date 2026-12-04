/** Critérios retomáveis das telas administrativas (redesign 3.4).
 *
 * Auditoria e Financeiro lembram filtros e página para a volta à tela na mesma sessão. Só
 * critérios, nunca registros. A memória vale para uma identidade e sessão: ler com outra
 * identidade descarta o resto, e `main.ts` a esquece no logout, na troca de conta ou de
 * escopo e quando a audiência financeira deixa de valer; as telas a esquecem ao receber
 * recusa de acesso. Módulo pequeno e estático para que `main.ts` possa limpar sem carregar
 * as telas, que chegam por importação dinâmica. */

type Identidade = { usuario_id: string; session_id: string };
export type PedidoAuditoria = {
  filtros: { caso: string; acao: string; resultado: string; de: string; ate: string };
  cursor: string | undefined;
  anteriores: (string | undefined)[];
};
export type RetomadaFinanceiro = {
  aba: 'valores' | 'despesas' | 'apuracao';
  valores?: { profissional: string };
  despesas?: { caso: string };
  apuracao?: { profissional: string; inicio: string; fim: string };
};

type Retomadas = { auditoria: PedidoAuditoria; financeiro: RetomadaFinanceiro };
type RecursoRetomavel = keyof Retomadas;
const memoria: { [R in RecursoRetomavel]: { dono: string; valor: Retomadas[R] } | undefined } = {
  auditoria: undefined,
  financeiro: undefined,
};

const dono = (identidade: Identidade) => `${identidade.usuario_id}:${identidade.session_id}`;

export function lerRetomada<R extends RecursoRetomavel>(
  recurso: R,
  identidade: Identidade,
): Retomadas[R] | undefined {
  const guardada = memoria[recurso];
  if (!guardada) return undefined;
  if (guardada.dono !== dono(identidade)) {
    memoria[recurso] = undefined;
    return undefined;
  }
  return guardada.valor;
}

export function gravarRetomada<R extends RecursoRetomavel>(
  recurso: R,
  identidade: Identidade,
  valor: Retomadas[R],
): void {
  memoria[recurso] = { dono: dono(identidade), valor };
}

/** Sem argumento, esquece tudo (logout, troca de identidade ou de escopo). */
export function esquecerRetomada(recurso?: RecursoRetomavel): void {
  if (!recurso || recurso === 'auditoria') memoria.auditoria = undefined;
  if (!recurso || recurso === 'financeiro') memoria.financeiro = undefined;
}
