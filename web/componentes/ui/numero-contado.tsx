import { useLayoutEffect, useState } from 'react';

/** Número de indicador que conta de zero até o valor na PRIMEIRA exibição, em 500 ms, e depois
 *  só muda de valor sem animar (VIS-013, regra reaberta em 05/12/2026).
 *
 *  - "Primeira exibição" é por `chave` e por sessão da página: voltar à tela ou atualizar o
 *    número não conta de novo.
 *  - O texto é UM nó que muda, não uma sobreposição: leitor de tela e teste leem o mesmo valor
 *    final. Os algarismos têm largura fixa (`tabular-nums` nos indicadores), então nada se
 *    mexe de lado durante a contagem.
 *  - Sem `matchMedia` (testes) ou com movimento reduzido, mostra o valor final na hora.
 *  - Só inteiros finitos e positivos contam; zero e o resto aparecem direto, porque contar
 *    "de zero para zero" não informa nada.
 *  - Não serve para valor monetário: um valor intermediário errado numa tela de dinheiro
 *    pode ser lido como o valor real. */
const exibidas = new Set<string>();
const DURACAO_MS = 500;

function semMovimento(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches !== true;
}

export function NumeroContado({
  chave,
  valor,
  formatar = (n) => String(n),
}: {
  chave: string;
  valor: number;
  formatar?: (numero: number) => string;
}) {
  const [mostrado, definirMostrado] = useState(valor);
  useLayoutEffect(() => {
    const contar = !exibidas.has(chave) && Number.isInteger(valor) && valor > 0 && !semMovimento();
    exibidas.add(chave);
    if (!contar) {
      definirMostrado(valor);
      return;
    }
    definirMostrado(0);
    const inicio = performance.now();
    let quadro = 0;
    const passo = (agora: number) => {
      const t = Math.min(1, (agora - inicio) / DURACAO_MS);
      definirMostrado(Math.round(valor * (1 - (1 - t) ** 3)));
      if (t < 1) quadro = requestAnimationFrame(passo);
    };
    quadro = requestAnimationFrame(passo);
    return () => {
      cancelAnimationFrame(quadro);
      definirMostrado(valor);
    };
  }, [valor, chave]);
  return <>{formatar(mostrado)}</>;
}
