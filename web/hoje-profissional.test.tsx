// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type { ItemAgendaOperacao } from '../packages/contracts/src/agenda-operacao.js';
import { FalhaApi } from './api.js';
import { Confirmacoes } from './confirmacao.js';
import { TelaHoje } from './hoje-profissional-vinculo.js';

vi.mock('./servico-diario-http.js', () => ({
  consultarDisponibilidadeDiario: async () => ({
    disponivel: true,
    modelos: [],
    areas: ['Psicologia'],
  }),
  criarServicoDiarioHttp: vi.fn(),
}));
vi.mock('./servico-transcricao-http.js', () => ({
  consultarDisponibilidadeTranscricao: async () => false,
}));

afterEach(cleanup);

const ana = { id: '11111111-1111-4111-8111-111111111111', nome: 'Ana Fictícia' };
const bruno = { id: '22222222-2222-4222-8222-222222222222', nome: 'Bruno Fictício' };
const turno: ItemAgendaOperacao = {
  id: '33333333-3333-4333-8333-333333333333',
  paciente_id: ana.id,
  paciente_nome: ana.nome,
  profissional_id: '44444444-4444-4444-8444-444444444444',
  profissional_nome: null,
  inicio: new Date().toISOString(),
  fim: null,
  observado_em: null,
  tipo: 'aberto',
};

function montar(
  pessoas: { id: string; nome: string }[],
  lerCasoDoTurno: (
    id: string,
    sinal: AbortSignal,
  ) => Promise<(typeof ana & { nome_preferencia: string | null }) | undefined> = async () =>
    undefined,
) {
  const listarCasos = vi.fn(async () => ({
    itens: pessoas.map((pessoa) => ({ ...pessoa, nome_preferencia: null })),
    proximo_cursor: 'segunda-pagina',
  }));
  const aoAbrir = vi.fn(async () => {});
  const lerAgenda = vi.fn(async () => [turno]);
  const aoRegistrar = vi.fn();
  const acessoPerdido = vi.fn();
  render(
    <>
      <Confirmacoes />
      <TelaHoje
        usuarioId={turno.profissional_id}
        lerAgenda={lerAgenda}
        identidadeAtual={() => null}
        listarCasos={listarCasos}
        lerCasoDoTurno={lerCasoDoTurno}
        acessoPerdido={acessoPerdido}
        aoAbrir={aoAbrir}
        aoRegistrar={aoRegistrar}
      />
    </>,
  );
  return { listarCasos, aoAbrir, aoRegistrar, acessoPerdido, lerAgenda };
}

it('abre o Registro rápido para a pessoa da primeira página e mantém o ingresso geral vazio', async () => {
  const usuario = userEvent.setup();
  const { aoRegistrar } = montar([ana, bruno]);
  const contextual = await screen.findByRole('button', { name: 'Registrar neste turno' });
  expect(screen.getByRole('button', { name: 'Retomar turno' })).toBeDefined();
  contextual.focus();
  await usuario.keyboard('{Enter}');
  const dialogo = within(await screen.findByRole('dialog', { name: 'Registro rápido' }));
  const pessoa = await dialogo.findByRole('combobox', { name: 'Pessoa acompanhada' });
  expect(pessoa.textContent).toContain(ana.nome);
  expect(dialogo.getByRole('combobox', { name: 'Área' }).textContent).toContain('Selecione a área');
  const familia = dialogo.getByRole('checkbox', { name: /Compartilhar este registro/ });
  expect(familia).toHaveProperty('checked', false);
  await usuario.click(familia);
  await usuario.click(pessoa);
  await usuario.click(dialogo.getByRole('option', { name: bruno.nome }));
  expect(familia).toHaveProperty('checked', false);
  await usuario.keyboard('{Escape}');
  await vi.waitFor(() => expect(document.activeElement).toBe(contextual));
  await usuario.click(screen.getByRole('button', { name: 'Registrar atendimento' }));
  const geral = within(await screen.findByRole('dialog'));
  expect(
    (await geral.findByRole('combobox', { name: 'Pessoa acompanhada' })).textContent,
  ).toContain('Selecione uma pessoa');
  expect(aoRegistrar).not.toHaveBeenCalled();
});

