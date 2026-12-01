// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { montarCascaParaTeste } from './teste-casca.js';

beforeEach(() => {
  sessionStorage.clear();
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', '20000000-0000-4000-8000-000000000001');
});

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
});

it('restaura sessão ao carregar e informa falha ao tentar entrar', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  const fetch = vi.fn(async (_url: URL | string) => {
    throw new TypeError('indisponível');
  });
  vi.stubGlobal('fetch', fetch);
  // Na recarga a carteira é pedida junto com a sessão (leitura antecipada); aqui conta só o
  // que decide a tela de acesso.
  const pedidos = (caminho: string) =>
    fetch.mock.calls.filter(([url]) => new URL(String(url), location.origin).pathname === caminho)
      .length;
  await montarCascaParaTeste();
  await vi.waitFor(() => expect(pedidos('/api/sessao')).toBe(1));
  const campos = document.getElementById('login-fields') as HTMLFieldSetElement;
  await vi.waitFor(() => expect(campos.disabled).toBe(false));
  (document.getElementById('email') as HTMLInputElement).value = 'tecnica@example.test';
  (document.getElementById('password') as HTMLInputElement).value = 'senha-ficticia';
  document.getElementById('login-form')?.dispatchEvent(new Event('submit', { cancelable: true }));
  await vi.waitFor(() =>
    expect(document.getElementById('login-feedback')?.dataset.tone).toBe('error'),
  );
  expect(pedidos('/api/sessao')).toBe(1);
  expect(pedidos('/api/auth/tecnica')).toBe(1);
  expect(campos.disabled).toBe(false);
});

it('orienta aguardar quando acesso encontra limite sem revelar conta', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  vi.stubGlobal('fetch', async (url: URL) =>
    url.pathname === '/api/sessao'
      ? new Response(null, { status: 401 })
      : Response.json(
          {
            erro: { codigo: 'limite_excedido', mensagem: 'Limite de solicitações excedido.' },
            request_id: '10000000-0000-4000-8000-000000000001',
          },
          { status: 429 },
        ),
  );
  await montarCascaParaTeste();
  await vi.waitFor(() =>
    expect((document.getElementById('login-fields') as HTMLFieldSetElement).disabled).toBe(false),
  );
  (document.getElementById('email') as HTMLInputElement).value = 'tecnica@example.test';
  (document.getElementById('password') as HTMLInputElement).value = 'senha-ficticia';
  document.getElementById('login-form')?.dispatchEvent(new Event('submit', { cancelable: true }));
  await vi.waitFor(() =>
    expect(document.getElementById('login-feedback')?.textContent).toBe(
      'Limite de tentativas atingido. Tente novamente em alguns minutos.',
    ),
  );
});

it('não toma foco de outro controle durante falha tardia do login', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  let responder!: (resposta: Response) => void;
  vi.stubGlobal('fetch', (url: URL) =>
    url.pathname === '/api/sessao'
      ? Promise.resolve(new Response(null, { status: 401 }))
      : new Promise<Response>((resolve) => {
          responder = resolve;
        }),
  );
  await montarCascaParaTeste();
  await vi.waitFor(() =>
    expect((document.getElementById('login-fields') as HTMLFieldSetElement).disabled).toBe(false),
  );
  const email = document.getElementById('email') as HTMLInputElement;
  const senha = document.getElementById('password') as HTMLInputElement;
  email.value = 'tecnica@example.test';
  senha.value = 'senha-ficticia';
  (document.activeElement as HTMLElement).blur();
  document.getElementById('login-form')?.dispatchEvent(new Event('submit', { cancelable: true }));
  const outro = document.createElement('button');
  document.body.append(outro);
  outro.focus();
  responder(
    Response.json(
      {
        erro: { codigo: 'limite_excedido', mensagem: 'Limite de solicitações excedido.' },
        request_id: '10000000-0000-4000-8000-000000000001',
      },
      { status: 429 },
    ),
  );
  await vi.waitFor(() =>
    expect(document.getElementById('login-feedback')?.dataset.tone).toBe('error'),
  );
  expect(document.activeElement).toBe(outro);
  expect(senha.value).toBe('');
  outro.remove();
});

it('não move foco quando a falha do login chega em aba oculta', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  let responder!: (resposta: Response) => void;
  vi.stubGlobal('fetch', (url: URL) =>
    url.pathname === '/api/sessao'
      ? Promise.resolve(new Response(null, { status: 401 }))
      : new Promise<Response>((resolve) => {
          responder = resolve;
        }),
  );
  const escondido = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  try {
    await montarCascaParaTeste();
    await vi.waitFor(() =>
      expect((document.getElementById('login-fields') as HTMLFieldSetElement).disabled).toBe(false),
    );
    const email = document.getElementById('email') as HTMLInputElement;
    email.value = 'tecnica@example.test';
    (document.getElementById('password') as HTMLInputElement).value = 'senha-ficticia';
    document.getElementById('login-form')?.dispatchEvent(new Event('submit', { cancelable: true }));
    responder(
      Response.json(
        {
          erro: { codigo: 'limite_excedido', mensagem: 'Limite de solicitações excedido.' },
          request_id: '10000000-0000-4000-8000-000000000001',
        },
        { status: 429 },
      ),
    );
    await vi.waitFor(() =>
      expect(document.getElementById('login-feedback')?.dataset.tone).toBe('error'),
    );
    expect(document.activeElement).not.toBe(email);
  } finally {
    escondido.mockRestore();
  }
});

