// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// Item 32: leitura recusada com 401 → uma renovação → uma repetição. Dados fictícios.
const id = '10000000-0000-4000-8000-000000000001';
const sessao = {
  session_id: '20000000-0000-4000-8000-000000000001',
  usuario: { id, perfil: 'administrador', ativo: true, versao: 1 },
  capacidades: [],
};
const envelope = (dados: unknown, status = 200) =>
  Response.json(status === 200 ? { dados, request_id: id } : dados, { status });
const recusa = () =>
  envelope({ erro: { codigo: 'nao_autenticado', mensagem: 'x', campos: [] }, request_id: id }, 401);
const barreira = { epoca: 1, reserva: null, resultado_pendente: null };

beforeEach(() => {
  sessionStorage.clear();
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessao.session_id);
});

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function montar(roteiro: {
  renovar: () => Response;
  barreira: () => Response | Promise<Response>;
}) {
  const chamadas: string[] = [];
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    chamadas.push(`${init.method} ${url.pathname}`);
    if (url.pathname === '/api/sessao') return envelope(sessao);
    expect(new Headers(init.headers).get('x-sessao')).toBe(sessao.session_id);
    if (url.pathname === '/api/auth/renovar') {
      expect(init.body).toBe('{}');
      return roteiro.renovar();
    }
    if (url.pathname === '/api/cadastro/barreira') return roteiro.barreira();
    throw new Error(`inesperado ${url.pathname}`);
  });
  const { ClienteFFCM, ligarRenovacaoSessao } = await import('./api.js');
  ligarRenovacaoSessao(true);
  const cliente = new ClienteFFCM();
  await cliente.consultarSessao();
  return { cliente, chamadas };
}

it('renova uma vez e repete a leitura uma vez', async () => {
  let leituras = 0;
  const { cliente, chamadas } = await montar({
    renovar: () => envelope({ expira_em: Math.floor(Date.now() / 1000) + 900, renovado: true }),
    barreira: () => (++leituras === 1 ? recusa() : envelope(barreira)),
  });
  await expect(cliente.consultarBarreira()).resolves.toEqual(barreira);
  expect(chamadas).toEqual([
    'GET /api/sessao',
    'GET /api/cadastro/barreira',
    'POST /api/auth/renovar',
    'GET /api/cadastro/barreira',
  ]);
  cliente.limpar();
});

it('repetição recusada de novo não renova outra vez (sem laço)', async () => {
  const { cliente, chamadas } = await montar({
    renovar: () => envelope({ expira_em: Math.floor(Date.now() / 1000) + 900, renovado: true }),
    barreira: recusa,
  });
  await expect(cliente.consultarBarreira()).rejects.toMatchObject({ status: 401 });
  await expect(cliente.consultarBarreira()).rejects.toMatchObject({ status: 401 });
  expect(chamadas.filter((c) => c === 'POST /api/auth/renovar')).toHaveLength(1);
  expect(chamadas.filter((c) => c === 'GET /api/cadastro/barreira')).toHaveLength(3);
  cliente.limpar();
});

it('renovação recusada (sessão encerrada) devolve o 401 original sem repetir', async () => {
  const { cliente, chamadas } = await montar({ renovar: recusa, barreira: recusa });
  await expect(cliente.consultarBarreira()).rejects.toMatchObject({ status: 401 });
  await expect(cliente.consultarBarreira()).rejects.toMatchObject({ status: 401 });
  expect(chamadas).toEqual([
    'GET /api/sessao',
    'GET /api/cadastro/barreira',
    'POST /api/auth/renovar',
    'GET /api/cadastro/barreira',
  ]);
  cliente.limpar();
});

it('com a renovação desligada, o 401 segue como antes', async () => {
  const chamadas: string[] = [];
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    chamadas.push(`${init.method} ${url.pathname}`);
    if (url.pathname === '/api/sessao') return envelope(sessao);
    return recusa();
  });
  const { ClienteFFCM } = await import('./api.js');
  const cliente = new ClienteFFCM();
  await cliente.consultarSessao();
  await expect(cliente.consultarBarreira()).rejects.toMatchObject({ status: 401 });
  expect(chamadas).toEqual(['GET /api/sessao', 'GET /api/cadastro/barreira']);
});

