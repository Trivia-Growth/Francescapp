// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { VinculoFamilia } from '../packages/contracts/src/vinculo-familia.ts';
import { responderConfirmacoes } from './confirmacao-prova.js';
import { TelaAcessoFamilia } from './acesso-familia.tsx';
import { type ClienteFFCM, FalhaApi } from './api.ts';
import { AssistenteDarAcesso } from './dar-acesso.tsx';
import type { ServicoAcessos } from './servico-acessos-http.ts';
import type { ServicoVinculoFamilia } from './servico-vinculo-familia-http.ts';

// Orca 27: o que a tela garante além do servidor — reenvio incerto com o MESMO acesso_id (não
// duplica), recusa definitiva gera pedido novo, e perda de sessão retira a seção antes de
// avisar. Dados fictícios.
const caso = '10000000-0000-4000-8000-00000000000a';
const vinculo: VinculoFamilia = {
  acesso_id: '50000000-0000-4000-8000-000000000001',
  nome: 'Helena Fictícia',
  email: 'helena@example.test',
  concedido_em: '2026-12-05T13:00:00.000Z',
  revogada_em: null,
};

function montar(servico: Partial<ServicoVinculoFamilia>, acessoPerdido = vi.fn()) {
  const completo: ServicoVinculoFamilia = {
    listar: vi.fn(async () => []),
    vincular: vi.fn(async () => {}),
    revogar: vi.fn(async () => {}),
    ...servico,
  };
  const raiz = document.createElement('div');
  document.body.append(raiz);
  render(
    createElement(TelaAcessoFamilia, {
      pacienteId: caso,
      nomeCaso: 'Marina Fictícia',
      modo: 'case_manager',
      servico: completo,
      acessoPerdido,
    }),
    {
      container: raiz,
    },
  );
  return { raiz, servico: completo, acessoPerdido };
}

async function conceder(email: string, motivo: string) {
  fireEvent.change(screen.getByLabelText('E-mail da conta da família'), {
    target: { value: email },
  });
  fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: motivo } });
  await act(async () => {
    screen.getByRole('button', { name: 'Dar acesso ao caso' }).closest('form')?.requestSubmit();
  });
  if (motivo.trim()) {
    expect(screen.getByText('Marina Fictícia', { selector: 'dd' })).toBeTruthy();
    expect(screen.getByText(email.trim().toLowerCase(), { selector: 'dd' })).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar acesso' }));
    });
  }
}

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
});

