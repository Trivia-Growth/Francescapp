// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { FalhaApi } from './api.js';
import { criarAudienciaFinanceira } from './financeiro-audiencia.js';
import { montarCascaParaTeste } from './teste-casca.js';

const sessionId = '20000000-0000-4000-8000-000000000001';
const usuarioId = '30000000-0000-4000-8000-000000000001';
const requestId = '10000000-0000-4000-8000-000000000001';
const envelope = (dados: unknown) => Response.json({ dados, request_id: requestId });

function voltarParaAba(): void {
  for (const hidden of [true, false]) {
    Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
    document.dispatchEvent(new Event('visibilitychange'));
  }
}

afterEach(() => {
  Reflect.deleteProperty(document, 'hidden');
  sessionStorage.clear();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

it.each([
  ['audiência negada', () => Promise.resolve(false)],
  ['sessão recusada', () => Promise.reject(new FalhaApi('nao_autenticado', 401))],
  ['permissão recusada', () => Promise.reject(new FalhaApi('sem_permissao', 403))],
] as const)('mantém o Financeiro fechado após %s na mesma sessão', async (_caso, resposta) => {
  const sessao = { session_id: sessionId, perfil: 'administrador' };
  const consultar = vi.fn<() => Promise<boolean>>().mockImplementationOnce(resposta);
  const aoMudar = vi.fn();
  const audiencia = criarAudienciaFinanceira(consultar, aoMudar);

  audiencia.sondar(sessao);
  await vi.waitFor(() => expect(aoMudar).toHaveBeenCalled());
  audiencia.sondar(sessao);

  expect(consultar).toHaveBeenCalledTimes(1);
  expect(audiencia.permitidaPara(sessionId)).toBe(false);
});

it('ignora audiência de uma sessão trocada ou esquecida', async () => {
  const respostaAnterior = Promise.withResolvers<boolean>();
  const respostaAtual = Promise.withResolvers<boolean>();
  const consultar = vi
    .fn<() => Promise<boolean>>()
    .mockReturnValueOnce(respostaAnterior.promise)
    .mockReturnValueOnce(respostaAtual.promise);
  const audiencia = criarAudienciaFinanceira(consultar, () => {});
  const outraSessao = '20000000-0000-4000-8000-000000000002';
  audiencia.sondar({ session_id: sessionId, perfil: 'administrador' });
  audiencia.sondar({ session_id: outraSessao, perfil: 'administrador' });
  respostaAnterior.resolve(true);
  await respostaAnterior.promise;
  expect(audiencia.permitidaPara(sessionId)).toBe(false);
  expect(audiencia.permitidaPara(outraSessao)).toBe(false);

  audiencia.esquecer();
  respostaAtual.resolve(true);
  await respostaAtual.promise;
  expect(audiencia.permitidaPara(outraSessao)).toBe(false);
});

it('recupera o link Financeiro ao voltar à aba e encerra o acesso se a sessão for recusada', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  window.history.replaceState(null, '', '/#administracao');
  sessionStorage.setItem('modo-acesso', 'google');
  sessionStorage.setItem('fluxo-google', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-google', sessionId);
  let sessaoValida = true;
  let consultasAudiencia = 0;
  vi.stubGlobal('fetch', async (destino: URL | string) => {
    const url = new URL(destino, location.origin);
    if (url.pathname === '/api/sessao')
      return sessaoValida
        ? envelope({
            session_id: sessionId,
            usuario: { id: usuarioId, perfil: 'administrador', ativo: true, versao: 1 },
            capacidades: [],
          })
        : new Response(null, { status: 401 });
    if (url.pathname === '/api/financeiro/audiencia') {
      consultasAudiencia += 1;
      return consultasAudiencia === 1
        ? new Response(null, { status: 503 })
        : envelope({ permitida: true });
    }
    return new Response(null, { status: 503 });
  });

  const indice = (area: string) =>
    document.querySelector(`#administracao-abas [href="#administracao/${area}"]`);
  await montarCascaParaTeste();
  await vi.waitFor(() => expect(indice('configuracao')).not.toBeNull());
  expect(indice('financeiro')).toBeNull();
  expect(consultasAudiencia).toBe(1);

  voltarParaAba();
  await vi.waitFor(() => expect(indice('financeiro')).not.toBeNull());
  expect(consultasAudiencia).toBe(2);

  sessaoValida = false;
  voltarParaAba();
  await vi.waitFor(() => expect(document.getElementById('login-view')?.hidden).toBe(false));
  expect(document.getElementById('patients-view')?.hidden).toBe(true);
  expect(consultasAudiencia).toBe(2);
});
