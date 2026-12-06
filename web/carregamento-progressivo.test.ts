// @vitest-environment jsdom
/* Carregamento progressivo (Orca 29): a consulta de sessão sai de `abertura.ts` antes do pacote
 * principal e a casca a adota uma vez; a forma da casca substitui a tela de entrada até a
 * decisão; a Central pede a primeira dobra sem esperar os avisos, e um bloco que falha não
 * derruba os outros. Dados fictícios. */
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { envelope } from './fixtures/comum.js';
import { avisos, sessaoAdministrador } from './fixtures/sessao.js';
import { montarCascaParaTeste } from './teste-casca.js';

const FLUXO = 'A'.repeat(22);
const SESSAO_ANTECIPADA = Symbol.for('ffcm.sessao-antecipada');

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
  sessionStorage.clear();
  Reflect.deleteProperty(globalThis, SESSAO_ANTECIPADA);
  delete document.documentElement.dataset.abertura;
  window.history.replaceState(null, '', '/');
});

type Pedido = { caminho: string; fluxo: string | null };

function prepararAba(rota = '#home') {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  window.history.replaceState(null, '', rota);
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', FLUXO);
  sessionStorage.setItem('sessao-tecnica', sessaoAdministrador.session_id);
  onTestFinished(() => window.dispatchEvent(new Event('pagehide')));
}

function servidor(responder: (caminho: string) => Response | Promise<Response>) {
  const pedidos: Pedido[] = [];
  vi.stubGlobal('fetch', async (url: URL | string, init?: RequestInit) => {
    const caminho = new URL(url, window.location.origin).pathname;
    pedidos.push({ caminho, fluxo: new Headers(init?.headers).get('x-fluxo') });
    return responder(caminho);
  });
  return pedidos;
}

const sessoes = (pedidos: Pedido[]) => pedidos.filter(({ caminho }) => caminho === '/api/sessao');
const leiturasDeDados = (pedidos: Pedido[]) =>
  pedidos.filter(({ caminho }) => caminho !== '/api/sessao');

it('a abertura pede a sessão uma vez, mostra a forma da casca e a casca adota a resposta', async () => {
  prepararAba();
  let liberarSessao: (resposta: Response) => void = () => {};
  const pedidos = servidor((caminho) => {
    if (caminho === '/api/sessao')
      return new Promise<Response>((responder) => {
        liberarSessao = responder;
      });
    // Os avisos nunca respondem: a primeira dobra da Central não depende deles.
    if (caminho === '/api/avisos') return new Promise<Response>(() => {});
    return new Response(null, { status: 503 });
  });

  await import('./abertura.js');
  expect(document.documentElement.dataset.abertura).toBe('sessao');
  expect(document.getElementById('login-view')?.hidden).toBe(true);
  expect(sessoes(pedidos)).toEqual([{ caminho: '/api/sessao', fluxo: FLUXO }]);

  await montarCascaParaTeste();
  // A casca não repete a consulta: espera a da abertura, sem nenhuma leitura de dado antes.
  expect(sessoes(pedidos)).toHaveLength(1);
  expect(leiturasDeDados(pedidos)).toEqual([]);
  expect(document.getElementById('patients-view')?.hidden).toBe(true);

  liberarSessao(Response.json(envelope(sessaoAdministrador)));
  await vi.waitFor(() => expect(document.getElementById('patients-view')?.hidden).toBe(false));
  expect(document.documentElement.dataset.abertura).toBeUndefined();
  expect(sessoes(pedidos)).toHaveLength(1);
  // A Central pede a primeira dobra sem esperar os avisos.
  await vi.waitFor(() =>
    expect(pedidos.map(({ caminho }) => caminho)).toEqual(
      expect.arrayContaining(['/api/operacao/atencao', '/api/operacao/indicadores']),
    ),
  );
});

it('sessão expirada na abertura volta à tela de entrada sem pintar nem ler dado', async () => {
  prepararAba();
  const pedidos = servidor((caminho) =>
    caminho === '/api/sessao'
      ? Response.json(
          { erro: { codigo: 'nao_autenticado', mensagem: 'Sessão expirada.', id: 'x' } },
          { status: 401 },
        )
      : Response.json(envelope({})),
  );

  await import('./abertura.js');
  await montarCascaParaTeste();

  await vi.waitFor(() => expect(document.getElementById('login-view')?.hidden).toBe(false));
  expect(document.documentElement.dataset.abertura).toBeUndefined();
  expect(document.getElementById('patients-view')?.hidden).toBe(true);
  expect(sessoes(pedidos)).toHaveLength(1);
  expect(leiturasDeDados(pedidos)).toEqual([]);
});

