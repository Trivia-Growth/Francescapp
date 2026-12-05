// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { criarErroPublico } from '../packages/contracts/src/comum.js';
import { montarCascaParaTeste } from './teste-casca.js';

const idA = '10000000-0000-4000-8000-00000000000a';
const sessionId = '20000000-0000-4000-8000-000000000001';
const usuarioId = '30000000-0000-4000-8000-000000000001';
const envelope = (dados: unknown) => Response.json({ dados, request_id: idA });

afterEach(() => {
  Reflect.deleteProperty(document, 'hidden');
  Reflect.deleteProperty(document, 'visibilityState');
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
  window.history.replaceState(null, '', '/');
});

/** A volta à aba deve revalidar o vínculo antes de expor o rascunho. */
it('descarta rascunho familiar quando o perfil muda durante revalidação', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'familiar');
  sessionStorage.setItem('fluxo-familiar', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-familiar', sessionId);
  let consultasPaciente = 0;
  let consultasSessao = 0;
  let consultasDiario = 0;
  vi.stubGlobal('fetch', async (entrada: URL | string) => {
    const url = typeof entrada === 'string' ? new URL(entrada, window.location.origin) : entrada;
    if (url.pathname === '/api/familiar/sessao') {
      consultasSessao += 1;
      return envelope({
        session_id: sessionId,
        usuario: {
          id: usuarioId,
          perfil: consultasSessao === 1 ? 'familia' : 'profissional',
          ativo: true,
          versao: 1,
        },
        capacidades: [],
      });
    }
    if (url.pathname === '/api/familiar/pacientes')
      return envelope({
        itens: [{ id: idA, nome: 'Paciente Vinculado', nome_preferencia: null, versao: 1 }],
        proximo_cursor: null,
      });
    if (url.pathname === `/api/familiar/pacientes/${idA}`) {
      consultasPaciente += 1;
      return envelope({ id: idA, nome: 'Paciente Vinculado', nome_preferencia: null, versao: 1 });
    }
    if (url.pathname === `/api/pacientes/${idA}/diario`) {
      consultasDiario += 1;
      return envelope([]);
    }
    throw new Error(`Rota inesperada: ${url.pathname}`);
  });
  window.history.replaceState(null, '', `/#paciente/${idA}/diario`);
  await montarCascaParaTeste();
  await vi.waitFor(() => expect(consultasDiario).toBe(1));
  await vi.waitFor(() => expect(document.querySelector('textarea')).not.toBeNull());
  await new Promise((resolve) => setTimeout(resolve, 0));
  const texto = document.querySelector('textarea') as HTMLTextAreaElement;
  texto.value = 'Rascunho familiar fictício';
  texto.dispatchEvent(new Event('input', { bubbles: true }));
  Object.defineProperty(document, 'hidden', { configurable: true, value: true });
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
  document.dispatchEvent(new Event('visibilitychange'));
  Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.waitFor(() => expect(texto.isConnected).toBe(false));
  expect(document.body.textContent).not.toContain('Rascunho familiar fictício');
  Reflect.deleteProperty(document, 'hidden');
  Reflect.deleteProperty(document, 'visibilityState');
});

it('mantém o rascunho familiar oculto sob 503 do vínculo, recupera no retry e descarta na revogação', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'familiar');
  sessionStorage.setItem('fluxo-familiar', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-familiar', sessionId);
  const outroId = '10000000-0000-4000-8000-00000000000b';
  const pessoa = { id: idA, nome: 'Pessoa vinculada', nome_preferencia: null, versao: 1 };
  const outra = { ...pessoa, id: outroId, nome: 'Outro vínculo familiar' };
  let statusVinculo = 200;
  let recusaConfirmada = false;
  let statusDiario = 200;
  let consultasSessao = 0;
  vi.stubGlobal('fetch', async (entrada: URL | string) => {
    const caminho = new URL(entrada, location.origin).pathname;
    if (caminho === '/api/familiar/sessao') {
      consultasSessao++;
      return envelope({
        session_id: sessionId,
        usuario: { id: usuarioId, perfil: 'familia', ativo: true, versao: 1 },
        capacidades: [],
      });
    }
    if (caminho === '/api/familiar/pacientes')
      return envelope({
        itens: recusaConfirmada ? [outra] : [pessoa, outra],
        proximo_cursor: null,
      });
    if (caminho === `/api/familiar/pacientes/${idA}`) {
      if (recusaConfirmada)
        return Response.json(criarErroPublico('sem_permissao', idA), { status: 403 });
      return statusVinculo === 200
        ? envelope(pessoa)
        : new Response(null, { status: statusVinculo });
    }
    if (caminho === `/api/pacientes/${idA}/diario`)
      return statusDiario === 200 ? envelope([]) : new Response(null, { status: statusDiario });
    throw new Error(`Rota inesperada: ${caminho}`);
  });
  window.history.replaceState(null, '', `/#paciente/${idA}/diario`);
  await montarCascaParaTeste();
  const campo = () => document.querySelector<HTMLTextAreaElement>('textarea');
  await vi.waitFor(() => expect(campo()).not.toBeNull());
  const rascunho = campo();
  if (!rascunho) throw new Error('Rascunho indisponível');
  rascunho.value = 'Relato ainda em rascunho';
  rascunho.dispatchEvent(new Event('input', { bubbles: true }));
  const aba = (oculta: boolean) => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: oculta });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: oculta ? 'hidden' : 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));
  };
  const pacienteView = () => document.getElementById('patients-view');
  statusVinculo = statusDiario = 503;
  aba(true);
  aba(false);
  await vi.waitFor(() =>
    expect(document.getElementById('revalidacao-status')?.textContent).toContain(
      'confirmar o acesso ao caso',
    ),
  );
  expect(pacienteView()?.hidden).toBe(true);
  expect(document.getElementById('login-view')?.hidden).toBe(true);
  expect(campo()).toBe(rascunho);
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);

  statusVinculo = 200;
  const antes = consultasSessao;
  expect(document.activeElement?.textContent).toBe('Tentar novamente');
  (document.activeElement as HTMLButtonElement).click();
  await vi.waitFor(() => expect(pacienteView()?.hidden).toBe(false));
  expect(consultasSessao).toBe(antes + 1);
  expect(campo()).toBe(rascunho);
  expect(campo()?.value).toBe('Relato ainda em rascunho');

  statusVinculo = 403;
  aba(true);
  aba(false);
  await vi.waitFor(() => expect(document.activeElement?.textContent).toBe('Tentar novamente'));
  expect(pacienteView()?.hidden).toBe(true);
  expect(campo()).toBe(rascunho);

  recusaConfirmada = true;
  (document.activeElement as HTMLButtonElement).click();
  await vi.waitFor(() => expect(pacienteView()?.hidden).toBe(false));
  await vi.waitFor(() =>
    expect(document.getElementById('patients-body')?.textContent).toContain(outra.nome),
  );
  expect(window.location.hash).toBe('#carteira');
  expect(document.getElementById('login-view')?.hidden).toBe(true);
  expect(rascunho.isConnected).toBe(false);
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
});
