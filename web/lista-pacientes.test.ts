// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { fireEvent, within } from '@testing-library/dom';
import { afterEach, expect, it, vi } from 'vitest';
import { montarCascaParaTeste } from './teste-casca.js';

const id = '10000000-0000-4000-8000-000000000001';
const sessionId = '20000000-0000-4000-8000-000000000001';
const envelope = (dados: unknown) => Response.json({ dados, request_id: id });
const pessoa = (n: number, nome: string, nome_preferencia: string | null = null) => ({
  id: `10000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`,
  nome,
  nome_preferencia,
  versao: 1,
});

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function abrirLista(listar: () => Response | Promise<Response>) {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessionId);
  vi.stubGlobal('fetch', async (url: URL | string) => {
    const caminho = typeof url === 'string' ? url.split('?')[0] : url.pathname;
    if (caminho === '/api/sessao')
      return envelope({
        session_id: sessionId,
        usuario: { id, perfil: 'profissional', ativo: true, versao: 1 },
        capacidades: [],
      });
    if (caminho === '/api/pacientes') return listar();
    return new Response(null, { status: 404 });
  });
  await montarCascaParaTeste('#carteira');
}
const lista = () => within(document.getElementById('lista-view') as HTMLElement);
const linhas = () => lista().queryAllByRole('button', { name: /^Abrir ficha de / });
const estado = () => document.querySelector('.francescato-casos-resultados output')?.textContent;
const vazio = () => lista().queryByText('Nenhuma pessoa nesta página.');

it('lista os pacientes persistidos com iniciais, nome e preferência', async () => {
  await abrirLista(() =>
    envelope({
      itens: [pessoa(1, 'Ângela Souza', 'Gela'), pessoa(2, 'Bruno Costa')],
      proximo_cursor: null,
    }),
  );
  await vi.waitFor(() => expect(linhas()).toHaveLength(2));
  const preferencia = lista().getByRole('button', { name: /^Abrir ficha de Gela/ });
  expect(preferencia.querySelector('[aria-hidden="true"]')?.textContent).toBe('G');
  expect(preferencia.textContent).toContain('Ângela Souza');
  expect(lista().getByRole('button', { name: 'Abrir ficha de Bruno Costa' }).textContent).toContain(
    'BC',
  );
  expect(estado()).toBe('2 pessoas nesta página.');
  expect(vazio()).toBeNull();
});

it('informa lista realmente vazia sem inventar pacientes', async () => {
  await abrirLista(() => envelope({ itens: [], proximo_cursor: null }));
  await vi.waitFor(() => expect(vazio()).not.toBeNull());
  expect(linhas()).toHaveLength(0);
  expect(lista().queryByRole('table')).toBeNull();
});

it('em falha da consulta não mostra nomes nem dados de exemplo e oferece nova tentativa', async () => {
  let consultas = 0;
  await abrirLista(() =>
    ++consultas === 1
      ? new Response(null, { status: 503 })
      : envelope({ itens: [pessoa(1, 'Pessoa confirmada')], proximo_cursor: null }),
  );
  const casos = () => within(lista().getByRole('region', { name: 'Casos' }));
  const alertaDaLista = () =>
    casos()
      .queryAllByRole('alert')
      .find((alerta) => alerta.textContent?.startsWith('Não foi possível consultar os casos.'));
  const blocoDeErro = await vi.waitFor(() => {
    const alerta = alertaDaLista();
    if (!alerta?.parentElement) throw new Error('Alerta de falha da lista ausente.');
    return alerta.parentElement;
  });
  expect(linhas()).toHaveLength(0);
  expect(vazio()).toBeNull();
  within(blocoDeErro).getByRole('button', { name: 'Tentar novamente' }).click();
  await vi.waitFor(() =>
    expect(casos().getByRole('button', { name: 'Abrir ficha de Pessoa confirmada' })).toBeDefined(),
  );
  expect(alertaDaLista()).toBeUndefined();
  const indicadores = within(
    casos().getByRole('region', { name: 'Casos disponíveis para sua conta' }),
  );
  expect(indicadores.getByRole('alert').textContent).toContain(
    'Não foi possível consultar os indicadores da carteira.',
  );
  expect(consultas).toBe(2);
});

it('limita a busca aos pacientes carregados e não declara que não existem outros', async () => {
  const listar = vi.fn(() =>
    envelope({
      itens: [pessoa(1, 'Ângela Souza', 'Gela'), pessoa(2, 'Bruno Costa')],
      proximo_cursor: 'cursor-ficticio',
    }),
  );
  await abrirLista(listar);
  await vi.waitFor(() => expect(linhas()).toHaveLength(2));
  expect(lista().getByText('Busca nesta página.')).toBeDefined();
  const campo = lista().getByRole('searchbox');
  fireEvent.change(campo, { target: { value: 'angela' } });
  expect(linhas()).toHaveLength(1);
  expect(linhas()[0]?.textContent).toContain('Ângela Souza');
  expect(estado()).toBe('1 de 2 nesta página correspondem à busca.');
  fireEvent.change(campo, { target: { value: 'gela' } });
  expect(linhas()).toHaveLength(1);
  fireEvent.change(campo, { target: { value: 'zzz' } });
  expect(linhas()).toHaveLength(0);
  expect(lista().getByText('Nenhuma correspondência nesta página.')).toBeDefined();
  expect(
    lista().getByText('Avance para as próximas páginas para continuar procurando.'),
  ).toBeDefined();
  expect(lista().getByRole('button', { name: 'Próxima' }).hasAttribute('disabled')).toBe(false);
  expect(vazio()).toBeNull();
  fireEvent.change(campo, { target: { value: '' } });
  expect(linhas()).toHaveLength(2);
  expect(lista().queryByText('Nenhuma correspondência nesta página.')).toBeNull();
  expect(listar).toHaveBeenCalledOnce();
});
