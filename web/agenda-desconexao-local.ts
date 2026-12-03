export type PedidoDesconexao = { operacao_id: string; versao: string };

export function chaveDesconexaoAgenda(usuarioId: string): string {
  return `ffcm-agenda-desconexao-incerta:${usuarioId}`;
}

export function lerPedidoDesconexao(usuarioId: string): {
  pedido: PedidoDesconexao | null;
  armazenamentoDisponivel: boolean;
} {
  const marcador = chaveDesconexaoAgenda(usuarioId);
  try {
    const salvo = localStorage.getItem(marcador);
    if (!salvo) return { pedido: null, armazenamentoDisponivel: true };
    const valor: unknown = JSON.parse(salvo);
    if (
      !valor ||
      typeof valor !== 'object' ||
      !('operacao_id' in valor) ||
      typeof valor.operacao_id !== 'string' ||
      !/^[0-9a-f-]{36}$/i.test(valor.operacao_id) ||
      !('versao' in valor) ||
      typeof valor.versao !== 'string' ||
      !/^\d{1,20}$/.test(valor.versao)
    )
      throw new Error();
    return {
      pedido: { operacao_id: valor.operacao_id, versao: valor.versao },
      armazenamentoDisponivel: true,
    };
  } catch {
    return { pedido: null, armazenamentoDisponivel: false };
  }
}
