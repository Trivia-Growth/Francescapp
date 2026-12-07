// @vitest-environment jsdom
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { EstadoTour } from '../packages/contracts/src/tour.js';
import { criarControleTour, type ServicoTour } from './tour-montagem.js';
import { pedirReaberturaDoTour } from './tour-estado.js';
import { tours } from './tour-passos.js';

beforeEach(() => {
  Object.defineProperties(HTMLElement.prototype, {
    checkVisibility: {
      configurable: true,
      value(this: HTMLElement) {
        return this.isConnected && !this.closest('[hidden]');
      },
    },
    scrollIntoView: { configurable: true, value: vi.fn() },
  });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  document.documentElement.removeAttribute('data-transicao');
  vi.unstubAllGlobals();
  localStorage.clear();
  cleanup();
  document.body.replaceChildren();
});

function montar(lido: EstadoTour | Error) {
  const alvos = document.body.appendChild(document.createElement('section'));
  alvos.innerHTML = `
    <section aria-labelledby="central-atencao"><h2 id="central-atencao"></h2></section>
    <section aria-labelledby="central-operacao"><h2 id="central-operacao"></h2></section>
    <div class="portal-familia-acolhimento"></div>
    <a id="nav-carteira" href="#carteira">Pessoas</a>
    <a id="nav-regras" href="#regras">Ajuda</a>
    <a id="nav-documentos" hidden href="#docs">Documentos</a>
  `;
  const destino = document.body.appendChild(document.createElement('div'));
  const marcar = vi.fn(async (acao: 'concluir' | 'pular') => ({
    ativo: true,
    tour: 'familia' as const,
    estado: acao === 'concluir' ? ('concluido' as const) : ('pulado' as const),
  }));
  const consultar = vi.fn(async () => {
    if (lido instanceof Error) throw lido;
    return lido;
  });
  const servico: ServicoTour = { consultar, marcar };
  const irPara = vi.fn();
  const controle = criarControleTour(destino);
  const iniciar = (chave = 'a|1') =>
    controle.iniciar(chave, { servico, irPara, usuario: chave.split('|')[0] ?? 'a' });
  return { controle, iniciar, consultar, marcar, irPara };
}

const base = { tour: 'familia' as const };
const titulo = tours.familia.titulo;

it('abre só quando o interruptor está ligado e a pessoa ainda não marcou', async () => {
  const desligado = montar({ ...base, ativo: false, estado: null });
  desligado.iniciar();
  await waitFor(() => expect(desligado.consultar).toHaveBeenCalled());
  expect(screen.queryByRole('dialog')).toBeNull();
  desligado.controle.encerrar();

  const ja = montar({ ...base, ativo: true, estado: 'concluido' });
  ja.iniciar();
  await waitFor(() => expect(ja.consultar).toHaveBeenCalled());
  expect(screen.queryByRole('dialog')).toBeNull();
  ja.controle.encerrar();

  const novo = montar({ ...base, ativo: true, estado: null });
  novo.iniciar();
  expect(await screen.findByRole('dialog', { name: titulo })).toBeTruthy();
  novo.controle.encerrar();
});

it('falha na consulta deixa a tela como está', async () => {
  const falho = montar(new Error('rede'));
  falho.iniciar();
  await waitFor(() => expect(falho.consultar).toHaveBeenCalled());
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('pular grava uma vez; mesma sessão não consulta de novo; Rever não grava', async () => {
  const usuario = userEvent.setup();
  const t = montar({ ...base, ativo: true, estado: null });
  t.iniciar();
  await usuario.click(await screen.findByRole('button', { name: 'Pular o tour' }));
  await waitFor(() => expect(t.marcar).toHaveBeenCalledWith('pular', expect.anything()));
  expect(screen.queryByRole('dialog')).toBeNull();
  t.iniciar();
  expect(t.consultar).toHaveBeenCalledTimes(1);

  pedirReaberturaDoTour();
  await usuario.click(await screen.findByRole('button', { name: 'Fechar' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(t.marcar).toHaveBeenCalledTimes(1);
  t.controle.encerrar();
});

it('concluir navega à primeira ação do perfil e grava concluir', async () => {
  const usuario = userEvent.setup();
  const t = montar({ tour: 'administrador', ativo: true, estado: null });
  t.iniciar();
  await screen.findByRole('dialog');
  for (let i = 1; i < 4; i++) await usuario.click(screen.getByRole('button', { name: 'Próximo' }));
  await usuario.click(
    screen.getByRole('button', { name: tours.administrador.primeiraAcao.rotulo }),
  );
  expect(t.irPara).toHaveBeenCalledWith('#home');
  await waitFor(() => expect(t.marcar).toHaveBeenCalledWith('concluir', expect.anything()));
  t.controle.encerrar();
});

it('trocar de sessão fecha o tour da pessoa anterior', async () => {
  const t = montar({ ...base, ativo: true, estado: null });
  t.iniciar('a|1');
  await screen.findByRole('dialog');
  t.controle.encerrar();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('aguarda o fechamento do modal e a transição da tela; pula um destino oculto', async () => {
  const outro = document.body.appendChild(document.createElement('div'));
  outro.setAttribute('role', 'dialog');
  const t = montar({ ...base, ativo: true, estado: null });
  t.iniciar();
  await waitFor(() => expect(t.consultar).toHaveBeenCalled());
  expect(screen.queryByRole('dialog', { name: titulo })).toBeNull();
  document.documentElement.setAttribute('data-transicao', '');
  outro.remove();
  await waitFor(() => expect(screen.queryByRole('dialog', { name: titulo })).toBeNull());
  document.documentElement.removeAttribute('data-transicao');
  expect(await screen.findByText('Passo 1 de 2')).toBeTruthy();
  t.controle.encerrar();
});

it('avança quando o alvo em destaque desaparece', async () => {
  const t = montar({ ...base, ativo: true, estado: null });
  t.iniciar();
  expect(await screen.findByText('Passo 1 de 2')).toBeTruthy();
  document.getElementById('nav-carteira')?.remove();
  expect(await screen.findByText('Passo 1 de 1')).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Como funciona' })).toBeTruthy();
  expect(t.marcar).not.toHaveBeenCalled();
  t.controle.encerrar();
});

it('retoma por conta e perfil depois de recarregar', async () => {
  const usuario = userEvent.setup();
  const t = montar({ ...base, ativo: true, estado: null });
  t.iniciar();
  await usuario.click(await screen.findByRole('button', { name: 'Próximo' }));
  expect(screen.getByText('Passo 2 de 2')).toBeTruthy();
  t.controle.encerrar();
  t.iniciar('b|2');
  expect(await screen.findByText('Passo 1 de 2')).toBeTruthy();
  t.controle.encerrar();
  t.iniciar('a|3');
  expect(await screen.findByText('Passo 2 de 2')).toBeTruthy();
  t.controle.encerrar();
});
