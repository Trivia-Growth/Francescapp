/** Somente para a apresentação. A edição e a gravação conservam o texto original. */
export function rotuloExibicao(texto: string): string {
  return texto.replace(/^\s*\[teste\]\s+(?=\S)/iu, '');
}

/** Algumas listagens juntam preferência, nome completo e código em uma única linha. */
export function nomeExibicao(texto: string): string {
  return texto.split(' · ').map(rotuloExibicao).join(' · ');
}

/** Nunca abreviar duas contas diferentes para a mesma opção de atribuição. */
export function nomeConta(
  conta: { id: string; nome: string | null },
  contas: readonly { id: string; nome: string | null }[],
): string {
  const nome = rotuloExibicao(conta.nome ?? 'Conta da equipe');
  const repetido = contas.some(
    (outra) =>
      outra.id !== conta.id &&
      rotuloExibicao(outra.nome ?? 'Conta da equipe').toLocaleLowerCase('pt-BR') ===
        nome.toLocaleLowerCase('pt-BR'),
  );
  if (!repetido) return nome;
  return `${nome} · ${conta.nome !== null && conta.nome !== nome ? 'demonstração · ' : ''}conta …${conta.id.slice(-6)}`;
}
