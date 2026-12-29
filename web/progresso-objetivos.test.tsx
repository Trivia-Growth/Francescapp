// @vitest-environment jsdom
// FR-117: o nível é gravado junto da revisão (nunca solto), e a família não recebe observação.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ProgressoObjetivos } from '../packages/contracts/src/progresso-objetivos.js';
import type { RevisaoPlano } from '../packages/contracts/src/revisao-plano.js';
import type { ClienteFFCM } from './api.js';
import { ProgressoFamilia, RevisaoEProgresso } from './revisao-plano.js';

afterEach(cleanup);

const paciente = '44000000-0000-4000-8000-000000000001';
const objetivo = '60000000-0000-4000-8000-000000000001';
const revisao: RevisaoPlano = {
  intervalo_dias: 30,
  cadencia_versao: 0,
  revisao_versao: 3,
  ultima_revisao: null,
  proxima_revisao: '2026-12-01',
  estado: 'vencida',
  pode_ajustar: true,
  pode_registrar: true,
};
const progresso: ProgressoObjetivos = {
  objetivos: [
    {
      objetivo_id: objetivo,
      descricao: 'Sair de casa com autonomia',
      estado: 'em andamento',
      situacaoInicial: 'Sai de casa 0 vezes por semana',
      medida: { resultadoEsperado: '2 vezes por semana' },
      publico: true,
      niveis: [
        {
          revisao_versao: 3,
          nivel: -1,
          registrado_em: '2026-11-01T12:00:00Z',
          autor_usuario_id: '11000000-0000-4000-8000-000000000002',
          observacao: 'Observação interna da equipe',
        },
      ],
    },
  ],
};

function cliente(extra: Partial<ClienteFFCM> = {}) {
  return {
    consultarRevisaoPlano: vi.fn(async () => revisao),
    consultarProgressoObjetivos: vi.fn(async () => progresso),
    gravarRevisaoPlano: vi.fn(async () => ({ ...revisao, revisao_versao: 4 })),
    registrarProgressoObjetivos: vi.fn(async () => ({
      revisao: { ...revisao, revisao_versao: 4, estado: 'em_dia' as const },
      progresso,
    })),
    ...extra,
  } as unknown as ClienteFFCM;
}

it('com nível escolhido, registra revisão e nível numa só chamada', async () => {
  const api = cliente();
  render(<RevisaoEProgresso api={api} pacienteId={paciente} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Registrar revisão' }));
  fireEvent.click(await screen.findByRole('radio', { name: /Acima do esperado/ }));
  fireEvent.change(screen.getByLabelText('Observação (opcional)'), {
    target: { value: ' Saiu duas vezes ' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar revisão' }));
  await screen.findByText('Revisão registrada com 1 nível de alcance.');
  expect(api.registrarProgressoObjetivos).toHaveBeenCalledWith(
    paciente,
    { versao: 3, niveis: [{ objetivo_id: objetivo, nivel: 1, observacao: 'Saiu duas vezes' }] },
    expect.any(AbortSignal),
  );
  expect(api.gravarRevisaoPlano).not.toHaveBeenCalled();
});

it('sem nível, a revisão segue pela rota da J9', async () => {
  const api = cliente();
  render(<RevisaoEProgresso api={api} pacienteId={paciente} />);
  const atalho = await screen.findByRole('link', { name: 'Editar intervalo de revisão' });
  expect(atalho.getAttribute('href')).toBe(`#paciente/${paciente}/preferencias`);
  expect(screen.queryByRole('spinbutton', { name: 'Intervalo em dias' })).toBeNull();
  expect(screen.getByText('Revisão vencida')).toBeTruthy();
  fireEvent.click(await screen.findByRole('button', { name: 'Registrar revisão' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Confirmar revisão' }));
  await screen.findByText('Revisão registrada.');
  expect(api.gravarRevisaoPlano).toHaveBeenCalledOnce();
  expect(api.registrarProgressoObjetivos).not.toHaveBeenCalled();
});

it('a família lê a rota familiar e não vê observação nem autor', async () => {
  const familia = structuredClone(progresso);
  const primeiro = familia.objetivos[0];
  if (!primeiro) throw Error('Objetivo de teste ausente');
  familia.objetivos.push({
    ...primeiro,
    publico: false,
    descricao: 'Objetivo interno',
  });
  // Defesa em profundidade: mesmo que a resposta trouxesse a observação, a tela não a mostra.
  const api = cliente({ consultarProgressoObjetivos: vi.fn(async () => familia) } as never);
  render(<ProgressoFamilia api={api} pacienteId={paciente} />);
  expect(screen.getByText(/Consultando o progresso/)).toBeTruthy();
  await screen.findByText('Abaixo do esperado');
  expect(screen.queryByText('Objetivo interno')).toBeNull();
  expect(screen.getByText(/Última avaliação publicada/)).toBeTruthy();
  await waitFor(() =>
    expect(api.consultarProgressoObjetivos).toHaveBeenCalledWith(
      paciente,
      true,
      expect.any(AbortSignal),
    ),
  );
  expect(screen.queryByText('Observação interna da equipe')).toBeNull();
  expect(screen.getByText('Aonde queremos chegar')).toBeTruthy();
});

it('permite escolher o 21º objetivo e limita a confirmação a 20 avaliações', async () => {
  const item = progresso.objetivos[0];
  if (!item) throw new Error('Objetivo de teste ausente');
  const objetivos = Array.from({ length: 21 }, (_, i) => ({
    ...item,
    objetivo_id: `60000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    descricao: `Meta ${i + 1}`,
    niveis: [],
  }));
  const api = cliente({ consultarProgressoObjetivos: vi.fn(async () => ({ objetivos })) });
  const { container } = render(<RevisaoEProgresso api={api} pacienteId={paciente} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Registrar revisão' }));
  await screen.findByText('Meta 21', { selector: 'legend' });
  const opcoes = Array.from(
    container.querySelectorAll<HTMLInputElement>('fieldset.progresso-escala input[value="1"]'),
  );
  expect(opcoes).toHaveLength(21);
  for (const opcao of opcoes.slice(1)) fireEvent.click(opcao);
  expect(opcoes[0]?.closest('fieldset')?.disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar revisão' }));
  await screen.findByText('Revisão registrada com 20 níveis de alcance.');
  expect(api.registrarProgressoObjetivos).toHaveBeenCalledWith(
    paciente,
    {
      versao: 3,
      niveis: objetivos.slice(1).map((o) => ({ objetivo_id: o.objetivo_id, nivel: 1 })),
    },
    expect.any(AbortSignal),
  );
});

it('distingue falta de avaliações de um resultado abaixo do esperado', async () => {
  const api = cliente({
    consultarProgressoObjetivos: vi.fn(async () => ({
      objetivos: progresso.objetivos.map((o) => ({ ...o, niveis: [] })),
    })),
  });
  render(<RevisaoEProgresso api={api} pacienteId={paciente} />);
  await screen.findByText(
    'A equipe ainda não avaliou o progresso dos objetivos nas revisões deste plano.',
  );
  expect(screen.queryByText('Abaixo do esperado')).toBeNull();
  expect(screen.getByRole('button', { name: 'Registrar revisão' })).toBeTruthy();
});