it('outra conta na resposta antecipada é adotada, recusada e não pinta nem lê dado', async () => {
  prepararAba();
  const pedidos = servidor((caminho) =>
    caminho === '/api/sessao'
      ? Response.json(
          envelope({
            ...sessaoAdministrador,
            // A conta mudou noutra aba: o cookie é de outra sessão.
            session_id: '20000000-0000-4000-8000-0000000000ff',
          }),
        )
      : Response.json(envelope({})),
  );

  await import('./abertura.js');
  await montarCascaParaTeste();

  await vi.waitFor(() => expect(document.getElementById('login-view')?.hidden).toBe(false));
  expect(document.getElementById('patients-view')?.hidden).toBe(true);
  expect(leiturasDeDados(pedidos)).toEqual([]);
  // A casca usou a resposta antecipada (nenhuma segunda consulta) e a recusou pelo id guardado.
  expect(sessoes(pedidos)).toHaveLength(1);
});

it('resposta antecipada com mais de 15 s é descartada e a casca consulta de novo', async () => {
  prepararAba();
  const pedidos = servidor((caminho) =>
    caminho === '/api/sessao'
      ? Response.json(envelope(sessaoAdministrador))
      : new Promise<Response>(() => {}),
  );
  await import('./abertura.js');
  const agora = Date.now();
  vi.spyOn(Date, 'now').mockReturnValue(agora + 15_001);

  await montarCascaParaTeste();

  await vi.waitFor(() => expect(sessoes(pedidos)).toHaveLength(2));
});

it('limpar a aba descarta a resposta antecipada', async () => {
  prepararAba();
  servidor(() => Response.json(envelope(sessaoAdministrador)));
  await import('./abertura.js');
  expect(Reflect.has(globalThis, SESSAO_ANTECIPADA)).toBe(true);
  const { ClienteFFCM } = await import('./api.js');

  new ClienteFFCM().limpar();

  expect(Reflect.has(globalThis, SESSAO_ANTECIPADA)).toBe(false);
});

it('resposta antecipada de outro fluxo é descartada e a casca consulta de novo', async () => {
  prepararAba();
  const pedidos = servidor((caminho) =>
    caminho === '/api/sessao'
      ? Response.json(envelope(sessaoAdministrador))
      : Response.json(envelope({})),
  );
  await import('./abertura.js');
  // Uma nova entrada trocou o fluxo da aba antes de a casca adotar a resposta.
  sessionStorage.setItem('fluxo-tecnico', 'B'.repeat(22));

  await montarCascaParaTeste();

  await vi.waitFor(() => expect(sessoes(pedidos)).toHaveLength(2));
  expect(sessoes(pedidos).map(({ fluxo }) => fluxo)).toEqual([FLUXO, 'B'.repeat(22)]);
});

it('sem acesso guardado a abertura não pergunta nada e a tela de entrada fica', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  const pedidos = servidor(() => new Response(null, { status: 503 }));

  await import('./abertura.js');

  expect(pedidos).toEqual([]);
  expect(document.documentElement.dataset.abertura).toBeUndefined();
  expect(document.getElementById('login-view')?.hidden).toBe(false);
});

it('retorno do Google com fluxo divergente não antecipa a sessão', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'bloqueada');
  sessionStorage.setItem('fluxo-google', FLUXO);
  window.history.replaceState(null, '', `/?fluxo=${'C'.repeat(22)}`);
  const pedidos = servidor(() => new Response(null, { status: 503 }));

  await import('./abertura.js');

  expect(pedidos).toEqual([]);
  expect(document.documentElement.dataset.abertura).toBeUndefined();
});

it('na Central, a falha dos indicadores não derruba os casos em atenção', async () => {
  prepararAba();
  servidor((caminho) => {
    if (caminho === '/api/sessao') return Response.json(envelope(sessaoAdministrador));
    if (caminho === '/api/avisos') return Response.json(envelope(avisos));
    if (caminho === '/api/operacao/atencao')
      return Response.json(
        envelope({ casos: [], proximo_cursor: null, dias_sem_registro: 7, total: 0 }),
      );
    return new Response(null, { status: 503 });
  });

  await import('./abertura.js');
  await montarCascaParaTeste();

  const home = document.getElementById('home-view');
  await vi.waitFor(() =>
    expect(home?.textContent).toContain('Os indicadores de operação estão indisponíveis.'),
  );
  expect(home?.textContent).toContain('Nenhum caso pede atenção agora.');
  await vi.waitFor(() => {
    const indicador = document.getElementById('avisos-indicador');
    expect(indicador?.hidden).toBe(false);
    expect(indicador?.textContent).toBe(String(avisos.nao_lidos));
  });
  expect(document.getElementById('patients-view')?.hidden).toBe(false);
});

