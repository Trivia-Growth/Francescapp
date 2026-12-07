// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type { ItemAgendaOperacao } from '../packages/contracts/src/agenda-operacao.js';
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

function montar(pessoas: { id: string; nome: string }[]) {
  const listarCasos = vi.fn(async () => ({
    itens: pessoas.map((pessoa) => ({ ...pessoa, nome_preferencia: null })),
    proximo_cursor: 'segunda-pagina',
  }));
  const aoAbrir = vi.fn(async () => {});
  const aoRegistrar = vi.fn();
  render(
    <>
      <Confirmacoes />
      <TelaHoje
        usuarioId={turno.profissional_id}
        lerAgenda={async () => [turno]}
        identidadeAtual={() => null}
        listarCasos={listarCasos}
        acessoPerdido={vi.fn()}
        aoAbrir={aoAbrir}
        aoRegistrar={aoRegistrar}
      />
    </>,
  );
  return { listarCasos, aoAbrir, aoRegistrar };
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
    await dialogo.findByText(/A pessoa do turno não aparece nas opções carregadas/),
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
