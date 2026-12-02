import { id, pacienteDaExecucao } from './lote4-comum.ts';
import { type Lote, sessao } from './tipos.ts';

/** Lote 4 — `edicao-paciente` (leitura do paciente e disponibilidade da edição). As fases
 * `antes`, `concedido` e `revogado` cercam a concessão e a revogação de `lote4-acesso-paciente`:
 * a leitura pela pessoa 2 (profissional) só existe enquanto o acesso vale, e cai na primeira
 * requisição depois da revogação, nas duas plataformas (6.3). */

const paciente = (await pacienteDaExecucao()) ?? id(99);
const ler = (n: number, alvo = paciente) => ({
  caminho: `/api/pacientes/${alvo}`,
  pessoa: n,
  cabecalhos: { 'x-sessao': sessao(n) },
});

export const lote: Lote = {
  funcao: 'edicao-paciente',
  modulo: 'netlify/functions/edicao-paciente.ts',
  casos: {
    desligada: [
      { nome: 'leitura desligada', ...ler(1), esperado: 503 },
      {
        nome: 'disponibilidade desligada',
        caminho: '/api/pacientes/edicao/disponibilidade',
        pessoa: 1,
        esperado: 200,
      },
    ],
    antes: [
      {
        nome: 'disponibilidade ligada',
        caminho: '/api/pacientes/edicao/disponibilidade',
        pessoa: 1,
        esperado: 200,
      },
      {
        nome: 'disponibilidade com consulta',
        caminho: '/api/pacientes/edicao/disponibilidade?x=1',
        pessoa: 1,
        esperado: 503,
      },
      { nome: 'administrador lê', ...ler(1), esperado: 200 },
      { nome: 'profissional sem acesso não lê', ...ler(2), esperado: 403 },
      { nome: 'paciente inexistente: mesma negativa', ...ler(2, id(98)), esperado: 403 },
      { nome: 'id malformado', ...ler(1, 'nao-e-uuid'), esperado: 422 },
      { nome: 'sem cookie', caminho: `/api/pacientes/${paciente}`, esperado: 401 },
      { nome: 'sessão encerrada', ...ler(4), esperado: 401 },
      { nome: 'sem concessão de equipe', ...ler(3), esperado: 401 },
    ],
    concedido: [
      // A leitura de edição é só de administrador: o acesso concedido não a abre.
      { nome: 'profissional com acesso continua sem edição', ...ler(9), esperado: 403 },
      { nome: 'outro paciente continua negado', ...ler(2, id(98)), esperado: 403 },
    ],
    revogado: [
      { nome: 'profissional revogado sem edição', ...ler(9), esperado: 403 },
      { nome: 'administrador segue lendo', ...ler(1), esperado: 200 },
    ],
  },
};
