/** Confirmações em portal da raiz React, com foco inicial no botão seguro. */
import { useRef, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { DialogoDaRecuperacao } from './bloqueio-dialogos-sessao.js';
import { Dialogo } from './componentes/ui/dialogo.js';

export type PedidoConfirmacao = {
  /** A consequência, em uma frase, como pergunta. Nunca "Continuar?". */
  titulo: string;
  /** O que mais quem decide precisa saber antes de responder. */
  detalhe?: string;
  /** Rótulo do botão que segue adiante, no mesmo verbo do título. */
  acao: string;
  /** Rótulo do botão seguro. O padrão volta ao que a pessoa estava fazendo. */
  cancelar?: string;
  /** Só para a decisão explícita de abandonar uma ficha bloqueada. */
  recuperarSessao?: boolean;
};

type PropsConfirmacaoAvulsa = {
  pedido: PedidoConfirmacao;
  aberta: boolean;
  aoResolver: (resposta: boolean) => void;
};

function ConfirmacaoAvulsa({ pedido, aberta, aoResolver }: PropsConfirmacaoAvulsa) {
  const resposta = useRef(false);

  return (
    <Dialogo
      aberto={aberta}
      aoFechar={() => aoResolver(resposta.current)}
      titulo={pedido.titulo}
      {...(pedido.detalhe ? { descricao: pedido.detalhe } : {})}
      medida="decisao"
      classe="confirmacao-avulsa gap-4 p-5"
      acoes={[
        // A ordem no DOM põe "seguir" antes do seguro: é a ordem de tabulação que as
        // provas guardam, e no celular o rodapé inverte visualmente para o seguro ficar
        // sob o polegar.
        {
          rotulo: pedido.acao,
          peso: 'secundario',
          marca: 'confirmar',
          aoAtivar: () => {
            resposta.current = true;
            return undefined;
          },
        },
        {
          rotulo: pedido.cancelar ?? 'Voltar',
          peso: 'principal',
          marca: 'cancelar',
          focoInicial: true,
        },
      ]}
    />
  );
}

type ConfirmacaoPendente = {
  id: number;
  pedido: PedidoConfirmacao;
  aberta: boolean;
  resolver(resposta: boolean): void;
};

const ouvintes = new Set<() => void>();
let pendentes: ConfirmacaoPendente[] = [];
let proximoId = 0;

function inscrever(ouvinte: () => void) {
  ouvintes.add(ouvinte);
  return () => {
    ouvintes.delete(ouvinte);
    if (ouvintes.size) return;
    const abandonadas = pendentes;
    pendentes = [];
    for (const pendente of abandonadas) pendente.resolver(false);
  };
}

function mudarPendentes(proximas: ConfirmacaoPendente[]) {
  pendentes = proximas;
  for (const ouvir of ouvintes) ouvir();
}

/** Bloquear a sessão invalida as decisões em aberto sem confirmar a ação. */
export function cancelarConfirmacoes(): void {
  if (!pendentes.length) return;
  const canceladas = pendentes.filter(({ aberta }) => aberta);
  flushSync(() => mudarPendentes([]));
  for (const confirmacao of canceladas) confirmacao.resolver(false);
}

function lerPendentes() {
  return pendentes;
}

function fecharConfirmacao(id: number, resposta: boolean) {
  const confirmacao = pendentes.find((pendente) => pendente.id === id);
  if (!confirmacao?.aberta) return;
  // O sinal pode abortar dentro do commit que desmonta a seção.
  mudarPendentes(
    pendentes.map((pendente) => (pendente.id === id ? { ...pendente, aberta: false } : pendente)),
  );
  confirmacao.resolver(resposta);
  // O Radix precisa concluir o fechamento e devolver o foco antes de desmontar.
  setTimeout(() => mudarPendentes(pendentes.filter((pendente) => pendente.id !== id)), 0);
}

/** O hospedeiro pertence à raiz da página e acompanha as chamadas de dentro e fora dela. */
export function Confirmacoes() {
  const confirmacoes = useSyncExternalStore(inscrever, lerPendentes);
  return confirmacoes.map(({ id, pedido, aberta }) => (
    <DialogoDaRecuperacao.Provider key={id} value={pedido.recuperarSessao === true}>
      <ConfirmacaoAvulsa
        pedido={pedido}
        aberta={aberta}
        aoResolver={(resposta) => fecharConfirmacao(id, resposta)}
      />
    </DialogoDaRecuperacao.Provider>
  ));
}

/** Cancelar, Esc e o aborto do sinal do chamador fecham o diálogo e resolvem `false`. */
export function confirmar(pedido: PedidoConfirmacao, sinal?: AbortSignal): Promise<boolean> {
  if (sinal?.aborted) return Promise.resolve(false);
  if (!ouvintes.size) {
    console.error('Confirmação chamada sem hospedeiro React.');
    return Promise.resolve(false);
  }
  return new Promise<boolean>((resolver) => {
    const id = ++proximoId;
    const aoAbortar = () => fecharConfirmacao(id, false);
    const confirmacao = {
      id,
      pedido,
      aberta: true,
      resolver(resposta: boolean) {
        sinal?.removeEventListener('abort', aoAbortar);
        resolver(resposta);
      },
    };
    sinal?.addEventListener('abort', aoAbortar, { once: true });
    flushSync(() => mudarPendentes([...pendentes, confirmacao]));
  });
}

/** Caso dominante: sair de uma tela com texto digitado que ninguém guardou ainda. */
export function confirmarDescarte(oQue: string): Promise<boolean> {
  return confirmar({
    titulo: `Descartar ${oQue}?`,
    detalhe: 'O que foi digitado e ainda não foi enviado se perde, e não há como recuperar.',
    acao: 'Descartar',
    cancelar: 'Continuar editando',
  });
}
