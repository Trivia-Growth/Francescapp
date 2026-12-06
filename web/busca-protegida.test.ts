// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// Item 32 · serviços HTTP fora do `ClienteFFCM` (`servico-*-http.ts`, agenda): mesma regra da
// decisão de 06/12/2026 (ninguém perde o que digitou), por `buscarProtegido`. Dados fictícios.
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
const renovada = () => envelope({ expira_em: Math.floor(Date.now() / 1000) + 900, renovado: true });

beforeEach(() => {
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessao.session_id);
});
afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function montar(
  roteiro: { renovar: () => Response; servico: () => Response },
  ligada = true,
) {
  const chamadas: string[] = [];
  vi.stubGlobal('fetch', async (url: URL | string, init: RequestInit) => {
    const caminho = new URL(String(url), 'https://app.example.test').pathname;
    chamadas.push(`${init.method ?? 'GET'} ${caminho}`);
    if (caminho === '/api/sessao') return envelope(sessao);
    if (caminho === '/api/auth/renovar') return roteiro.renovar();
    return roteiro.servico();
  });
  const api = await import('./api.js');
  api.ligarRenovacaoSessao(ligada);
  const cliente = new api.ClienteFFCM();
  await cliente.consultarSessao();
  return { api, cliente, chamadas };
}

it('leitura recusada: renova e repete uma vez', async () => {
  let n = 0;
  const { api, chamadas } = await montar({
    renovar: renovada,
    servico: () => (++n === 1 ? recusa() : envelope([])),
  });
  const r = await api.buscarProtegido('/api/servico', { method: 'GET' });
  expect(r.status).toBe(200);
  expect(chamadas.slice(1)).toEqual([
    'GET /api/servico',
    'POST /api/auth/renovar',
    'GET /api/servico',
  ]);
});

it('escrita com chave: renova e repete uma vez com a mesma chave', async () => {
  const chaves: (string | null)[] = [];
  let n = 0;
  const { api } = await montar({
    renovar: renovada,
    servico: () => (++n === 1 ? recusa() : envelope({ ok: true })),
  });
  const original = globalThis.fetch;
  vi.stubGlobal('fetch', async (url: URL | string, init: RequestInit) => {
    if (String(url) === '/api/servico')
      chaves.push(new Headers(init.headers).get('x-chave-idempotencia'));
    return original(url, init);
  });
  const init = { method: 'POST', headers: { 'x-chave-idempotencia': 'chave-1' }, body: '{}' };
  expect((await api.buscarProtegido('/api/servico', init)).status).toBe(200);
  expect(chaves).toEqual(['chave-1', 'chave-1']);
});

it('escrita sem chave: não repete e avisa para enviar de novo, sem pedir nova entrada', async () => {
  const { api, chamadas } = await montar({ renovar: renovada, servico: recusa });
  const erro = await api
    .buscarProtegido('/api/servico', { method: 'POST', body: '{}' })
    .catch((e: unknown) => e);
  expect(api.mensagemFalha(erro)).toBe('Sua sessão foi renovada, envie de novo.');
  expect(api.exigeNovoAcesso(erro)).toBe(false);
  expect(chamadas.filter((c) => c === 'POST /api/servico')).toHaveLength(1);
});

it('renovação recusada: devolve o 401 original, sem repetir', async () => {
  const { api, chamadas } = await montar({ renovar: recusa, servico: recusa });
  const r = await api.buscarProtegido('/api/servico', { method: 'POST', body: '{}' });
  expect(r.status).toBe(401);
  expect(chamadas.filter((c) => c === 'POST /api/servico')).toHaveLength(1);
});

it('desligada: fetch puro, sem renovação', async () => {
  const { api, chamadas } = await montar({ renovar: renovada, servico: recusa }, false);
  const r = await api.buscarProtegido('/api/servico', { method: 'GET' });
  expect(r.status).toBe(401);
  expect(chamadas).toEqual(['GET /api/sessao', 'GET /api/servico']);
});

it('cabeçalho de chave vazio não conta como idempotência (R3-6)', async () => {
  const { api, chamadas } = await montar({ renovar: renovada, servico: recusa });
  const erro = await api
    .buscarProtegido('/api/servico', {
      method: 'POST',
      headers: { 'x-chave-idempotencia': ' ' },
      body: '{}',
    })
    .catch((e: unknown) => e);
  expect(api.mensagemFalha(erro)).toBe('Sua sessão foi renovada, envie de novo.');
  expect(chamadas.filter((c) => c === 'POST /api/servico')).toHaveLength(1);
});
