/** Pedido de uma só vez para a Configuração abrir já no ajuste indicado (caderno v2, ADM-04:
 *  "Ajustar regra" abria o topo de mais de 90 ajustes). O pedido vale para a próxima montagem
 *  da Configuração e é consumido nela; não muda rota nem permissão. */
export const ROTEIRO_ANAMNESE = 'ffcm.anamnese.roteiro';
export const BIBLIOTECA_PLANOS = 'modelos-de-plano';

let abrirNaTela: ((chave: string) => void) | undefined;

export function acompanharPedidos(abrir: (chave: string) => void) {
  abrirNaTela = abrir;
  return () => {
    if (abrirNaTela === abrir) abrirNaTela = undefined;
  };
}

let pedido: string | null = null;

export const CHAVE_REGRA_ATENCAO = 'ffcm.atencao.dias_sem_registro';

export function pedirAjuste(chave: string): void {
  if (abrirNaTela) abrirNaTela(chave);
  else pedido = chave;
}

export function tomarAjustePedido(): string | null {
  const chave = pedido;
  pedido = null;
  return chave;
}

/** Identificador do campo de um ajuste na Configuração. */
export function idCampoAjuste(chave: string): string {
  return `configuracao-${chave.replace(/[^a-z0-9]+/g, '-')}`;
}
