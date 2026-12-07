/** bff-lista: identidade do pedido compartilhado da tela da Lista e da marca de 404. Inclui o
 * `session_id`: outra sessão da mesma pessoa nunca reaproveita a tela nem herda o 404. */
export function assinaturaTelaLista(
  sessao: {
    session_id: string;
    usuario: { id: string };
  },
  assinaturaPerfil: string,
): string {
  return `${sessao.session_id}:${sessao.usuario.id}:${assinaturaPerfil}`;
}

export function chaveTelaLista(assinatura: string, filtros: object | undefined): string {
  return `${assinatura}|${JSON.stringify(filtros ?? {})}`;
}