it('usa o contexto do turno no editor aberto sem reler a carteira e protege o rascunho', async () => {
  const usuario = userEvent.setup();
  const { listarCasos } = montar([ana, bruno]);
  const atalhoDoCartao = await screen.findByRole('button', { name: 'Registrar neste turno' });
  const geral = screen.getByRole('button', { name: 'Registrar atendimento' });
  await usuario.click(geral);
  const dialogo = within(await screen.findByRole('dialog', { name: 'Registro rápido' }));
  const pessoa = dialogo.getByRole('combobox', { name: 'Pessoa acompanhada' });
  fireEvent.click(atalhoDoCartao);
  await vi.waitFor(() => expect(pessoa.textContent).toContain(ana.nome));
  await vi.waitFor(() => expect(document.activeElement).toBe(pessoa));
  expect(listarCasos).toHaveBeenCalledTimes(1);

  const texto = dialogo.getByRole('textbox', { name: 'Atividade realizada' });
  await usuario.type(texto, 'Rascunho do turno');
  await usuario.click(dialogo.getByRole('button', { name: 'Registrar neste turno' }));
  expect(texto).toHaveProperty('value', 'Rascunho do turno');
  expect(document.activeElement).toBe(texto);
  await usuario.clear(texto);

  await usuario.click(pessoa);
  await usuario.click(dialogo.getByRole('option', { name: bruno.nome }));
  await usuario.type(dialogo.getByRole('textbox', { name: 'Atividade realizada' }), 'Rascunho');
  await usuario.click(dialogo.getByRole('button', { name: 'Registrar neste turno' }));
  const confirmar = () =>
    screen.findByRole('dialog', { name: 'Descartar rascunho e trocar de pessoa?' });
  await usuario.click(
    within(await confirmar()).getByRole('button', { name: 'Continuar editando' }),
  );
  expect(texto).toHaveProperty('value', 'Rascunho');
  expect(pessoa.textContent).toContain(bruno.nome);

  await usuario.click(dialogo.getByRole('button', { name: 'Registrar neste turno' }));
  await usuario.click(
    within(await confirmar()).getByRole('button', { name: 'Descartar e trocar' }),
  );
  await vi.waitFor(() => expect(pessoa.textContent).toContain(ana.nome));
  expect(texto).toHaveProperty('value', '');
  expect(listarCasos).toHaveBeenCalledTimes(1);
});

it('deixa a escolha manual quando o turno não consta na página autorizada', async () => {
  const { listarCasos, aoAbrir } = montar([bruno]);
  fireEvent.click(await screen.findByRole('button', { name: 'Retomar turno' }));
  expect(aoAbrir).toHaveBeenCalledWith({ ...ana, nome_preferencia: null }, 'meu-turno', false);
  // Remonta o Hoje como acontece ao voltar da ficha do turno.
  cleanup();
  const retorno = montar([bruno]);
  fireEvent.click(await screen.findByRole('button', { name: 'Registrar neste turno' }));
  const dialogo = within(await screen.findByRole('dialog'));
  const pessoa = dialogo.getByRole('combobox', { name: 'Pessoa acompanhada' });
  await vi.waitFor(() => expect(pessoa.textContent).toContain('Selecione uma pessoa'));
  expect(
    await dialogo.findByText(/Não foi possível confirmar o acesso à pessoa do turno/),
  ).toBeDefined();
  fireEvent.click(pessoa);
  await dialogo.findByRole('option', { name: bruno.nome });
  expect(dialogo.queryByRole('option', { name: ana.nome })).toBeNull();
  expect(retorno.listarCasos).toHaveBeenCalledExactlyOnceWith(undefined, expect.any(AbortSignal));
  expect(listarCasos).not.toHaveBeenCalled();
});

it('abre diretamente o encerramento do turno em andamento', async () => {
  const { aoAbrir } = montar([ana]);
  fireEvent.click(await screen.findByRole('button', { name: 'Encerrar turno', exact: true }));
  expect(aoAbrir).toHaveBeenCalledWith(
    { ...ana, nome_preferencia: null },
    { turnoParaEncerrar: turno.id },
    false,
  );
});

it('seleciona o caso pelo ID autorizado fora da primeira página e preserva as outras opções', async () => {
  const usuario = userEvent.setup();
  const lerCaso = vi.fn(async () => ({ ...ana, nome: 'Nome confirmado', nome_preferencia: null }));
  const { listarCasos, aoAbrir } = montar([bruno], lerCaso);
  await usuario.click(await screen.findByRole('button', { name: 'Registrar neste turno' }));
  const dialogo = within(await screen.findByRole('dialog'));
  const pessoa = dialogo.getByRole('combobox', { name: 'Pessoa acompanhada' });
  await vi.waitFor(() => expect(pessoa.textContent).toContain('Nome confirmado'));
  expect(lerCaso).toHaveBeenCalledExactlyOnceWith(ana.id, expect.any(AbortSignal));
  expect(listarCasos).toHaveBeenCalledTimes(1);
  await usuario.click(pessoa);
  await usuario.click(dialogo.getByRole('option', { name: bruno.nome }));
  await usuario.click(dialogo.getByRole('button', { name: 'Registrar neste turno' }));
  await vi.waitFor(() => expect(pessoa.textContent).toContain('Nome confirmado'));
  await usuario.click(dialogo.getByRole('button', { name: 'Abrir formulário completo' }));
  expect(aoAbrir).toHaveBeenCalledWith(
    { ...ana, nome: 'Nome confirmado', nome_preferencia: null },
    'registrar-evolucao',
  );
  expect(lerCaso).toHaveBeenCalledTimes(1);
});

