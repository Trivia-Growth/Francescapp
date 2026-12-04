/** Critérios retomáveis das telas administrativas (redesign 3.4).
 *
 * Auditoria e Financeiro lembram filtros e página para a volta à tela na mesma sessão. Só
 * critérios, nunca registros. A memória vale para uma identidade e sessão: ler com outra
 * identidade descarta o resto, e `main.ts` a esquece no logout, na troca de conta ou de
 * escopo e quando a audiência financeira deixa de valer; as telas a esquecem ao receber
 * recusa de acesso. Módulo pequeno e estático para que `main.ts` possa limpar sem carregar
 * as telas, que chegam por importação dinâmica. */

type Identidade = { usuario_id: string; session_id: string };
export type RecursoRetomavel = 'auditoria' | 'financeiro';

const memoria = new Map<RecursoRetomavel, { dono: string; valor: unknown }>();

const dono = (identidade: Identidade) => `${identidade.usuario_id}:${identidade.session_id}`;

export function lerRetomada<T>(recurso: RecursoRetomavel, identidade: Identidade): T | undefined {
  const guardada = memoria.get(recurso);
  if (!guardada) return undefined;
  if (guardada.dono !== dono(identidade)) {
    memoria.delete(recurso);
    return undefined;
  }
  return guardada.valor as T;
}

export function gravarRetomada(
  recurso: RecursoRetomavel,
  identidade: Identidade,
  valor: unknown,
): void {
  memoria.set(recurso, { dono: dono(identidade), valor });
}

/** Sem argumento, esquece tudo (logout, troca de identidade ou de escopo). */
export function esquecerRetomada(recurso?: RecursoRetomavel): void {
  if (recurso) memoria.delete(recurso);
  else memoria.clear();
}
