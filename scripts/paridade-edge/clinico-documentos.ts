import { sessao } from './tipos.ts';
import { loteClinico, paciente } from './clinico-casos.ts';

export const lote = loteClinico({
  funcao: 'documentos',
  familia: 200,
  outroCaso: 403,
  recursos: ['documentos'],
  extras: {
    ligada: [
      {
        nome: 'arquivo: documento inexistente',
        caminho: `/api/pacientes/${paciente(1)}/documentos/70000000-0000-4000-8000-000000000001/arquivo`,
        pessoa: 2,
        cabecalhos: { 'x-sessao': sessao(2) },
        esperado: 403,
      },
      {
        nome: 'arquivo: documento malformado',
        caminho: `/api/pacientes/${paciente(1)}/documentos/nao-e-uuid/arquivo`,
        pessoa: 2,
        cabecalhos: { 'x-sessao': sessao(2) },
        esperado: 422,
      },
    ],
  },
  disponibilidade: '/api/documentos/disponibilidade',
});