describe('Acesso da família', () => {
  it('dá acesso pelo e-mail; reenvio incerto repete o id e recusa definitiva troca', async () => {
    const vincular = vi
      .fn<ServicoVinculoFamilia['vincular']>()
      .mockRejectedValueOnce(new FalhaApi('resultado_incerto', 503))
      .mockResolvedValueOnce()
      .mockRejectedValueOnce(new FalhaApi('nao_encontrado', 404))
      .mockResolvedValue();
    const listar = vi
      .fn<ServicoVinculoFamilia['listar']>()
      .mockResolvedValueOnce([])
      .mockResolvedValue([vinculo]);
    montar({ vincular, listar });
    await screen.findByText('Nenhuma conta da família acompanha este caso ainda.');

    await conceder(' Helena@Example.Test ', 'Filha responsável');
    await screen.findByText(/Não deu para confirmar se o acesso foi dado/);
    await conceder('helena@example.test', 'Filha responsável');
    await screen.findByText('Acesso dado. A família já vê o caso ao entrar.');
    const [primeiro, segundo] = vincular.mock.calls.map(([entrada]) => entrada);
    expect(primeiro).toEqual({
      paciente_id: caso,
      acesso_id: segundo?.acesso_id,
      email: 'helena@example.test',
      motivo: 'Filha responsável',
    });
    expect(screen.getByText('Helena Fictícia')).toBeTruthy();

    await conceder('outra@example.test', 'Neta');
    await screen.findByText(
      /Não encontramos uma conta da família ativa com este e-mail.*aceitou o convite ou confirmou o cadastro/,
    );
    await conceder('outra@example.test', 'Neta');
    await waitFor(() => expect(vincular).toHaveBeenCalledTimes(4));
    const [, , terceiro, quarto] = vincular.mock.calls.map(([entrada]) => entrada);
    expect(quarto?.acesso_id).not.toBe(terceiro?.acesso_id);
  });

  it('permite corrigir a conta antes do vínculo e mantém a criação com a administração', async () => {
    const { servico } = montar({});
    await screen.findByText('Nenhuma conta da família acompanha este caso ainda.');
    expect(screen.queryByRole('button', { name: 'Criar conta da família' })).toBeNull();
    expect(screen.getByRole('link', { name: 'rede de cuidado' }).getAttribute('href')).toBe(
      `#paciente/${caso}/rede`,
    );
    fireEvent.change(screen.getByLabelText('E-mail da conta da família'), {
      target: { value: 'familia@example.test' },
    });
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'Acompanhamento' } });
    fireEvent.click(screen.getByRole('button', { name: 'Dar acesso ao caso' }));
    expect(screen.getByRole('dialog').textContent).toContain('Marina Fictícia');
    fireEvent.click(screen.getByRole('button', { name: 'Voltar e corrigir' }));
    expect(servico.vincular).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue('familia@example.test')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Revisar acessos' }));
    expect(document.activeElement?.textContent).toContain('Quem tem acesso');
  });

  it('não envia sem e-mail ou motivo', async () => {
    const { servico } = montar({});
    await screen.findByText('Nenhuma conta da família acompanha este caso ainda.');
    await conceder('helena@example.test', '  ');
    expect(screen.getByLabelText('Motivo').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Informe por que a pessoa precisa de acesso.')).toBeTruthy();
    expect(servico.vincular).not.toHaveBeenCalled();
  });

  it('encerra com motivo; acesso encerrado não oferece novo encerramento', async () => {
    const revogar = vi.fn<ServicoVinculoFamilia['revogar']>().mockResolvedValue();
    const listar = vi
      .fn<ServicoVinculoFamilia['listar']>()
      .mockResolvedValueOnce([vinculo])
      .mockResolvedValue([{ ...vinculo, revogada_em: '2026-12-06T13:00:00.000Z' }]);
    montar({ revogar, listar });
    const abrir = await screen.findByRole('button', { name: 'Encerrar acesso de Helena Fictícia' });
    expect(screen.queryByLabelText('Motivo do encerramento')).toBeNull();
    abrir.focus();
    fireEvent.click(abrir);
    const dialogo = await screen.findByRole('dialog', {
      name: 'Encerrar o acesso de Helena Fictícia?',
    });
    fireEvent.keyDown(dialogo, { key: 'Escape' });
    expect(revogar).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(abrir));
    fireEvent.click(screen.getByRole('button', { name: 'Encerrar acesso de Helena Fictícia' }));
    const campo = screen.getByLabelText('Motivo do encerramento');
    await waitFor(() => expect(document.activeElement).toBe(campo));
    fireEvent.change(campo, { target: { value: 'Pedido da família' } });
    await act(async () => {
      screen.getByRole('button', { name: 'Encerrar acesso' }).closest('form')?.requestSubmit();
    });
    const status = await screen.findByText('Acesso encerrado. A família deixou de ver o caso.');
    expect(status.getAttribute('aria-live')).toBe('polite');
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { name: 'Acesso da família' }),
      ),
    );
    expect(revogar).toHaveBeenCalledWith({
      paciente_id: caso,
      acesso_id: vinculo.acesso_id,
      motivo: 'Pedido da família',
    });
    expect(screen.queryByRole('button', { name: /Encerrar acesso/ })).toBeNull();
    expect(screen.getByText('Acesso encerrado')).toBeTruthy();
  });

  it('sessão perdida retira a seção antes de avisar', async () => {
    const perda = new FalhaApi('nao_autenticado', 401, true);
    const acessoPerdido = vi.fn();
    const { raiz } = montar({ listar: vi.fn(async () => Promise.reject(perda)) }, acessoPerdido);
    await waitFor(() => expect(acessoPerdido).toHaveBeenCalledWith(perda));
    expect(raiz.textContent).toBe('');
  });
});

