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
  aba: 'fechar-mes' | 'mensal' | 'familias' | 'valores' | 'despesas' | 'apuracao' | 'notas-fiscais';
  /** Roteiro "Fechar o mês" (FR-126): mês, passo aberto e passos de conferência já abertos. */
  fecharMes?: { competencia: string; passo: string; vistos: string[] };
  valores?: { profissional: string };
  despesas?: { caso: string };
  apuracao?: { profissional: string; inicio: string; fim: string };
  mensal?: { competencia: string };
  familias?: { caso: string };
};

const dono = (identidade: Identidade) => `${identidade.usuario_id}:${identidade.session_id}`;

function criarRetomada<T>() {
  let guardada: { dono: string; valor: T } | undefined;
  return {
    ler(identidade: Identidade): T | undefined {
      if (guardada && guardada.dono !== dono(identidade)) guardada = undefined;
      return guardada?.valor;
    },
    gravar(identidade: Identidade, valor: T): void {
      guardada = { dono: dono(identidade), valor };
    },
    esquecer(): void {
      guardada = undefined;
    },
  };
}

export const retomadaAuditoria = criarRetomada<PedidoAuditoria>();
export const retomadaFinanceiro = criarRetomada<RetomadaFinanceiro>();

export function esquecerRetomada(): void {
  retomadaAuditoria.esquecer();
  retomadaFinanceiro.esquecer();
}
