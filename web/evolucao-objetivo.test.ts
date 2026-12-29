import { expect, it } from 'vitest';
import { registroDiarioSchema } from '../packages/contracts/src/diario.js';
import {
  montarEvolucaoObjetivo,
  tituloObjetivoDiario,
  ultimasEvolucoes,
} from './evolucao-objetivo.js';

const id = '10000000-0000-4000-8000-000000000001';
const outro = '10000000-0000-4000-8000-000000000002';
const dados = {
  data: '2026-12-12',
  area: 'Fisioterapia',
  valor: '10',
  medida: 'minutos',
  detalhes: 'Caminhou com apoio.',
};
function registro(objetivo: string, data: string, valor: string) {
  const {
    conteudo,
    versao_esperada: _versao,
    ...entrada
  } = montarEvolucaoObjetivo(objetivo, 'Caminhar', { ...dados, data, valor });
  return registroDiarioSchema.parse({
    ...entrada,
    diario_registro_id: crypto.randomUUID(),
    registro_id: crypto.randomUUID(),
    autor_usuario_id: outro,
    versao: 1,
    criado_em: '2026-12-20T12:00:00Z',
    responde_registro_id: null,
    tarefa_id: null,
    consultas: 0,
    conteudo,
  });
}

it('publica na equipe, conserva o vínculo dentro de 200 caracteres e omite a referência na leitura', () => {
  const entrada = montarEvolucaoObjetivo(id, 'Caminhar '.repeat(60), dados);
  expect(entrada).toMatchObject({
    audiencia: 'equipe',
    estado: 'publicado',
    tipo: 'evolucao_profissional',
    versao_esperada: 0,
    conteudo: { atividade: dados.detalhes, progresso: 'Valor observado: 10\nMedida: minutos' },
  });
  if (!('area' in entrada.conteudo)) throw new Error('Evolução esperada');
  const texto = entrada.conteudo.objetivoRelacionado;
  expect(texto).toHaveLength(200);
  expect(tituloObjetivoDiario(texto)).not.toContain(id);
  expect(tituloObjetivoDiario('Caminhar')).toBe('Caminhar');
});
it('prioriza data observada e separa objetivos homônimos, rascunhos, relatos compartilhados e texto livre', () => {
  const a = registro(id, '2026-12-10', '6');
  const b = registro(outro, '2026-12-12', '9');
  const recente = registro(id, '2026-12-11', '8');
  const mapa = ultimasEvolucoes([
    recente,
    b,
    a,
    { ...b, estado: 'rascunho' },
    { ...b, audiencia: 'equipe_e_familia' },
    {
      ...b,
      conteudo: {
        data: dados.data,
        area: dados.area,
        atividade: 'Outro',
        objetivoRelacionado: 'Caminhar',
        progresso: 'Valor observado: 99\nMedida: minutos',
      },
    },
  ]);
  expect(mapa.get(id)).toMatchObject({
    valor: '8',
    data: '2026-12-11',
    medida: 'minutos',
    area: 'Fisioterapia',
    detalhes: dados.detalhes,
  });
  expect(mapa.get(outro)?.valor).toBe('9');
  expect(
    ultimasEvolucoes([
      { ...a, estado: 'rascunho' },
      { ...b, audiencia: 'equipe_e_familia' },
    ]).size,
  ).toBe(0);
});
