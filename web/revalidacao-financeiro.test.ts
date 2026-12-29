// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { fireEvent, within } from '@testing-library/dom';
import { criarErroPublico } from '../packages/contracts/src/comum.js';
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
  vi.resetModules();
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

it.each([
  ['financeiro', false],
  ['profissional', false],
  ['financeiro', true],
] as const)(
  'reconfirma audiência e despesas do perfil %s (destino indireto=%s)',
  async (perfil, indireto) => {
    document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
    window.history.replaceState(null, '', '/#administracao/financeiro/despesas');
    sessionStorage.setItem('modo-acesso', 'google');
    sessionStorage.setItem('fluxo-google', 'AAAAAAAAAAAAAAAAAAAAAA');
    sessionStorage.setItem('sessao-google', sessionId);
    const caso = '40000000-0000-4000-8000-000000000001';
    const descricao = '[TESTE] Despesa protegida';
    const lista = `/api/financeiro/casos/${caso}/despesas`;
    const novaAudiencia = Promise.withResolvers<Response>();
    const novaLista = Promise.withResolvers<Response>();
    let sondagens = 0;
    let listas = 0;
    vi.stubGlobal('fetch', async (destino: URL | string) => {
      const { pathname } = new URL(destino, location.origin);
      if (pathname === '/api/sessao')
        return envelope({
          session_id: sessionId,
          usuario: { id: usuarioId, perfil, ativo: true, versao: 1 },
          capacidades: [],
        });
      if (pathname === '/api/financeiro/audiencia')
        return ++sondagens === 2 ? novaAudiencia.promise : envelope({ permitida: true });
      if (pathname === '/api/financeiro/catalogo')
        return envelope({
          equipe: [],
          casos: [{ paciente_id: caso, nome: '[TESTE] Pessoa acompanhada' }],
        });
      if (pathname === lista) {
        if (++listas > 1) return novaLista.promise;
        return envelope([
          {
            despesa_id: '50000000-0000-4000-8000-000000000001',
            paciente_id: caso,
            descricao,
            valor_centavos: 2000,
            data: '2026-12-05',
            responsavel_usuario_id: usuarioId,
            autorizacao: '[TESTE] Autorização',
            autor_usuario_id: usuarioId,
            registrado_em: '2026-12-05T12:00:00.000Z',
            versao: 1,
            retificacao_de_versao: null,
            motivo_retificacao: null,
            tem_comprovante: false,
          },
        ]);
      }
      return new Response(null, { status: 404 });
    });
    await montarCascaParaTeste();
    const escolherCaso = await within(document.body).findByRole('combobox', { name: 'Caso' });
    await within(document.body).findByRole('option', { name: '[TESTE] Pessoa acompanhada' });
    fireEvent.change(escolherCaso, { target: { value: caso } });
    fireEvent.click(within(document.body).getByRole('button', { name: 'Consultar despesas' }));
    await within(document.body).findByText(descricao);

    if (indireto) {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
      window.history.pushState(null, '', '#carteira');
      window.dispatchEvent(new PopStateEvent('popstate'));
      Object.defineProperty(document, 'hidden', { configurable: true, value: false });
      document.dispatchEvent(new Event('visibilitychange'));
    } else voltarParaAba();
    await vi.waitFor(() => expect(sondagens).toBe(2));
    const protegida = document.getElementById('patients-view');
    expect(protegida?.hidden).toBe(true);
    expect(listas).toBe(1);
    if (perfil === 'financeiro' && !indireto) {
      novaAudiencia.resolve(new Response(null, { status: 503 }));
      await within(document.body).findByText('Não foi possível confirmar o acesso ao Financeiro.');
      expect(protegida?.hidden).toBe(true);
      expect(listas).toBe(1);
      fireEvent.click(within(document.body).getByRole('button', { name: 'Tentar novamente' }));
    } else novaAudiencia.resolve(envelope({ permitida: true }));

    await vi.waitFor(() => expect(listas).toBe(2));
    expect(protegida?.hidden).toBe(true);
    novaLista.resolve(Response.json(criarErroPublico('sem_permissao', requestId), { status: 403 }));
    await vi.waitFor(() => expect(protegida?.hidden).toBe(false));
    expect(protegida?.textContent).not.toContain(descricao);
    if (indireto) expect(window.location.hash).toContain('#administracao/financeiro');
    expect(
      await within(document.body).findByText('Sua conta não tem acesso ao financeiro.'),
    ).toBeTruthy();
  },
);
