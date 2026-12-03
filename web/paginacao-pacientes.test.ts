// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { within } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { montarCascaParaTeste } from './teste-casca.js';
import { mensagensErro } from '../packages/contracts/src/index.js';

const id = '10000000-0000-4000-8000-000000000001';
const sessao = {
  session_id: '20000000-0000-4000-8000-000000000001',
  usuario: { id, perfil: 'administrador', ativo: true, versao: 1 },
  capacidades: [],
};
const envelope = (dados: unknown) => Response.json({ dados, request_id: id });

beforeEach(() => {
  sessionStorage.clear();
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('sessao-tecnica', '20000000-0000-4000-8000-000000000001');
  // A rota inicial passou a ser a home; estes casos exercitam a carteira, e dizem isso.
  window.location.hash = '#carteira';
});

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
});

it.each(['sucesso', 'erro', 'foco-movido', 'pagina-intermediaria'] as const)(
  'preserva navegação de teclado durante consulta: %s',
  async (caso) => {
    document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
    let resolver!: (resposta: Response) => void;
    let autenticada = false;
    vi.stubGlobal('fetch', async (url: URL) => {
      if (url.pathname === '/api/sessao' && !autenticada)
        return new Response(null, { status: 401 });
      if (url.pathname === '/api/auth/tecnica') {
        autenticada = true;
        return envelope(sessao);
      }

      if (url.pathname === '/api/sessao') return envelope(sessao);
      if (url.pathname === '/api/pacientes') {
        if (!url.searchParams.has('cursor'))
          return envelope({ itens: [], proximo_cursor: 'cursor-ficticio' });
        return new Promise<Response>((resolve) => {
          resolver = resolve;
        });
      }
      throw new Error('Rota inesperada.');
    });
    await montarCascaParaTeste();
    const elemento = <T extends HTMLElement>(nome: string) => document.getElementById(nome) as T;
    await vi.waitFor(() =>
      expect(elemento<HTMLFieldSetElement>('login-fields').disabled).toBe(false),
    );
    elemento<HTMLInputElement>('email').value = 'tecnica@example.test';
    elemento<HTMLInputElement>('password').value = 'senha-ficticia';
    elemento('login-form').dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => expect(elemento('pagination').hidden).toBe(false));
    expect(elemento('empty-description').textContent).toBe(
      'Nenhum paciente nesta página. Avance para continuar a consulta.',
    );
    const proximo = elemento<HTMLButtonElement>('next-page');
    proximo.focus();
    proximo.click();
    await vi.waitFor(() => expect(resolver).toBeDefined());
    expect(elemento('pagination').hidden).toBe(false);
    expect(document.activeElement).toBe(proximo);
    if (caso === 'foco-movido') elemento<HTMLButtonElement>('logout').focus();
    resolver(
      caso === 'erro'
        ? new Response(null, { status: 503 })
        : envelope({
            itens: [],
            proximo_cursor: caso === 'pagina-intermediaria' ? 'outro-cursor' : null,
          }),
    );
    await vi.waitFor(() =>
      expect(elemento('reload-patients').hasAttribute('aria-disabled')).toBe(false),
    );
    expect(document.activeElement).toBe(
      caso === 'foco-movido'
        ? elemento('logout')
        : caso === 'pagina-intermediaria'
          ? proximo
          : elemento('previous-page'),
    );
    if (caso === 'pagina-intermediaria') {
      expect(elemento('empty-description').textContent).toBe(
        'Nenhum paciente nesta página. Use a página anterior ou a próxima para continuar a consulta.',
      );
    }
  },
);

it.each([422, 503])('recupera navegação após falha %s na página seguinte', async (status) => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  const cursores: Array<string | null> = [];
  let autenticada = false;
  vi.stubGlobal('fetch', async (url: URL) => {
    if (url.pathname === '/api/sessao' && !autenticada) return new Response(null, { status: 401 });
    if (url.pathname === '/api/auth/tecnica') {
      autenticada = true;
      return envelope(sessao);
    }
    if (url.pathname === '/api/sessao') return envelope(sessao);
    if (url.pathname === '/api/pacientes') {
      const cursor = url.searchParams.get('cursor');
      cursores.push(cursor);
      if (cursor) {
        const codigo = status === 422 ? 'entrada_invalida' : 'servico_indisponivel';
        return Response.json(
          { erro: { codigo, mensagem: mensagensErro[codigo] }, request_id: id },
          { status },
        );
      }
      return envelope({ itens: [], proximo_cursor: 'cursor-ficticio' });
    }
    throw new Error('Rota inesperada.');
  });
  await montarCascaParaTeste();
  const elemento = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  await vi.waitFor(() =>
    expect(elemento<HTMLFieldSetElement>('login-fields').disabled).toBe(false),
  );
  elemento<HTMLInputElement>('email').value = 'tecnica@example.test';
  elemento<HTMLInputElement>('password').value = 'senha-ficticia';
  elemento('login-form').dispatchEvent(new Event('submit', { cancelable: true }));
  const casos = within(elemento('lista-view'));
  (await casos.findByRole('button', { name: 'Próxima' })).click();
  const erro = await casos.findByText('Não foi possível consultar os casos.');
  expect(cursores).toEqual([null, 'cursor-ficticio']);
  expect(casos.queryByText('Nenhuma pessoa nesta página.')).toBeNull();
  const tentarNovamente = within(erro.closest('.francescato-estado') as HTMLElement).getByRole(
    'button',
    { name: 'Tentar novamente' },
  );
  if (status === 422) {
    expect(elemento('list-status').textContent).toContain('primeira página');
    tentarNovamente.click();
  } else {
    const paginacao = within(casos.getByRole('navigation', { name: 'Páginas dos casos' }));
    expect(paginacao.getByText('Página 2')).toBeDefined();
    expect(paginacao.getByRole('button', { name: 'Próxima' }).getAttribute('aria-disabled')).toBe(
      'true',
    );
    paginacao.getByRole('button', { name: 'Anterior' }).click();
  }
  await vi.waitFor(() => expect(cursores).toEqual([null, 'cursor-ficticio', null]));
});