it('não usa o nome da agenda nem o de outro caso quando a resposta não corresponde ao turno', async () => {
  montar([], async () => ({ ...bruno, nome_preferencia: null }));
  fireEvent.click(await screen.findByRole('button', { name: 'Registrar neste turno' }));
  const dialogo = within(await screen.findByRole('dialog'));
  await dialogo.findByText(/Não foi possível confirmar o acesso/);
  expect(dialogo.queryByText(ana.nome)).toBeNull();
  expect(dialogo.queryByText(bruno.nome)).toBeNull();
  expect(dialogo.getByRole('button', { name: 'Abrir formulário completo' })).toHaveProperty(
    'disabled',
    true,
  );
});

it('cancela a consulta do turno ao sair do Hoje', async () => {
  const lerCaso = vi.fn((_id: string, _sinal: AbortSignal) => new Promise<undefined>(() => {}));
  montar([bruno], lerCaso);
  fireEvent.click(await screen.findByRole('button', { name: 'Registrar neste turno' }));
  await vi.waitFor(() => expect(lerCaso).toHaveBeenCalledTimes(1));
  const sinal = lerCaso.mock.calls[0]?.[1];
  expect(sinal?.aborted).toBe(false);
  cleanup();
  expect(sinal?.aborted).toBe(true);
});

it('trata a sessão expirada sem preencher a seleção com o nome da agenda', async () => {
  const erro = new FalhaApi('nao_autenticado', 401);
  const { acessoPerdido } = montar([bruno], async () => {
    throw erro;
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Registrar neste turno' }));
  const dialogo = within(await screen.findByRole('dialog'));
  await vi.waitFor(() => expect(acessoPerdido).toHaveBeenCalledExactlyOnceWith(erro));
  expect(dialogo.queryByText(ana.nome)).toBeNull();
});

it('distingue a falha de leitura de um vínculo recusado e permite tentar novamente', async () => {
  const usuario = userEvent.setup();
  const lerCaso = vi
    .fn(async () => ({ ...ana, nome_preferencia: null }))
    .mockRejectedValueOnce(new FalhaApi('servico_indisponivel', 503));
  const { acessoPerdido } = montar([bruno], lerCaso);
  await usuario.click(await screen.findByRole('button', { name: 'Registrar neste turno' }));
  const dialogo = within(await screen.findByRole('dialog'));
  await vi.waitFor(() => expect(lerCaso).toHaveBeenCalledTimes(1));
  expect(dialogo.queryByText(ana.nome)).toBeNull();
  expect(acessoPerdido).not.toHaveBeenCalled();
  await usuario.click(dialogo.getByRole('button', { name: 'Registrar neste turno' }));
  await vi.waitFor(() =>
    expect(dialogo.getByRole('combobox', { name: 'Pessoa acompanhada' }).textContent).toContain(
      ana.nome,
    ),
  );
  expect(lerCaso).toHaveBeenCalledTimes(2);
});

it('revalida a agenda após a recusa do caso e mantém a seleção manual sem o nome recusado', async () => {
  const { acessoPerdido, lerAgenda } = montar([bruno], async () => {
    throw new FalhaApi('sem_permissao', 403);
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Registrar neste turno' }));
  const dialogo = within(await screen.findByRole('dialog'));
  await vi.waitFor(() =>
    expect(dialogo.getByRole('combobox', { name: 'Pessoa acompanhada' })).toHaveProperty(
      'disabled',
      false,
    ),
  );
  expect(acessoPerdido).not.toHaveBeenCalled();
  expect(lerAgenda).toHaveBeenCalledTimes(2);
  expect(dialogo.queryByText(ana.nome)).toBeNull();
  expect(dialogo.getByRole('button', { name: 'Abrir formulário completo' })).toHaveProperty(
    'disabled',
    true,
  );
});
