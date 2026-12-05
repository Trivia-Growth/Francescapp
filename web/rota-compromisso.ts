/** J14 sobre J5: endereço de um compromisso na Agenda da operação. O dia civil (São Paulo)
 *  vem no endereço para a Agenda abrir direto na data, sem consulta por identificador. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const dia = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' });

export function hashCompromissoAgenda(compromissoId: string, inicio: string): string {
  return `#agenda/compromisso/${compromissoId}/${dia.format(new Date(inicio))}`;
}

export function lerDestaqueAgenda(hash: string): { id: string; dia: string } | null {
  const achado = /^#agenda\/compromisso\/([^/]+)\/(\d{4}-\d{2}-\d{2})$/.exec(hash);
  if (!achado?.[1] || !achado[2] || !UUID.test(achado[1])) return null;
  if (Number.isNaN(Date.parse(`${achado[2]}T12:00:00Z`))) return null;
  return { id: achado[1].toLowerCase(), dia: achado[2] };
}
