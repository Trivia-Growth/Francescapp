/** Quem vê o painel "Relatos enviados pela família" (2B, D2B-3): o case manager e a
 * Administradora. O servidor ainda exige a titularidade do CM; um CM que não é o titular recebe a
 * explicação, sem botão que dê 403. Módulo mínimo para o painel continuar carregado sob demanda. */
export function mostraRelatosPortal(usuario: {
  perfil: string;
  funcao?: string | null;
}): boolean {
  return (
    usuario.perfil === 'administrador' ||
    (usuario.perfil === 'profissional' && usuario.funcao === 'case_manager')
  );
}
