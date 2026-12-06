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

async function montar(roteiro: { renovar: () => Response; barreira: () => Response }) {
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
