import { loteClinico, paciente } from './clinico-casos.ts';

export const lote = loteClinico({
  funcao: 'pendencias',
  outroCaso: 403,
  recursos: ['pendencias'],
  extras: {
    ligada: [
      {
        nome: 'acordo: sem sessão',
        caminho: `/api/pacientes/${paciente(1)}/pendencias/acordo`,
        metodo: 'PUT',
        esperado: 401,
      },
      {
        nome: 'tratativa: sem sessão',
        caminho: `/api/pacientes/${paciente(1)}/pendencias/tratativa`,
        metodo: 'POST',
        esperado: 401,
      },
    ],
  },
  disponibilidade: '/api/pendencias/disponibilidade',
});