it('Hoje do Profissional pede o turno sem esperar os avisos', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  window.history.replaceState(null, '', '#home');
  sessionStorage.setItem('modo-acesso', 'google');
  sessionStorage.setItem('fluxo-google', FLUXO);
  onTestFinished(() => window.dispatchEvent(new Event('pagehide')));
  const pedidos = servidor((caminho) => {
    if (caminho === '/api/sessao')
      return Response.json(
        envelope({
          ...sessaoAdministrador,
          usuario: { ...sessaoAdministrador.usuario, perfil: 'profissional' },
          capacidades: [],
        }),
      );
    // Os avisos nunca respondem: a primeira dobra do Hoje não depende deles.
    if (caminho === '/api/avisos') return new Promise<Response>(() => {});
    return new Response(null, { status: 503 });
  });

  await import('./abertura.js');
  await montarCascaParaTeste();

  await vi.waitFor(() =>
    expect(pedidos.map(({ caminho }) => caminho)).toEqual(
      expect.arrayContaining(['/api/avisos', '/api/agenda']),
    ),
  );
});

it('a barra da família fica sem título só enquanto a entrada dela está pendente', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  window.history.replaceState(null, '', '/');
  const familiar = {
    session_id: '20000000-0000-4000-8000-000000000003',
    usuario: {
      id: '10000000-0000-4000-8000-000000000003',
      perfil: 'familia',
      ativo: true,
      versao: 1,
    },
    capacidades: [],
  };
  sessionStorage.setItem('modo-acesso', 'familiar');
  sessionStorage.setItem('fluxo-familiar', FLUXO);
  sessionStorage.setItem('sessao-familiar', familiar.session_id);
  onTestFinished(() => window.dispatchEvent(new Event('pagehide')));
  let liberarVinculos: (resposta: Response) => void = () => {};
  servidor((caminho) => {
    if (caminho === '/api/familiar/sessao') return Response.json(envelope(familiar));
    if (caminho === '/api/familiar/pacientes')
      return new Promise<Response>((responder) => {
        liberarVinculos = responder;
      });
    return new Response(null, { status: 503 });
  });
  const raiz = document.documentElement;

  await import('./abertura.js');
  await montarCascaParaTeste();

  await vi.waitFor(() => expect(raiz.hasAttribute('data-entrada-familiar-pendente')).toBe(true));
  liberarVinculos(Response.json(envelope({ itens: [], proximo_cursor: null })));
  await vi.waitFor(() => expect(raiz.hasAttribute('data-entrada-familiar-pendente')).toBe(false));

  expect(raiz.hasAttribute('data-entrada-familiar-pendente')).toBe(false);
});

function prepararFamilia(rota = '/') {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  window.history.replaceState(null, '', rota);
  const familiar = {
    session_id: '20000000-0000-4000-8000-000000000003',
    usuario: {
      id: '10000000-0000-4000-8000-000000000003',
      perfil: 'familia',
      ativo: true,
      versao: 1,
    },
    capacidades: [],
  };
  sessionStorage.setItem('modo-acesso', 'familiar');
  sessionStorage.setItem('fluxo-familiar', FLUXO);
  sessionStorage.setItem('sessao-familiar', familiar.session_id);
  onTestFinished(() => window.dispatchEvent(new Event('pagehide')));
  return familiar;
}

it('falha da lista de vínculos devolve o título da barra da família', async () => {
  const familiar = prepararFamilia();
  let falhar: (resposta: Response) => void = () => {};
  servidor((caminho) => {
    if (caminho === '/api/familiar/sessao') return Response.json(envelope(familiar));
    if (caminho === '/api/familiar/pacientes')
      return new Promise<Response>((responder) => {
        falhar = responder;
      });
    return new Response(null, { status: 503 });
  });
  const raiz = document.documentElement;
  await import('./abertura.js');
  await montarCascaParaTeste();

  await vi.waitFor(() => expect(raiz.hasAttribute('data-entrada-familiar-pendente')).toBe(true));
  falhar(new Response(null, { status: 503 }));
  await vi.waitFor(() => expect(raiz.hasAttribute('data-entrada-familiar-pendente')).toBe(false));
});

it('rota direta da família, sem leitura de vínculos, não esconde o título da barra', async () => {
  const familiar = prepararFamilia('#regras');
  const pedidos = servidor((caminho) =>
    caminho === '/api/familiar/sessao'
      ? Response.json(envelope(familiar))
      : new Response(null, { status: 503 }),
  );
  await import('./abertura.js');
  await montarCascaParaTeste();

  await vi.waitFor(() => expect(document.getElementById('patients-view')?.hidden).toBe(false));
  expect(pedidos.some(({ caminho }) => caminho === '/api/familiar/pacientes')).toBe(false);
  expect(document.documentElement.hasAttribute('data-entrada-familiar-pendente')).toBe(false);
});
