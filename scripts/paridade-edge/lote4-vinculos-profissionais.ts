import { id, pacienteDaExecucao } from './lote4-comum.ts';
import { type Lote, sessao } from './tipos.ts';

/** Lote 4 — `vinculos-profissionais` (leitura administrativa, sem comando). */

const paciente = (await pacienteDaExecucao()) ?? id(99);
const ler = (n: number, sufixo = '') => ({
  caminho: `/api/pacientes/${paciente}/vinculos-profissionais${sufixo}`,
  pessoa: n,
  cabecalhos: { 'x-sessao': sessao(n) },
});

export const lote: Lote = {
  funcao: 'vinculos-profissionais',
  modulo: 'netlify/functions/vinculos-profissionais.ts',
  casos: {
    desligada: [{ nome: 'consulta desligada', ...ler(1), esperado: 503 }],
    vigente: [
      { nome: 'administrador lê', ...ler(1), esperado: 200 },
      { nome: 'profissional não lê', ...ler(2), esperado: 401 },
      { nome: 'sessão encerrada', ...ler(4), esperado: 401 },
      { nome: 'sem x-sessao', caminho: ler(1).caminho, pessoa: 1, esperado: 401 },
      { nome: 'cursor malformado', ...ler(1, '?cursor=x'), esperado: 422 },
      { nome: 'parâmetro estranho', ...ler(1, '?y=1'), esperado: 422 },
      {
        nome: 'paciente malformado',
        caminho: '/api/pacientes/nao-e-uuid/vinculos-profissionais',
        pessoa: 1,
        cabecalhos: { 'x-sessao': sessao(1) },
        esperado: 422,
      },
      {
        nome: 'método não previsto',
        ...ler(1),
        metodo: 'POST',
        esperado: 422,
      },
    ],
  },
};
