// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type {
  AlterarCadastroFamilia,
  CadastroFamilia,
  HistoricoCadastroFamilia,
} from '../packages/contracts/src/cadastro-familia.js';
import { FalhaApi } from './api.js';
import { EdicaoNomePreferencia, PainelAlteracoesFamilia } from './cadastro-familia.js';

const caso = '30000000-0000-4000-8000-000000000001';
const alteracao = '30000000-0000-4000-8000-000000000002';
const estado = (versao: number, nome: string | null): CadastroFamilia => ({
  paciente_id: caso,
  versao,
  nome_preferencia: nome,
  ultima_alteracao: null,
});

afterEach(cleanup);

it('passa por escrever, conferir e salvar, e repete o mesmo comando depois de uma falha', async () => {
  const pedidos: AlterarCadastroFamilia[] = [];
  const servico = {
    consultarCadastroFamilia: vi.fn(async () => estado(2, '[TESTE] Antigo')),
    alterarCadastroFamilia: vi.fn(async (_caso: string, pedido: AlterarCadastroFamilia) => {
      pedidos.push(pedido);
      if (pedidos.length === 1) throw new FalhaApi('servico_indisponivel', 503);
      return {
        ...estado(3, pedido.valor),
        ultima_alteracao: { tipo: 'familia', em: '2026-12-14T15:00:00Z', por_voce: true },
      } as const;
    }),
  };
  render(<EdicaoNomePreferencia pacienteId={caso} servico={servico} aoPerderAcesso={vi.fn()} />);

  fireEvent.click(await screen.findByRole('button', { name: 'Corrigir' }));
  const campo = screen.getByRole('textbox', {
    name: 'Como a pessoa acompanhada gosta de ser chamada',
  });
  expect(campo.getAttribute('placeholder')).toBe('Ex.: Juca');
  expect(screen.getByText(/será avisada da mudança/)).toBeTruthy();
  fireEvent.change(campo, { target: { value: '  [TESTE] Juca  ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));

  expect(await screen.findByRole('heading', { name: 'Confira antes de salvar' })).toBeTruthy();
  expect(screen.getByText('[TESTE] Antigo')).toBeTruthy();
  expect(screen.getByText('[TESTE] Juca')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar alteração' }));
  expect(await screen.findByText(/Não foi possível salvar agora/)).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Confirmar alteração' }));
  expect(await screen.findByText(/a equipe foi avisada/)).toBeTruthy();
  expect(screen.getByText('Atualizado por você em 14/12/2026.')).toBeTruthy();
  expect(pedidos).toHaveLength(2);
  expect(pedidos[0]).toEqual({
    campo: 'nome_preferencia',
    valor: '[TESTE] Juca',
    versao_esperada: 2,
    comando_id: expect.any(String),
  });
  expect(pedidos[1]?.comando_id).toBe(pedidos[0]?.comando_id);
});

it('em conflito mostra o valor atual e devolve o texto digitado ao campo', async () => {
  const servico = {
    consultarCadastroFamilia: vi
      .fn()
      .mockResolvedValueOnce(estado(2, null))
      .mockResolvedValueOnce(estado(3, '[TESTE] De outra pessoa')),
    alterarCadastroFamilia: vi.fn(async () => {
      throw new FalhaApi('conflito_versao', 409);
    }),
  };
  render(<EdicaoNomePreferencia pacienteId={caso} servico={servico} aoPerderAcesso={vi.fn()} />);
  expect(await screen.findByText('Ainda não informado')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Corrigir' }));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '[TESTE] Meu' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Confirmar alteração' }));

  expect(await screen.findByText(/Outra pessoa da família atualizou este dado agora/)).toBeTruthy();
  expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('[TESTE] Meu');
  fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
  expect(await screen.findByText('[TESTE] De outra pessoa')).toBeTruthy();
});

it('com a edição desligada não mostra nada; sem acesso, avisa a casca', async () => {
  const { container } = render(
    <EdicaoNomePreferencia
      pacienteId={caso}
      servico={{
        consultarCadastroFamilia: vi.fn(async () => {
          throw new FalhaApi('nao_encontrado', 404);
        }),
        alterarCadastroFamilia: vi.fn(),
      }}
      aoPerderAcesso={vi.fn()}
    />,
  );
  await waitFor(() => expect(container.textContent).toBe(''));
  cleanup();

  const aoPerderAcesso = vi.fn();
  render(
    <EdicaoNomePreferencia
      pacienteId={caso}
      servico={{
        consultarCadastroFamilia: vi.fn(async () => {
          throw new FalhaApi('sem_permissao', 403);
        }),
        alterarCadastroFamilia: vi.fn(),
      }}
      aoPerderAcesso={aoPerderAcesso}
    />,
  );
  await waitFor(() => expect(aoPerderAcesso).toHaveBeenCalledTimes(1));
});

it('a equipe desfaz com confirmação e quem não gere o caso não vê o painel', async () => {
  const familia: HistoricoCadastroFamilia['itens'][number] = {
    id: alteracao,
    campo: 'nome_preferencia',
    tipo: 'familia',
    criado_em: '2026-12-14T15:00:00Z',
    valor_anterior: null,
    valor_novo: '[TESTE] Juca',
    desfeita: false,
    pode_desfazer: true,
  };
  const desfazer = vi.fn(async () => ({
    itens: [{ ...familia, desfeita: true, pode_desfazer: false }],
  }));
  render(
    <PainelAlteracoesFamilia
      pacienteId={caso}
      servico={{
        consultarAlteracoesFamilia: vi.fn(async () => ({ itens: [familia] })),
        desfazerAlteracaoFamilia: desfazer,
      }}
      acessoPerdido={() => false}
    />,
  );
  expect(await screen.findByText('Antes: vazio · Depois: [TESTE] Juca')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }));
  expect(screen.getByText(/A família verá que a equipe restaurou/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Desfazer alteração' }));
  expect(await screen.findByText(/Alteração desfeita/)).toBeTruthy();
  expect(desfazer).toHaveBeenCalledWith(caso, {
    alteracao_id: alteracao,
    comando_id: expect.any(String),
  });
  expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull();
  cleanup();

  const acessoPerdido = vi.fn(() => true);
  const { container } = render(
    <PainelAlteracoesFamilia
      pacienteId={caso}
      servico={{
        consultarAlteracoesFamilia: vi.fn(async () => {
          throw new FalhaApi('sem_permissao', 403);
        }),
        desfazerAlteracaoFamilia: vi.fn(),
      }}
      acessoPerdido={acessoPerdido}
    />,
  );
  await waitFor(() => expect(container.textContent).toBe(''));
  // 403 aqui só quer dizer "não gere este caso": a sessão não é derrubada.
  expect(acessoPerdido).not.toHaveBeenCalled();
});
