/** Transição nativa entre as telas da casca (Home, Casos e Ficha), pela View Transitions API.
 *
 *  Só a navegação que a pessoa pediu usa esta função: abrir uma ficha, voltar, trocar de
 *  destino pela lateral. Sair, perder o acesso e trocar de identidade NUNCA passam por aqui,
 *  porque a transição mostraria uma imagem da tela anterior por até 240 ms (VIS-013: nenhuma
 *  saída de conteúdo protegido é animada). Quem encerra a sessão chama `cancelarTransicao`,
 *  que descarta a imagem no ato.
 *
 *  A troca (`troca`) roda dentro do callback do navegador, um quadro depois da chamada, e não
 *  na hora: é assim que a API captura o quadro anterior. Por isso só se embrulha uma ação
 *  folha, depois da qual a tela não lê o DOM de forma síncrona.
 *
 *  Sem suporte (ou com movimento reduzido) a troca roda na hora, sem transição nenhuma. */
let ativa: ViewTransition | null = null;
/** Sobe a cada `cancelarTransicao`: uma troca já agendada, que o navegador ainda chamaria depois
 *  do fim da sessão, sai sem agir. */
let epoca = 0;

function movimentoReduzido(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

export function comTransicao(troca: () => void): void {
  if (typeof document.startViewTransition !== 'function' || movimentoReduzido()) {
    troca();
    return;
  }
  // Duas navegações em sequência: a primeira termina no ato, a segunda parte do estado novo.
  ativa?.skipTransition();
  const raiz = document.documentElement;
  // Enquanto a transição dura, ela é o único movimento: a entrada própria de cada tela
  // (`mov-entrada-contexto`) ficaria somada a ela.
  raiz.dataset.transicao = '';
  const marca = epoca;
  const transicao = document.startViewTransition(() => {
    if (marca === epoca) troca();
  });
  ativa = transicao;
  const encerrar = () => {
    if (ativa === transicao) {
      ativa = null;
      delete raiz.dataset.transicao;
    }
  };
  transicao.finished.then(encerrar, encerrar);
}

/** Encerra já a transição em curso e descarta a troca ainda não executada. */
export function cancelarTransicao(): void {
  epoca += 1;
  ativa?.skipTransition();
}
