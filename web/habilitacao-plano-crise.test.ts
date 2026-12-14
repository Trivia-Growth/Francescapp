// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createElement, type ComponentProps, Fragment } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TelaHabilitacaoPlanoCrise } from './habilitacao-plano-crise.js';
import { FalhaApi } from './api.ts';
import { Confirmacoes } from './confirmacao.js';
import { criarServicoHabilitacaoPlanoCriseHttp } from './servico-habilitacao-plano-crise-http.js';

function montarHabilitacaoPlanoCrise(
  raiz: HTMLElement,
  servico: ComponentProps<typeof TelaHabilitacaoPlanoCrise>['servico'],
) {
  document.body.append(raiz);
  return render(
    createElement(
      Fragment,
      null,
      createElement(TelaHabilitacaoPlanoCrise, { servico }),
      createElement(Confirmacoes),
    ),
    { container: raiz },
  ).unmount;
}

/* Primeira prova de autorização desta tela (25/11/2026, migração para React). A marca de
 * habilitação (FR-020) decide quem PODE aprovar plano de crise, e por isso ela mesma é
 * administrada só por quem tem a capacidade de administrar concessões. Marcar aqui não
 * concede acesso a caso nenhum, e o servidor reautoriza cada gravação. */

const concessaoId = 'e0000000-0000-4000-8000-000000000001';

function pessoa(sobrescrever: Partial<ReturnType<typeof base>> & { nome?: string | null } = {}) {
  return { ...base(), ...sobrescrever };
}
function base() {
  return {
    concessao_id: concessaoId,
    usuario_id: 'e0000000-0000-4000-8000-0000000000aa',
    email: 'equipe.ficticia@example.test',
    perfil: 'profissional' as 'profissional' | 'administrador' | 'financeiro',
    estado: 'vinculada' as const,
    habilitado: false,
    versao: 3,
  };
}

it('positivo: habilita quem tem acesso ativo, sob a versão lida', async () => {
  const raiz = document.createElement('div');
  const gravar = vi.fn(async () => pessoa({ habilitado: true, versao: 4 }));
  const listar = vi.fn(async () => [pessoa()]);
  const desmontar = montarHabilitacaoPlanoCrise(raiz, { listar, gravar });
  try {
    await vi.waitFor(() => expect(raiz.textContent).toContain('equipe.ficticia@example.test'));
    expect(raiz.textContent).toContain('Profissional');
    expect(raiz.textContent).toContain('Acesso ativo');
    const caixa = raiz.querySelector('input[type="checkbox"]');
    if (!(caixa instanceof HTMLInputElement)) throw new Error('Caixa ausente');
    expect(caixa.disabled).toBe(false);
    fireEvent.click(caixa);
    expect(gravar).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: 'Permitir aprovação' }));
    await vi.waitFor(() =>
      expect(gravar).toHaveBeenCalledWith(
        { concessao_id: concessaoId, habilitado: true, versao_esperada: 3 },
        expect.any(String),
      ),
    );
    await screen.findByText('Salvo');
    expect(caixa.checked).toBe(true);
    expect(listar).toHaveBeenCalledOnce();
  } finally {
    desmontar();
  }
});

it('negativo: acesso encerrado não pode ser habilitado pela tela', async () => {
  const raiz = document.createElement('div');
  const gravar = vi.fn();
  const listar = vi.fn(async () => [pessoa({ estado: 'revogada' as const })]);
  const desmontar = montarHabilitacaoPlanoCrise(raiz, { listar, gravar });
  try {
    await vi.waitFor(() => expect(raiz.textContent).toContain('Acesso encerrado'));
    const caixa = raiz.querySelector('input[type="checkbox"]');
    if (!(caixa instanceof HTMLInputElement)) throw new Error('Caixa ausente');
    expect(caixa.disabled).toBe(true);
    expect(raiz.textContent).toContain('Só quem tem acesso ativo pode ser habilitado.');
    // Esconder o controle não é autorizar: mesmo forçando o envio, nada é gravado.
    fireEvent.click(caixa);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(gravar).not.toHaveBeenCalled();
  } finally {
    desmontar();
  }
});