it('permite mostrar e ocultar a senha sem perder o valor digitado', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  vi.stubGlobal('fetch', async () => new Response(null, { status: 401 }));
  await montarCascaParaTeste();
  const senha = document.getElementById('password') as HTMLInputElement;
  const botao = document.getElementById('toggle-password') as HTMLButtonElement;
  await vi.waitFor(() =>
    expect((document.getElementById('login-fields') as HTMLFieldSetElement).disabled).toBe(false),
  );
  senha.value = 'senha-ficticia';
  expect(senha.type).toBe('password');
  botao.click();
  expect(senha.type).toBe('text');
  expect(botao.textContent).toBe('Ocultar senha');
  expect(botao.hasAttribute('aria-pressed')).toBe(false);
  expect(senha.value).toBe('senha-ficticia');
  botao.click();
  expect(senha.type).toBe('password');
  expect(botao.textContent).toBe('Mostrar senha');
  botao.click();
  (document.getElementById('email') as HTMLInputElement).value = 'tecnica@example.test';
  document.getElementById('login-form')?.dispatchEvent(new Event('submit', { cancelable: true }));
  expect(senha.type).toBe('password');
  expect(senha.value).toBe('');
  expect(botao.hasAttribute('aria-pressed')).toBe(false);
});

it('após recusa do login retorna o foco ao campo de e-mail habilitado', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  vi.stubGlobal('fetch', async () => new Response(null, { status: 401 }));
  await montarCascaParaTeste();
  const campos = document.getElementById('login-fields') as HTMLFieldSetElement;
  const email = document.getElementById('email') as HTMLInputElement;
  const senha = document.getElementById('password') as HTMLInputElement;
  await vi.waitFor(() => expect(campos.disabled).toBe(false));
  email.value = 'tecnica@example.test';
  senha.value = 'senha-ficticia';
  (document.activeElement as HTMLElement).blur();
  document.getElementById('login-form')?.dispatchEvent(new Event('submit', { cancelable: true }));
  await vi.waitFor(() =>
    expect(document.getElementById('login-feedback')?.dataset.tone).toBe('error'),
  );
  expect(campos.disabled).toBe(false);
  expect(document.activeElement).toBe(email);
});

it('sai do endereço da ficha ao voltar para o acesso, para não repetir a recusa', async () => {
  // Em 24/11/2026, no navegador contra a produção: um profissional abriu "Plano de crise",
  // aba que o próprio menu oferece, sem estar habilitado para ela. Foi expulso para o acesso
  // com `#paciente/<id>/crise` ainda no endereço, e cada nova entrada caiu na mesma seção e
  // repetiu a expulsão — um laço do qual só se escapa editando a barra de endereços.
  //
  // Limpar o fragmento não conserta a recusa; conserta a armadilha.
  const paciente = '027ec55d-1499-4c6b-bdda-25a2899e0786';
  window.history.replaceState(null, '', `/#paciente/${paciente}/crise`);
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  // Sessão recusada: é o que leva a aplicação de volta à tela de acesso.
  const fetch = vi.fn(
    async () =>
      new Response(JSON.stringify({ erro: { codigo: 'nao_autenticado' } }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      }),
  );
  vi.stubGlobal('fetch', fetch);
  await montarCascaParaTeste();
  const campos = document.getElementById('login-fields') as HTMLFieldSetElement;
  await vi.waitFor(() => expect(campos.disabled).toBe(false));
  await vi.waitFor(() => expect(window.location.hash).toBe(''));
});

it('recusa de permissão numa seção não derruba a sessão', async () => {
  // Reproduzido no navegador contra a produção em 24/11/2026: um profissional clicou em
  // "Plano de crise", aba que o próprio menu da ficha oferece, sem estar habilitado para
  // ela. O servidor respondeu 403 e o aplicativo o mandou para a tela de acesso dizendo que
  // a sessão precisava ser validada de novo. O mesmo acontecia ao administrador em
  // Administração › Acessos. Quem lia a tela concluía que o login havia quebrado.
  const { exigeNovoAcesso, semPermissao, FalhaApi } = await import('./api.ts');
  const negada = new FalhaApi('sem_permissao', 403);
  const semSessao = new FalhaApi('nao_autenticado', 401);

  expect(semPermissao(negada)).toBe(true);
  expect(exigeNovoAcesso(negada)).toBe(true); // segue limpando o conteúdo negado
  expect(semPermissao(semSessao)).toBe(false);
  expect(exigeNovoAcesso(semSessao)).toBe(true);
});
