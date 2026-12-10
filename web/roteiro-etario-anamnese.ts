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

export type SugestaoAnamnese = { secao: string; campo: string; sugestao_etaria?: true };

function lerLinha(linha: string): SugestaoAnamnese | undefined {
  const corte = linha.indexOf('::');
  if (corte < 0) return undefined;
  const secao = linha.slice(0, corte).trim();
  const campo = linha.slice(corte + 2).trim();
  if (!secao || !campo) return undefined;
  return { secao, campo };
}

function semDuplicatas(perguntas: readonly SugestaoAnamnese[]): SugestaoAnamnese[] {
  const vistas = new Set<string>();
  return perguntas.filter(({ secao, campo }) => {
    const chave = JSON.stringify([secao, campo]);
    if (vistas.has(chave)) return false;
    vistas.add(chave);
    return true;
  });
}

export function lerRoteiroAnamnese(
  linhas: readonly string[],
  faixa?: FaixaEtariaAnamnese | null,
): SugestaoAnamnese[] {
  const comuns: SugestaoAnamnese[] = [];
  const especificas: SugestaoAnamnese[] = [];
  for (const linha of linhas) {
    const marcada = /^(infantil|adolescente|adulto)\s*\|\s*(.*)$/i.exec(linha.trim());
    const pergunta = lerLinha(marcada ? (marcada[2] ?? '') : linha);
    if (!pergunta) continue;
    if (!marcada) comuns.push(pergunta);
    else if (marcada[1]?.toLowerCase() === faixa)
      especificas.push({ ...pergunta, sugestao_etaria: true });
  }
  if (faixa && linhas.some((linha) => linha.trim()) && !especificas.length) {
    for (const linha of perguntasPorFaixa[faixa]) {
      const pergunta = lerLinha(linha);
      if (pergunta) especificas.push({ ...pergunta, sugestao_etaria: true });
    }
  }
  return semDuplicatas([...comuns, ...especificas]);
}