async function abrirCadastroDaFicha() {
  const listarPacientes = vi.fn();
  const api = {
    identidadeAtual: () => ({ usuario_id: 'ficticio', session_id: 'sessao-ficticia' }),
    listarPacientes,
    listarProfissionais: async () => ({ itens: [] }),
  } as unknown as NonNullable<Parameters<typeof TelaAcessoFamilia>[0]['api']>;
  const contas = {
    listar: async () => ({ itens: [] }),
    desmontar: vi.fn(),
  } as unknown as ReturnType<NonNullable<Parameters<typeof TelaAcessoFamilia>[0]['acessos']>>;
  render(
    <TelaAcessoFamilia
      pacienteId={caso}
      nomeCaso="Marina Fictícia"
      modo="administracao"
      api={api}
      acessos={() => contas}
      servico={{ listar: async () => [], vincular: vi.fn(), revogar: vi.fn() }}
      acessoPerdido={vi.fn()}
    />,
  );
  await screen.findByText('Nenhuma conta da família acompanha este caso ainda.');
  fireEvent.click(screen.getByRole('button', { name: 'Criar conta da família' }));
  const nome = await screen.findByPlaceholderText('Ex.: Ana Souza');
  return { nome, listarPacientes, contas };
}

it('abre cadastro da família na ficha sem buscar outros casos ou oferecer outros perfis', async () => {
  const { nome, listarPacientes, contas } = await abrirCadastroDaFicha();
  fireEvent.change(nome, { target: { value: 'Ana Fictícia' } });
  fireEvent.change(screen.getByPlaceholderText('Ex.: ana.souza@exemplo.com.br'), {
    target: { value: 'ana@example.test' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
  await screen.findByText(/Esta conta da família poderá acompanhar Marina Fictícia/);
  expect(screen.queryByRole('radio')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
  await screen.findByText(/Depois que a pessoa confirmar o código de entrada/);
  expect(listarPacientes).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(contas.desmontar).toHaveBeenCalledOnce();
});

it('exige senha e motivo novos ao trocar a identidade pelo botão Voltar', async () => {
  await abrirCadastroDaFicha();
  const clicar = (nome: string) => fireEvent.click(screen.getByRole('button', { name: nome }));
  const preencher = (dica: string, valor: string) =>
    fireEvent.change(screen.getByPlaceholderText(dica), { target: { value: valor } });
  preencher('Ex.: Ana Souza', 'Ana Fictícia');
  async function abrir(email: string) {
    preencher('Ex.: ana.souza@exemplo.com.br', email);
    clicar('Continuar');
    await screen.findByText(/Esta conta da família poderá acompanhar/);
    clicar('Continuar');
  }
  const senha = 'Pelo menos 12 caracteres';
  const motivo = 'Ex.: Vai atender o Gabriel nos plantões de sábado.';
  await abrir('ana@example.test');
  preencher(senha, 'teste-a-ficticio');
  clicar('Continuar');
  preencher(motivo, 'Motivo da primeira pessoa');
  clicar('Voltar');
  clicar('Voltar');
  clicar('Voltar');
  await abrir('bia@example.test');
  expect(screen.getByPlaceholderText<HTMLInputElement>(senha).value).toBe('');
  clicar('Continuar');
  expect(screen.getByText(/A senha inicial precisa de pelo menos 12/)).toBeTruthy();
  preencher(senha, 'teste-b-ficticio');
  clicar('Continuar');
  expect(screen.getByPlaceholderText<HTMLTextAreaElement>(motivo).value).toBe('');
  clicar('Continuar para confirmar');
  expect(screen.getByText(/Escreva por que esta pessoa precisa de acesso/)).toBeTruthy();
});

it('distingue vínculos sem nome ou e-mail até quando os seis últimos dígitos coincidem', async () => {
  const antiga = { ...vinculo, nome: null, email: null };
  const outra = { ...antiga, acesso_id: '50000000-0000-4000-8000-000001000001' };
  const revogar = vi.fn();
  montar({ listar: vi.fn(async () => [antiga, outra]), revogar });
  const abrir = await screen.findByRole('button', { name: 'Encerrar acesso de Vínculo …0000001' });
  expect(screen.getByRole('button', { name: 'Encerrar acesso de Vínculo …1000001' })).toBeTruthy();
  fireEvent.click(abrir);
  expect(screen.getByRole('dialog').textContent).toContain('Confirme com a administração');
  expect(revogar).not.toHaveBeenCalled();
});

it('a Administração revisa o vínculo da família convidada sem cadastrar pessoa nem senha', async () => {
  const listar = vi.fn();
  const criar = vi.fn();
  const vincular = vi.fn();
  const identidade = {
    usuario_id: '10000000-0000-4000-8000-000000000002',
    session_id: '10000000-0000-4000-8000-000000000003',
  };
  render(
    createElement(AssistenteDarAcesso, {
      modo: 'administracao',
      acessos: { listar, criar, desmontar: vi.fn() } as unknown as ServicoAcessos,
      api: {
        identidadeAtual: () => identidade,
        listarPacientes: async () => ({
          itens: [{ id: caso, nome: 'Marina Fictícia', nome_preferencia: 'Mari' }],
        }),
      } as unknown as ClienteFFCM,
      vinculoFamilia: { listar: vi.fn(), vincular, revogar: vi.fn() },
      acessoPerdido: vi.fn(),
    }),
  );
  const continuar = () => fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
  fireEvent.click(screen.getByLabelText('Vincular familiar que já usa o portal'));
  expect(screen.queryByRole('textbox', { name: /^Nome/ })).toBeNull();
  fireEvent.change(screen.getByRole('textbox', { name: /^E-mail/ }), {
    target: { value: 'Helena@example.test' },
  });
  continuar();
  expect(await screen.findByText('helena@example.test')).toBeTruthy();
  continuar();
  fireEvent.click(await screen.findByLabelText('Marina Fictícia'));
  expect(screen.queryByLabelText(/senha inicial/i)).toBeNull();
  continuar();
  expect(await screen.findByText('Família (conta que já existe)')).toBeTruthy();
  expect(listar).not.toHaveBeenCalled();
  expect(criar).not.toHaveBeenCalled();
  expect(vincular).not.toHaveBeenCalled();
  const confirmacoes = responderConfirmacoes();
  try {
    vincular.mockRejectedValueOnce(new FalhaApi('conflito', 409));
    fireEvent.change(
      screen.getByRole('textbox', { name: /Por que esta pessoa precisa de acesso/ }),
      { target: { value: 'Acompanhar o cuidado' } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Continuar para confirmar' }));
    expect(await screen.findByRole('heading', { name: 'A família já tinha acesso' })).toBeTruthy();
    expect(screen.getByText('— Já tinha acesso')).toBeTruthy();
    expect(vincular).toHaveBeenCalledTimes(1);
    expect(criar).not.toHaveBeenCalled();
  } finally {
    confirmacoes.encerrar();
  }
});

it('confere o vínculo já ativo, atualiza a lista e limpa o formulário', async () => {
  const vincular = vi.fn().mockRejectedValue(new FalhaApi('conflito', 409));
  const listar = vi.fn().mockResolvedValueOnce([]).mockResolvedValue([vinculo]);
  montar({ vincular, listar });
  await screen.findByText('Nenhuma conta da família acompanha este caso ainda.');
  await conceder('pessoa@example.test', 'Retomar acompanhamento');
  expect(await screen.findByText('Esta conta já tinha acesso ao caso.')).toBeTruthy();
  expect(screen.getByText('Helena Fictícia')).toBeTruthy();
  expect(vincular).toHaveBeenCalledTimes(1);
  expect(listar).toHaveBeenCalledTimes(2);
  expect((screen.getByLabelText('E-mail da conta da família') as HTMLInputElement).value).toBe('');
});

it('mantém a recusa de idempotência mesmo quando a lista traz o e-mail informado', async () => {
  const vincular = vi.fn().mockRejectedValue(new FalhaApi('conflito_idempotencia', 409));
  const listar = vi.fn().mockResolvedValue([vinculo]);
  montar({ vincular, listar });
  await screen.findByText('Helena Fictícia');
  await conceder('helena@example.test', 'Rever o acompanhamento');
  expect(await screen.findByText(/Não foi possível dar o acesso agora/)).toBeTruthy();
  expect(screen.queryByText(/já tinha acesso/)).toBeNull();
  expect(listar).toHaveBeenCalledTimes(1);
});
