import type { FaixaEtariaAnamnese } from './anamnese.ts';
import {
  limiteCaracteresItemConfiguracao,
  limiteItensListaConfiguracao,
} from './configuracao-sistema.ts';

import { perguntaAnamneseSchema, type PerguntaOrientadaAnamnese } from './pergunta-anamnese.ts';

export const chaveRoteiroAnamnese = 'ffcm.anamnese.roteiro';

const exemploObservacaoDeHumor =
  '@texto :: Depois da mudança de sala, falou menos e voltou a conversar no intervalo.';

// Curadoria da lista inicial. A configuração pode definir a orientação explicitamente.
const catalogoInicial: ReadonlyMap<string, string> = new Map([
  ['História e marcos :: Percurso até aqui', exemploObservacaoDeHumor],
  ['Emocional e comportamental :: Observações de humor', exemploObservacaoDeHumor],
  [
    'Rotina e autonomia :: Como é um dia típico',
    '@texto :: Pela manhã costuma brincar. Ficou mais quieta depois de uma mudança na rotina.',
  ],
  [
    'Rotina e autonomia :: O que faz sozinho',
    '@multipla :: Se alimenta | Se veste | Cuida da própria higiene | Organiza seus pertences',
  ],
  [
    'Rotina e autonomia :: Onde precisa de apoio',
    '@multipla :: Cuidados pessoais | Lembrar etapas e horários | Comunicação | Deslocamentos',
  ],
  [
    'Saúde e cuidados contínuos :: Sono e alimentação',
    '@texto :: Costuma dormir após a leitura. Prefere alimentos servidos separadamente.',
  ],
  [
    'Comunicação e relações :: Rede de apoio',
    '@multipla :: Familiares ou cuidadores | Amigos ou vizinhos | Escola | Serviços de cuidado',
  ],
  [
    'Pontos fortes e barreiras :: O que funciona bem',
    '@texto :: Prefere começar com um exemplo e fazer pausas entre as atividades.',
  ],
  [
    'Pontos fortes e barreiras :: O que atrapalha',
    '@multipla :: Ruído ou movimento | Mudanças sem aviso | Instruções longas | Acesso a espaços',
  ],
  [
    'Funcionalidade :: Autonomia progressiva',
    '@unica :: Costuma fazer por conta própria | Ajuda em algumas etapas | Ajuda frequente | Varia conforme a atividade',
  ],
  [
    'Funcionalidade :: Autonomia esperada para a etapa',
    '@texto :: Guarda os brinquedos com lembretes e escolhe qual roupa vestir.',
  ],
]);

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

export type SugestaoAnamnese = {
  secao: string;
  campo: string;
  pergunta?: PerguntaOrientadaAnamnese;
  sugestao_etaria?: true;
};

function lerLinha(linha: string): SugestaoAnamnese | undefined {
  const corte = linha.indexOf('::');
  if (corte < 0) return undefined;
  const secao = linha.slice(0, corte).trim();
  const [texto, ...extensoes] = linha.slice(corte + 2).split(/\s+::\s+(?=@)/);
  const campo = texto?.trim();
  if (!secao || !campo || extensoes.length > 1) return undefined;
  const definicao = extensoes[0] ?? catalogoInicial.get(`${secao} :: ${campo}`);
  if (!definicao) return { secao, campo };
  const partes = /^@(texto|unica|multipla)\s*::\s*(.+)$/.exec(definicao);
  if (!partes?.[2]) return undefined;
  const [, tipo, conteudo] = partes;
  const resultado = perguntaAnamneseSchema.safeParse({
    versao: 1,
    tipo,
    ...(tipo === 'texto' ? { exemplo: conteudo } : { opcoes: conteudo.split('|') }),
  });
  return resultado.success ? { secao, campo, pergunta: resultado.data } : undefined;
}

function separarFaixa(linha: string) {
  const marcada = /^(infantil|adolescente|adulto)\s*\|\s*(.*)$/i.exec(linha.trim());
  return { faixa: marcada?.[1]?.toLowerCase(), texto: marcada?.[2] ?? linha };
}

/** Devolve a posição inválida ou duplicada, começando em 1. */
export function linhaInvalidaRoteiroAnamnese(linhas: readonly string[]): number | undefined {
  const vistas = new Map<string, Set<string | undefined>>();
  for (const [indice, linha] of linhas.entries()) {
    const { faixa, texto } = separarFaixa(linha);
    const sugestao = lerLinha(texto);
    if (
      indice >= limiteItensListaConfiguracao ||
      linha.length > limiteCaracteresItemConfiguracao ||
      /[\r\n]/.test(linha) ||
      !sugestao
    )
      return indice + 1;
    const chave = JSON.stringify([sugestao.secao, sugestao.campo]);
    const faixas = vistas.get(chave) ?? new Set();
    if (faixas.has(faixa) || faixas.has(undefined) || (!faixa && faixas.size)) return indice + 1;
    faixas.add(faixa);
    vistas.set(chave, faixas);
  }
  return undefined;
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
    const { faixa: faixaDaLinha, texto } = separarFaixa(linha);
    const pergunta = lerLinha(texto);
    if (!pergunta) continue;
    if (!faixaDaLinha) comuns.push(pergunta);
    else if (faixaDaLinha === faixa) especificas.push({ ...pergunta, sugestao_etaria: true });
  }
  if (faixa && linhas.some((linha) => linha.trim()) && !especificas.length) {
    for (const linha of perguntasPorFaixa[faixa]) {
      const pergunta = lerLinha(linha);
      if (pergunta) especificas.push({ ...pergunta, sugestao_etaria: true });
    }
  }
  return semDuplicatas([...comuns, ...especificas]);
}