it('leitura que saiu antes de uma renovação concluída repete sem renovar de novo', async () => {
  let leituras = 0;
  let liberar!: () => void;
  const portao = new Promise<void>((r) => {
    liberar = r;
  });
  const { cliente, chamadas } = await montar({
    renovar: () => envelope({ expira_em: Math.floor(Date.now() / 1000) + 900, renovado: true }),
    barreira: () => {
      leituras += 1;
      if (leituras === 1) return recusa();
      // A 2ª saiu com o cookie antigo; a recusa dela chega depois da renovação.
      if (leituras === 2) return portao.then(recusa);
      return envelope(barreira);
    },
  });
  const primeira = cliente.consultarBarreira();
  const segunda = cliente.consultarBarreira();
  await expect(primeira).resolves.toEqual(barreira);
  liberar();
  await expect(segunda).resolves.toEqual(barreira);
  expect(chamadas.filter((c) => c === 'POST /api/auth/renovar')).toHaveLength(1);
  cliente.limpar();
});

it('aba reaberta depois do exp: renova com o id guardado e confirma a sessão', async () => {
  let consultas = 0;
  const chamadas: string[] = [];
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    chamadas.push(`${init.method} ${url.pathname}`);
    if (url.pathname === '/api/sessao') return ++consultas === 1 ? recusa() : envelope(sessao);
    if (url.pathname === '/api/auth/renovar') {
      expect(new Headers(init.headers).get('x-sessao')).toBe(sessao.session_id);
      return envelope({ expira_em: Math.floor(Date.now() / 1000) + 900, renovado: true });
    }
    throw new Error(`inesperado ${url.pathname}`);
  });
  const { ClienteFFCM, ligarRenovacaoSessao } = await import('./api.js');
  ligarRenovacaoSessao(true);
  const cliente = new ClienteFFCM();
  await expect(cliente.consultarSessao()).resolves.toMatchObject({
    session_id: sessao.session_id,
  });
  expect(chamadas).toEqual(['GET /api/sessao', 'POST /api/auth/renovar', 'GET /api/sessao']);
  cliente.limpar();
});

it('aba reaberta com sessão encerrada: uma renovação recusada e volta ao login', async () => {
  const chamadas: string[] = [];
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    chamadas.push(`${init.method} ${url.pathname}`);
    return recusa();
  });
  const { ClienteFFCM, ligarRenovacaoSessao } = await import('./api.js');
  ligarRenovacaoSessao(true);
  const cliente = new ClienteFFCM();
  await expect(cliente.consultarSessao()).rejects.toMatchObject({ status: 401 });
  expect(chamadas).toEqual(['GET /api/sessao', 'POST /api/auth/renovar']);
});

it('escrita recusada renova em segundo plano e não é repetida', async () => {
  const chamadas: string[] = [];
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    chamadas.push(`${init.method} ${url.pathname}`);
    if (url.pathname === '/api/sessao') return envelope(sessao);
    if (url.pathname === '/api/auth/renovar')
      return envelope({ expira_em: Math.floor(Date.now() / 1000) + 900, renovado: true });
    return recusa();
  });
  const { ClienteFFCM, ligarRenovacaoSessao } = await import('./api.js');
  ligarRenovacaoSessao(true);
  const cliente = new ClienteFFCM();
  await cliente.consultarSessao();
  await expect(cliente.reconhecerBarreira({ comando_id: id })).rejects.toBeInstanceOf(Error);
  await vi.waitFor(() => expect(chamadas).toContain('POST /api/auth/renovar'));
  expect(chamadas.filter((c) => c === 'POST /api/cadastro/barreira/reconhecer')).toHaveLength(1);
  cliente.limpar();
});

it('saída com o token vencido renova uma vez e encerra a sessão no servidor', async () => {
  const chamadas: string[] = [];
  let saidas = 0;
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    chamadas.push(`${init.method} ${url.pathname}`);
    if (url.pathname === '/api/sessao') return envelope(sessao);
    if (url.pathname === '/api/auth/renovar')
      return envelope({ expira_em: Math.floor(Date.now() / 1000) + 900, renovado: true });
    if (url.pathname === '/api/sessao/sair')
      return ++saidas === 1
        ? recusa()
        : envelope({ encerrada_localmente: true, pendencia_externa: false });
    throw new Error(`inesperado ${url.pathname}`);
  });
  const { ClienteFFCM, ligarRenovacaoSessao } = await import('./api.js');
  ligarRenovacaoSessao(true);
  const cliente = new ClienteFFCM();
  await cliente.consultarSessao();
  await expect(cliente.sair()).resolves.toMatchObject({ encerrada_localmente: true });
  expect(chamadas).toEqual([
    'GET /api/sessao',
    'POST /api/sessao/sair',
    'POST /api/auth/renovar',
    'POST /api/sessao/sair',
  ]);
});