it('negativo: recusa do servidor não afirma sucesso e desfaz a marca na tela', async () => {
  const raiz = document.createElement('div');
  const gravar = vi.fn().mockRejectedValue(new FalhaApi('sem_permissao', 403));
  const listar = vi.fn(async () => [pessoa()]);
  const desmontar = montarHabilitacaoPlanoCrise(raiz, { listar, gravar });
  try {
    await vi.waitFor(() => expect(raiz.textContent).toContain('equipe.ficticia@example.test'));
    const caixa = raiz.querySelector('input[type="checkbox"]');
    if (!(caixa instanceof HTMLInputElement)) throw new Error('Caixa ausente');
    fireEvent.click(caixa);
    fireEvent.click(await screen.findByRole('button', { name: 'Permitir aprovação' }));
    await vi.waitFor(() =>
      expect(raiz.textContent).toContain('Sua conta não pode alterar quem aprova plano de crise.'),
    );
    expect(screen.queryByText('Salvo')).toBeNull();
    expect(caixa.checked).toBe(false);
    expect(listar).toHaveBeenCalledOnce();
  } finally {
    desmontar();
  }
});

it('conta do Financeiro na lista não derruba a tela e não é marcável (fatia 7)', async () => {
  const raiz = document.createElement('div');
  const listar = vi.fn(async () => [
    pessoa(),
    pessoa({
      concessao_id: 'e0000000-0000-4000-8000-000000000002',
      email: 'financeiro.ficticio@example.test',
      perfil: 'financeiro',
    }),
  ]);
  const desmontar = montarHabilitacaoPlanoCrise(raiz, { listar, gravar: vi.fn() });
  try {
    await vi.waitFor(() => expect(raiz.textContent).toContain('financeiro.ficticio@example.test'));
    expect(raiz.textContent).toContain('Conta do Financeiro não aprova plano de crise.');
    const caixas = [...raiz.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
    expect(caixas.map((caixa) => caixa.disabled)).toEqual([false, true]);
  } finally {
    desmontar();
  }
});

it('M1b: nome cadastrado em cima e e-mail embaixo; sem nome, só o e-mail, nunca um nome inventado', async () => {
  const raiz = document.createElement('div');
  const segunda = 'e0000000-0000-4000-8000-000000000002';
  const listar = vi.fn(async () => [
    pessoa({ nome: 'Equipe Fictícia [TESTE]' }),
    pessoa({ concessao_id: segunda, email: 'sem.nome@example.test', nome: null }),
  ]);
  const desmontar = montarHabilitacaoPlanoCrise(raiz, { listar, gravar: vi.fn() });
  try {
    await vi.waitFor(() => expect(raiz.textContent).toContain('Equipe Fictícia [TESTE]'));
    const texto = raiz.textContent ?? '';
    expect(texto.indexOf('Equipe Fictícia [TESTE]')).toBeLessThan(
      texto.indexOf('equipe.ficticia@example.test'),
    );
    expect(texto).toContain('sem.nome@example.test');
    // Do e-mail `sem.nome@…` não se deriva "Sem Nome".
    expect(texto).not.toMatch(/sem nome/i);
  } finally {
    desmontar();
  }
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

it('reenvia a mesma confirmação com a mesma chave HTTP e reserva chaves novas para outra ação e pessoa', async () => {
  const outra = pessoa({
    concessao_id: 'e0000000-0000-4000-8000-000000000002',
    email: 'segunda@example.test',
  });
  const requisicoes: { url: string; chave: string | null; corpo: object }[] = [];
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'A'.repeat(22));
  const buscar = vi.fn(async (url: string, opcoes: RequestInit) => {
    const resposta = (dados: unknown) => Response.json({ dados, request_id: concessaoId });
    if (opcoes.method === 'GET') return resposta([pessoa(), outra]);
    const corpo = JSON.parse(String(opcoes.body));
    requisicoes.push({
      url,
      chave: new Headers(opcoes.headers).get('x-chave-idempotencia'),
      corpo,
    });
    if (requisicoes.length === 1) throw new TypeError('Conexão fictícia interrompida');
    return resposta({
      ...(corpo.concessao_id === concessaoId ? pessoa() : outra),
      habilitado: corpo.habilitado,
      versao: corpo.versao_esperada + 1,
    });
  });
  vi.stubGlobal('fetch', buscar);
  const cliente = criarServicoHabilitacaoPlanoCriseHttp(() => ({
    usuario_id: base().usuario_id,
    session_id: concessaoId,
  }));
  montarHabilitacaoPlanoCrise(document.createElement('div'), cliente);
  const chave = (await screen.findByRole('switch', {
    name: /equipe.ficticia/,
  })) as HTMLInputElement;

  fireEvent.click(chave);
  fireEvent.click(await screen.findByRole('button', { name: 'Permitir aprovação' }));
  await screen.findByText('Não foi salvo. Tente de novo.');
  expect(chave.checked).toBe(false);
  expect(requisicoes).toHaveLength(1);
  fireEvent.click(await screen.findByRole('button', { name: 'Tentar ativar de novo' }));
  await screen.findByText('Salvo');
  expect(chave.checked).toBe(true);
  expect(requisicoes[1]).toEqual(requisicoes[0]);

  fireEvent.click(chave);
  fireEvent.click(await screen.findByRole('button', { name: 'Retirar permissão' }));
  await vi.waitFor(() => expect(requisicoes).toHaveLength(3));
  const segunda = screen.getByRole('switch', { name: /segunda@example.test/ });
  fireEvent.click(segunda);
  fireEvent.click(await screen.findByRole('button', { name: 'Permitir aprovação' }));
  await vi.waitFor(() => expect(requisicoes).toHaveLength(4));

  for (const pedido of requisicoes) {
    expect(pedido.url).toBe('/api/admin/habilitacao-plano-crise');
    expect(pedido.chave).toMatch(/^[0-9a-f-]{36}$/);
  }
  expect(requisicoes.map((envio) => envio.corpo)).toEqual([
    { concessao_id: concessaoId, habilitado: true, versao_esperada: 3 },
    { concessao_id: concessaoId, habilitado: true, versao_esperada: 3 },
    { concessao_id: concessaoId, habilitado: false, versao_esperada: 4 },
    { concessao_id: outra.concessao_id, habilitado: true, versao_esperada: 3 },
  ]);
  expect(new Set(requisicoes.map((envio) => envio.chave)).size).toBe(3);
  expect(buscar.mock.calls.filter(([, opcoes]) => opcoes.method === 'GET')).toHaveLength(2);
});

it('anuncia a confirmação da releitura no mesmo elemento quando a resposta da gravação se perde', async () => {
  const raiz = document.createElement('div');
  const releitura = Promise.withResolvers<ReturnType<typeof pessoa>[]>();
  const listar = vi
    .fn<() => Promise<ReturnType<typeof pessoa>[]>>()
    .mockResolvedValueOnce([pessoa()])
    .mockRejectedValueOnce(new FalhaApi('falha_conexao', 0))
    .mockReturnValueOnce(releitura.promise);
  const gravar = vi.fn(async () => {
    throw new FalhaApi('falha_conexao', 0);
  });
  const desmontar = montarHabilitacaoPlanoCrise(raiz, { listar, gravar });
  try {
    const chave = (await screen.findByRole('switch')) as HTMLInputElement;
    const regiao = raiz.querySelector('output[aria-live="polite"]');
    expect(regiao).toBeInstanceOf(HTMLOutputElement);
    expect(regiao?.textContent).toBe('');
    expect(getComputedStyle(regiao as Element).display).not.toBe('none');

    fireEvent.click(chave);
    fireEvent.click(await screen.findByRole('button', { name: 'Permitir aprovação' }));
    await screen.findByText('Não foi possível confirmar.');
    expect(screen.queryByText('Conferindo…')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Conferir situação' }));
    await screen.findByText('Conferindo…');
    expect(chave.checked).toBe(false);
    expect(regiao?.textContent).toBe('Conferindo…');

    releitura.resolve([pessoa({ habilitado: true, versao: 4 })]);
    await screen.findByText('Salvo');
    expect(raiz.querySelector('output[aria-live="polite"]')).toBe(regiao);
    expect(regiao?.textContent).toBe('Salvo');
    expect(chave.checked).toBe(true);
    expect(screen.queryByRole('button', { name: 'Tentar ativar de novo' })).toBeNull();
    expect(gravar).toHaveBeenCalledOnce();
  } finally {
    releitura.resolve([]);
    desmontar();
  }
});
