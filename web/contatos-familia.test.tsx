// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type {
  ComandoContatoFamilia,
  ContatosFamilia,
  HistoricoContatosFamilia,
} from '../packages/contracts/src/contato-familia.js';
import { FalhaApi } from './api.js';
import { EdicaoContatosFamilia, PainelAlteracoesContatosFamilia } from './contatos-familia.js';

const caso = '61000000-0000-4000-8000-000000000001';
const contato = '61000000-0000-4000-8000-000000000002';
const alteracao = '61000000-0000-4000-8000-000000000003';
const vazio: ContatosFamilia = { paciente_id: caso, contatos: [] };

afterEach(cleanup);

it('acrescenta um telefone um passo de cada vez e repete o mesmo comando depois de uma falha', async () => {
  const pedidos: ComandoContatoFamilia[] = [];
  const servico = {
    consultarContatosFamilia: vi.fn(async () => vazio),
    operarContatoFamilia: vi.fn(async (_caso: string, comando: ComandoContatoFamilia) => {
      pedidos.push(comando);
      if (pedidos.length === 1) throw new FalhaApi('servico_indisponivel', 503);
      return {
        paciente_id: caso,
        contatos: [
          {
            id: contato,
            tipo: 'telefone',
            valor: comando.contato.valor,
            versao: 1,
            ultima_alteracao: { tipo: 'inclusao', em: '2026-12-14T15:00:00Z' },
          },
        ],
      } as const;
    }),
  };
  render(<EdicaoContatosFamilia pacienteId={caso} servico={servico} aoPerderAcesso={vi.fn()} />);
  expect(await screen.findByText('Você ainda não deixou um contato para a equipe.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Acrescentar telefone' }));
  const campo = screen.getByRole('textbox', { name: 'Telefone' }) as HTMLInputElement;
  expect(campo.placeholder).toBe('Ex.: (11) 91234-5678');
  expect(screen.getByText(/A equipe responsável será avisada/)).toBeTruthy();
  fireEvent.change(campo, { target: { value: '(11) 91234-5678' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
  expect(await screen.findByRole('heading', { name: 'Confira antes de salvar' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
  expect(await screen.findByText(/Não foi possível salvar agora/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
  expect(await screen.findByText(/a equipe foi avisada/)).toBeTruthy();
  expect(pedidos).toHaveLength(2);
  expect(pedidos[0]).toEqual({
    acao: 'incluir',
    contato: { tipo: 'telefone', valor: '(11) 91234-5678' },
    comando_id: expect.any(String),
  });
  expect(pedidos[1]?.comando_id).toBe(pedidos[0]?.comando_id);
});

it('recusa valor fora da regra antes de enviar', async () => {
  const servico = {
    consultarContatosFamilia: vi.fn(async () => vazio),
    operarContatoFamilia: vi.fn(),
  };
  render(<EdicaoContatosFamilia pacienteId={caso} servico={servico} aoPerderAcesso={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Acrescentar e-mail' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'E-mail' }), {
    target: { value: 'não é e-mail' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
  expect(await screen.findByText(/use um e-mail válido/)).toBeTruthy();
  expect(servico.operarContatoFamilia).not.toHaveBeenCalled();
});

it('com a função desligada não mostra nada; sem acesso, avisa a casca', async () => {
  const { container } = render(
    <EdicaoContatosFamilia
      pacienteId={caso}
      servico={{
        consultarContatosFamilia: vi.fn(async () => {
          throw new FalhaApi('nao_encontrado', 404);
        }),
        operarContatoFamilia: vi.fn(),
      }}
      aoPerderAcesso={vi.fn()}
    />,
  );
  await waitFor(() => expect(container.textContent).toBe(''));
  cleanup();
  const aoPerderAcesso = vi.fn();
  render(
    <EdicaoContatosFamilia
      pacienteId={caso}
      servico={{
        consultarContatosFamilia: vi.fn(async () => {
          throw new FalhaApi('sem_permissao', 403);
        }),
        operarContatoFamilia: vi.fn(),
      }}
      aoPerderAcesso={aoPerderAcesso}
    />,
  );
  await waitFor(() => expect(aoPerderAcesso).toHaveBeenCalledTimes(1));
});

it('a equipe retira um contato acrescentado e quem não gere o caso não vê o painel', async () => {
  const item: HistoricoContatosFamilia['itens'][number] = {
    id: alteracao,
    contato_id: contato,
    contato_tipo: 'telefone',
    tipo: 'inclusao',
    criado_em: '2026-12-14T15:00:00Z',
    valor_anterior: null,
    valor_novo: '(11) 91234-5678',
    desfeita: false,
    pode_desfazer: true,
  };
  const desfazer = vi.fn(async () => ({
    itens: [{ ...item, desfeita: true, pode_desfazer: false }],
  }));
  render(
    <PainelAlteracoesContatosFamilia
      pacienteId={caso}
      servico={{
        consultarAlteracoesContatosFamilia: vi.fn(async () => ({ itens: [item] })),
        desfazerContatoFamilia: desfazer,
      }}
      acessoPerdido={() => false}
    />,
  );
  expect(await screen.findByText('Antes: sem contato · Depois: (11) 91234-5678')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }));
  expect(screen.getByText(/Retirar este contato/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Desfazer alteração' }));
  expect(await screen.findByText('Alteração desfeita.')).toBeTruthy();
  expect(desfazer).toHaveBeenCalledWith(caso, {
    alteracao_id: alteracao,
    comando_id: expect.any(String),
  });
  cleanup();
  const acessoPerdido = vi.fn(() => true);
  const { container } = render(
    <PainelAlteracoesContatosFamilia
      pacienteId={caso}
      servico={{
        consultarAlteracoesContatosFamilia: vi.fn(async () => {
          throw new FalhaApi('sem_permissao', 403);
        }),
        desfazerContatoFamilia: vi.fn(),
      }}
      acessoPerdido={acessoPerdido}
    />,
  );
  await waitFor(() => expect(container.textContent).toBe(''));
  expect(acessoPerdido).not.toHaveBeenCalled();
});
