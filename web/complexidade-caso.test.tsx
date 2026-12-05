// @vitest-environment jsdom
// A rota da complexidade ficou sem regra na Netlify (limite de regras assinadas, 05/12/2026):
// o 404 omite o painel, sem mensagem de erro; as demais falhas continuam visíveis.
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { type ClienteFFCM, FalhaApi } from './api.js';
import { PainelComplexidadeCaso } from './complexidade-caso.js';

afterEach(cleanup);

const paciente = '44000000-0000-4000-8000-000000000001';

function montar(falha: FalhaApi) {
  const consultar = vi.fn(async () => {
    throw falha;
  });
  const api = { consultarComplexidadeCaso: consultar } as unknown as ClienteFFCM;
  const resultado = render(
    <PainelComplexidadeCaso api={api} pacienteId={paciente} alteracaoPendente={() => {}} />,
  );
  return { consultar, ...resultado };
}

it('com 404, omite o painel sem mostrar erro', async () => {
  const { consultar, container } = montar(new FalhaApi('nao_encontrado', 404));
  await waitFor(() => expect(consultar).toHaveBeenCalled());
  await waitFor(() => expect(container.innerHTML).toBe(''));
  expect(screen.queryByText(/Não foi possível/)).toBeNull();
});

it('com outra falha, mantém a mensagem de erro', async () => {
  montar(new FalhaApi('erro_servidor', 500));
  expect(await screen.findByText('Não foi possível consultar a complexidade.')).toBeTruthy();
});