it('conserva página vazia confirmada, cursor e recuperação acessível após 503 na volta', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  const usuario = userEvent.setup();
  const cursores: Array<string | null> = [];
  let consultasPrimeiraPagina = 0;
  let resolverRecuperacao!: (resposta: Response) => void;
  let autenticada = false;
  vi.stubGlobal('fetch', async (url: URL) => {
    if (url.pathname === '/api/sessao' && !autenticada) return new Response(null, { status: 401 });
    if (url.pathname === '/api/auth/tecnica') {
      autenticada = true;
      return envelope(sessao);
    }
    if (url.pathname === '/api/sessao') return envelope(sessao);
    if (url.pathname === '/api/pacientes') {
      const cursor = url.searchParams.get('cursor');
      cursores.push(cursor);
      if (cursor) return envelope({ itens: [], proximo_cursor: null });
      consultasPrimeiraPagina += 1;
      if (consultasPrimeiraPagina === 1)
        return envelope({ itens: [], proximo_cursor: 'cursor-ficticio' });
      if (consultasPrimeiraPagina < 4) return new Response(null, { status: 503 });
      return new Promise<Response>((resolver) => {
        resolverRecuperacao = resolver;
      });
    }
    throw new Error('Rota inesperada.');
  });
  await montarCascaParaTeste();
  const elemento = <T extends HTMLElement>(nome: string) => document.getElementById(nome) as T;
  await vi.waitFor(() =>
    expect(elemento<HTMLFieldSetElement>('login-fields').disabled).toBe(false),
  );
  elemento<HTMLInputElement>('email').value = 'tecnica@example.test';
  elemento<HTMLInputElement>('password').value = 'senha-ficticia';
  elemento('login-form').dispatchEvent(new Event('submit', { cancelable: true }));

  const casos = within(elemento('lista-view'));
  const paginacao = () => within(casos.getByRole('navigation', { name: 'Páginas dos casos' }));
  const anterior = () => paginacao().getByRole('button', { name: 'Anterior' });
  const proxima = () => paginacao().getByRole('button', { name: 'Próxima' });
  const aguardarPaginaDois = () =>
    vi.waitFor(() => {
      expect(paginacao().getByText('Página 2')).toBeDefined();
      expect(anterior().getAttribute('aria-disabled')).toBe('false');
    });
  const voltarComFalha = async () => {
    anterior().focus();
    await usuario.keyboard('{Enter}');
    const erro = await casos.findByText('Não foi possível consultar os casos.');
    expect(paginacao().getByText('Página 1')).toBeDefined();
    expect(casos.getByText('Nenhuma pessoa nesta página.')).toBeDefined();
    expect(anterior().getAttribute('aria-disabled')).toBe('true');
    expect(proxima().getAttribute('aria-disabled')).toBe('false');
    expect(document.activeElement).toBe(anterior());
    return within(erro.closest('.francescato-estado') as HTMLElement).getByRole('button', {
      name: 'Tentar novamente',
    });
  };

  (await casos.findByRole('button', { name: 'Próxima' })).click();
  await aguardarPaginaDois();
  await voltarComFalha();

  // Usa o cursor ainda confirmado pela página vazia, antes de recuperar a releitura.
  await usuario.tab();
  expect(document.activeElement).toBe(proxima());
  await usuario.keyboard('{Enter}');
  await aguardarPaginaDois();
  expect(cursores).toEqual([null, 'cursor-ficticio', null, 'cursor-ficticio']);

  const tentarNovamente = await voltarComFalha();
  await usuario.tab({ shift: true });
  expect(document.activeElement).toBe(tentarNovamente);
  await usuario.keyboard('{Enter}');
  await vi.waitFor(() => expect(resolverRecuperacao).toBeDefined());
  expect(document.activeElement).toBe(casos.getByRole('heading', { name: 'Casos', exact: true }));
  expect(casos.getByText(/Atualizando casos/)).toBeDefined();
  expect(casos.getByText('Nenhuma pessoa nesta página.')).toBeDefined();

  resolverRecuperacao(
    envelope({
      itens: [{ id, nome: 'Pessoa recuperada', nome_preferencia: null, versao: 1 }],
      proximo_cursor: 'cursor-atualizado',
    }),
  );
  await casos.findByRole('button', { name: 'Abrir ficha de Pessoa recuperada' });
  expect(casos.queryByText('Não foi possível consultar os casos.')).toBeNull();
  expect(casos.queryByText(/Atualizando casos/)).toBeNull();
  expect(paginacao().getByText('Página 1')).toBeDefined();
  expect(cursores).toEqual([null, 'cursor-ficticio', null, 'cursor-ficticio', null, null]);
});
