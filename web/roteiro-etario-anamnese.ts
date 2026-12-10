import type { FaixaEtariaAnamnese } from '../packages/contracts/src/anamnese.js';

const perguntasPorFaixa: Record<FaixaEtariaAnamnese, readonly string[]> = {
  infantil: [
    'História clínica :: Gestação e desenvolvimento',
    'Funcionalidade :: Linguagem e brincadeira',
    'Funcionalidade :: Sono e alimentação na infância',
    'Funcionalidade :: Escola e participação na infância',
    'Emocional e comportamental :: Regulação sensorial',
    'Família e ambiente :: Cuidadores e rotina de apoio',
    'Funcionalidade :: Autonomia esperada para a etapa',
  ],
  adolescente: [
    'Funcionalidade :: Escola na adolescência',
    'Família e ambiente :: Pares, pertencimento e relações',
    'Família e ambiente :: Privacidade na adolescência',
    'Funcionalidade :: Autonomia progressiva',
    'Emocional e comportamental :: Riscos e recursos protetivos na adolescência',
  ],
  adulto: [
    'Funcionalidade :: Trabalho e participação social',
    'Família e ambiente :: Moradia e relações na vida adulta',
    'Funcionalidade :: Organização financeira',
    'Funcionalidade :: Autocuidado e responsabilidades na vida adulta',
  ],
};

export function roteiroPorFaixa(
  linhas: readonly string[],
  faixa: FaixaEtariaAnamnese | null | undefined,
): readonly string[] {
  const comuns: string[] = [];
  const especificas: string[] = [];
  for (const linha of linhas) {
    const marcada = /^(infantil|adolescente|adulto)\s*\|\s*(.+)$/i.exec(linha.trim());
    if (!marcada) comuns.push(linha);
    else if (marcada[1]?.toLowerCase() === faixa && marcada[2]?.includes('::'))
      especificas.push(marcada[2]);
  }
  if (!faixa) return comuns;
  if (especificas.length) return [...comuns, ...especificas];
  return comuns.length ? [...comuns, ...perguntasPorFaixa[faixa]] : comuns;
}
