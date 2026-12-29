import { expect, it } from 'vitest';
import { salvarAnamneseSchema, secoesAnamneseSchema } from './anamnese.ts';
import { lerRoteiroAnamnese, linhaInvalidaRoteiroAnamnese } from './roteiro-anamnese.ts';

it('combina linhas antigas e orientadas sem cruzar faixas etárias', () => {
  const linhas = [
    'História :: Relato :: Detalhes',
    'Rotina e autonomia :: Onde precisa de apoio',
    'infantil | Rotina :: Atividades :: @multipla :: Brincar fora | Ler',
    'adolescente | Rotina :: Atividades :: @unica :: Esporte | Arte',
  ];
  expect(linhaInvalidaRoteiroAnamnese(linhas)).toBeUndefined();
  expect(lerRoteiroAnamnese(linhas, 'adolescente')).toMatchObject([
    { secao: 'História', campo: 'Relato :: Detalhes' },
    { pergunta: { tipo: 'multipla' } },
    { sugestao_etaria: true, pergunta: { tipo: 'unica', opcoes: ['Esporte', 'Arte'] } },
  ]);
  expect(lerRoteiroAnamnese([], 'adulto')).toEqual([]);
  expect(lerRoteiroAnamnese(linhas, 'adulto').some(({ sugestao_etaria }) => sugestao_etaria)).toBe(
    true,
  );
});

it('oferece um exemplo descritivo de humor sem acrescentar campo ao roteiro legado', () => {
  const legado = ['História e marcos :: Percurso até aqui', 'Funcionalidade :: Trabalho'];
  const [percurso, trabalho] = lerRoteiroAnamnese(legado);
  expect(percurso).toMatchObject({
    campo: 'Percurso até aqui',
    pergunta: {
      tipo: 'texto',
      exemplo: 'Depois da mudança de sala, falou menos e voltou a conversar no intervalo.',
    },
  });
  expect(trabalho).toEqual({ secao: 'Funcionalidade', campo: 'Trabalho' });
  expect(lerRoteiroAnamnese(legado)).toHaveLength(legado.length);
  const observacoes = 'Emocional e comportamental :: Observações de humor';
  expect(lerRoteiroAnamnese([observacoes])[0]?.pergunta?.tipo).toBe('texto');
  expect(
    lerRoteiroAnamnese([`${observacoes} :: @texto :: Exemplo próprio.`])[0]?.pergunta,
  ).toMatchObject({ exemplo: 'Exemplo próprio.' });
});

it.each([
  ['Rotina :: Rede :: @unica :: Avó | avo'],
  ['Rotina :: Rede :: @multipla :: Família | '],
  ['Rotina :: Rede :: @texto :: '],
  ['Rotina :: Rede :: @outra :: Exemplo'],
  [`Rotina :: Rede :: @unica :: ${'a'.repeat(81)} | Família`],
  ['Rotina :: Rede', 'adulto | Rotina :: Rede'],
])('recusa configuração inválida: %s', (...linhas) => {
  expect(linhaInvalidaRoteiroAnamnese(linhas)).toBe(linhas.length);
});

it('valida opções e estados com a definição persistida, mantendo o histórico de texto livre', () => {
  const legada = {
    campo: 'Anterior',
    estado: 'informado',
    fonte: 'Entrevista fictícia',
    data: '2026-12-27',
    valor: 'Texto histórico',
  };
  const orientada = {
    ...legada,
    campo: 'Atual',
    valor: 'Ler',
    pergunta: { versao: 1, tipo: 'unica', opcoes: ['Ler', 'Desenhar'] },
    escolhas: [0],
  };
  const secoes = [{ id: 'Rotina', camposEsperados: [], respostas: [legada, orientada] }];
  expect(secoesAnamneseSchema.parse(secoes)).toEqual(secoes);
  for (const resposta of [
    { ...orientada, escolhas: [1] },
    { ...orientada, escolhas: [0, 1] },
    { ...orientada, escolhas: [2] },
    { ...orientada, estado: 'pendente' },
    { ...orientada, escolhas: [0, 0], pergunta: { ...orientada.pergunta, tipo: 'multipla' } },
    { ...legada, valor: 'x'.repeat(2_001), pergunta: { versao: 1, tipo: 'texto', exemplo: 'x' } },
  ]) {
    expect(
      salvarAnamneseSchema.safeParse({
        versao_esperada: 1,
        secoes: [{ ...secoes[0], respostas: [resposta] }],
      }).success,
    ).toBe(false);
  }
});
