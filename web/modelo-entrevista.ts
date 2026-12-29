import type { FaixaEtariaAnamnese } from '../packages/contracts/src/anamnese.js';
import {
  lerRoteiroAnamnese,
  linhaInvalidaRoteiroAnamnese,
} from '../packages/contracts/src/roteiro-anamnese.js';

import { secaoAutonomia } from './autonomia-anamnese.js';

export type PerguntaModelo = {
  secao: string;
  campo: string;
  tipo: 'texto' | 'multipla' | 'unica';
  faixa: FaixaEtariaAnamnese | '';
  exemplo: string;
  opcoes: string[];
  complemento: boolean;
  obrigatoria: boolean;
  ativa: boolean;
};

export const perguntaNova: PerguntaModelo = {
  secao: 'Rotina e autonomia',
  campo: '',
  faixa: '',
  tipo: 'texto',
  opcoes: [],
  exemplo: '',
  complemento: false,
  obrigatoria: false,
  ativa: true,
};

// Modelo para validação. Não faz parte do catálogo em uso nem grava respostas.
export const propostaEntrevista: PerguntaModelo[] = (
  [
    {
      campo: 'Onde precisa de apoio?',
      secao: 'Rotina e autonomia',
      tipo: 'multipla',
      opcoes: ['Comunicação', 'Higiene', 'Deslocamento', 'Alimentação', 'Organização da rotina'],
      complemento: true,
    },
    {
      campo: 'O que motivou a busca por acompanhamento?',
      secao: 'Identificação e contexto',
      obrigatoria: true,
    },
    {
      campo: 'Quem encaminhou?',
      secao: 'Identificação e contexto',
      tipo: 'unica',
      opcoes: ['Procura espontânea', 'Família', 'Equipe de saúde', 'Escola', 'Outro'],
      complemento: true,
    },
    {
      campo: 'O que é importante para a pessoa hoje?',
      secao: 'Identificação e contexto',
      exemplo: 'Registre as palavras da própria pessoa, quando disponíveis.',
    },
    { campo: 'O que a família espera deste acompanhamento?', secao: 'Motivo e expectativa' },
    {
      campo: 'Como prefere se comunicar?',
      secao: 'Comunicação e relações',
      tipo: 'multipla',
      opcoes: ['Fala', 'Escrita', 'Gestos', 'Comunicação alternativa', 'Outro'],
      complemento: true,
    },
    { campo: 'Como é um dia típico?', secao: 'Rotina e autonomia' },
    { campo: 'Como costuma dormir?', secao: 'Saúde e cuidados contínuos' },
    { campo: 'Como é a alimentação?', secao: 'Saúde e cuidados contínuos' },
    {
      campo: 'Quem cuida, em quais momentos e com que disponibilidade?',
      secao: 'Família e ambiente',
    },
    {
      campo: 'Há relato de sobrecarga de quem cuida?',
      secao: 'Família e ambiente',
      tipo: 'unica',
      opcoes: ['Sim', 'Não'],
      complemento: true,
    },
    { campo: 'O que ajuda em momentos de dificuldade?', secao: 'Emocional e comportamental' },
    {
      campo: 'O que facilita a participação nas brincadeiras e na escola?',
      secao: 'Funcionalidade',
      faixa: 'infantil',
    },
    {
      campo: 'Que decisões quer tomar com mais autonomia?',
      secao: 'Funcionalidade',
      faixa: 'adolescente',
    },
    {
      campo: 'Como quer incluir sua rede nas decisões?',
      secao: 'Família e ambiente',
      faixa: 'adulto',
    },
    { campo: 'Potencialidades', secao: 'Síntese e prioridades' },
    { campo: 'Necessidades prioritárias', secao: 'Síntese e prioridades' },
    {
      campo: 'Próximos passos',
      secao: 'Síntese e prioridades',
      exemplo: 'Depois da conversa, confirme responsável e prazo em Tarefas.',
    },
  ] satisfies Partial<PerguntaModelo>[]
).map((p) => ({ ...perguntaNova, ...p }));

export function interpretarPergunta(linha: string): PerguntaModelo | undefined {
  const faixa = /^(infantil|adolescente|adulto)\s*\|/i.exec(linha.trim())?.[1]?.toLowerCase() as
    | FaixaEtariaAnamnese
    | undefined;
  if (linhaInvalidaRoteiroAnamnese([linha])) return;
  const leitura = lerRoteiroAnamnese([linha], faixa)[0];
  if (!leitura) return;
  const { secao, campo, pergunta } = leitura;
  return {
    ...perguntaNova,
    secao,
    campo,
    faixa: faixa ?? '',
    tipo: pergunta?.tipo ?? 'texto',
    opcoes: pergunta && pergunta.tipo !== 'texto' ? [...pergunta.opcoes] : [],
    exemplo: pergunta?.tipo === 'texto' ? pergunta.exemplo : '',
  };
}

export function escreverPergunta(p: PerguntaModelo): string {
  const prefixo = p.faixa ? `${p.faixa} | ` : '';
  const cabecalho = `${prefixo}${p.secao.trim()} :: ${p.campo.trim()}`;
  if (p.tipo === 'texto')
    return p.exemplo.trim() ? `${cabecalho} :: @texto :: ${p.exemplo.trim()}` : cabecalho;
  return `${cabecalho} :: @${p.tipo} :: ${p.opcoes.map((opcao) => opcao.trim()).join(' | ')}`;
}

export function validarPergunta(p: PerguntaModelo) {
  if (p.secao.trim() === secaoAutonomia)
    return 'Esta seção é reservada à matriz de autonomia. Escolha outro nome.';
  if (!p.secao.trim() || !p.campo.trim()) return 'Informe a seção e a pergunta.';
  if ([p.secao, p.campo, p.exemplo, ...p.opcoes].some((t) => /::|[|\r\n]/.test(t)))
    return 'Remova barras verticais, quebras de linha e dois-pontos duplos.';
  if (p.tipo !== 'texto' && (p.opcoes.length < 2 || p.opcoes.some((o) => !o.trim())))
    return 'Preencha pelo menos duas opções e retire as linhas vazias.';
  const linha = escreverPergunta(p);
  if (linha.length > 200)
    return 'Encurte a pergunta ou as opções. O limite conjunto é de 200 caracteres.';
  const lida = interpretarPergunta(linha);
  if (!lida) return 'Confira se as opções são diferentes e têm até 80 caracteres cada.';
  if (p.tipo !== lida.tipo || (p.tipo === 'texto' && p.exemplo.trim() !== lida.exemplo))
    return 'Este título já tem orientação padrão. Use outro título ou mantenha a orientação.';
  return '';
}
