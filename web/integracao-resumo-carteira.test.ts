// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { within } from '@testing-library/dom';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import type { ResumoCarteira } from '../packages/contracts/src/cadastro.js';
import { montarCascaParaTeste } from './teste-casca.js';

const id = '10000000-0000-4000-8000-000000000001';
const sessao = '20000000-0000-4000-8000-000000000001';
const envelope = (dados: unknown) => Response.json({ dados, request_id: id });
const caminhoResumo = '/api/pacientes/resumo';

const resumo: ResumoCarteira = {
  escopo: 'carteira_autorizada',
  total_casos: 42,
  casos_com_pendencia_aberta: 6,
  cadastros_na_semana: 3,
  semana: { inicio: '2026-11-30', fim_exclusivo: '2026-12-07', fuso: 'America/Sao_Paulo' },
  casos_aguardando_retorno: 2,
  casos_ativos: null,
  distribuicao_por_situacao: null,
};

function preparar() {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessao);
  expect(document.hidden).toBe(false);
  onTestFinished(() => window.dispatchEvent(new Event('pagehide')));
}

function respostaDaJornada(caminho: string) {
  if (caminho === '/api/sessao')
    return envelope({
      session_id: sessao,
      usuario: { id, perfil: 'profissional', ativo: true, versao: 1 },
      capacidades: [],
    });
  if (caminho === '/api/pacientes')
    return envelope({
      itens: [{ id, nome: 'Pessoa fictícia', nome_preferencia: null, versao: 1 }],
      proximo_cursor: 'outra-pagina',
    });
  return new Response(null, { status: 503 });
}

function irPara(rota: string) {
  window.history.pushState(null, '', rota);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
  sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});

it('compartilha o resumo em voo, publica fila e lista enquanto espera e repete só o agregado', async () => {
  preparar();
  // A semana dos indicadores vem do servidor mesmo com a data do aparelho adiantada.
  vi.setSystemTime(new Date('2026-12-09T15:00:00Z'));
  const responderResumo: ((resposta: Response) => void)[] = [];
  const leiturasPaciente: string[] = [];
  const sinaisResumo: AbortSignal[] = [];
  let responderSessao: ((resposta: Response) => void) | undefined;
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    if (url.pathname === caminhoResumo) {
      if (!init.signal) throw new Error('Sinal da leitura ausente');
      sinaisResumo.push(init.signal);
      expect(init.method).toBe('GET');
      expect(new Headers(init.headers).get('x-sessao')).toBe(sessao);
      expect(url.search).toBe('');
      return new Promise<Response>((resolver) => responderResumo.push(resolver));
    }
    if (url.pathname.startsWith('/api/pacientes')) leiturasPaciente.push(url.pathname);
    if (url.pathname === '/api/sessao')
      return new Promise<Response>((resolver) => {
        responderSessao = resolver;
      });
    return respostaDaJornada(url.pathname);
  });

  await montarCascaParaTeste();
  await vi.waitFor(() => expect(responderSessao).toBeDefined());
  expect(responderResumo).toHaveLength(0);
  responderSessao?.(respostaDaJornada('/api/sessao'));
  const home = within(document.getElementById('home-view') as HTMLElement);
  const casos = within(document.getElementById('lista-view') as HTMLElement);
  await vi.waitFor(() => expect(home.getByRole('link', { name: /Pessoa fictícia/ })).toBeDefined());
  expect(home.getByText('Carregando indicadores da carteira…')).toBeDefined();
  expect(responderResumo).toHaveLength(1);

  irPara('#carteira');
  await vi.waitFor(() =>
    expect(casos.getByRole('button', { name: /Pessoa fictícia/ })).toBeDefined(),
  );
  expect(responderResumo).toHaveLength(1);
  expect(leiturasPaciente.every((caminho) => caminho === '/api/pacientes')).toBe(true);
  responderResumo[0]?.(new Response(null, { status: 503 }));

  const region = within(casos.getByRole('region', { name: 'Carteira autorizada' }));
  await vi.waitFor(() => expect(region.getByRole('alert')).toBeDefined());
  expect(casos.getByRole('button', { name: /Pessoa fictícia/ })).toBeDefined();
  const antesDaTentativa = leiturasPaciente.length;
  region.getByRole('button', { name: 'Tentar novamente' }).click();
  await vi.waitFor(() => expect(responderResumo).toHaveLength(2));
  responderResumo[1]?.(envelope(resumo));
  await vi.waitFor(() => expect(region.getByText('42')).toBeDefined());
  expect(leiturasPaciente).toHaveLength(antesDaTentativa);

  irPara('#carteira/documentos');
  await vi.waitFor(() => expect(document.querySelector('.francescato-resumo')).toBeNull());
  expect(responderResumo).toHaveLength(2);

  irPara('#carteira');
  await vi.waitFor(() => expect(responderResumo).toHaveLength(3));
  irPara('#carteira/documentos');
  await vi.waitFor(() => expect(sinaisResumo[2]?.aborted).toBe(true));
  responderResumo[2]?.(envelope({ ...resumo, total_casos: 999 }));
  irPara('#carteira');
  await vi.waitFor(() => expect(responderResumo).toHaveLength(4));
  expect(casos.queryByText('999')).toBeNull();
  responderResumo[3]?.(envelope({ ...resumo, total_casos: 43 }));
  await vi.waitFor(() => expect(casos.getByText('43')).toBeDefined());
});

it('reconsulta o agregado no início da nova semana civil de São Paulo', async () => {
  preparar();
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  // Domingo ainda vigente em São Paulo, embora o dia UTC já seja segunda.
  vi.setSystemTime(new Date('2026-12-07T02:59:55Z'));
  let leituras = 0;
  vi.stubGlobal('fetch', async (url: URL) => {
    if (url.pathname === caminhoResumo) {
      leituras++;
      if (leituras === 1) return envelope(resumo);
      return envelope({
        ...resumo,
        semana: { ...resumo.semana, inicio: '2026-12-07', fim_exclusivo: '2026-12-14' },
        cadastros_na_semana: 0,
      });
    }
    return respostaDaJornada(url.pathname);
  });

  await montarCascaParaTeste('#carteira');
  const casos = within(document.getElementById('lista-view') as HTMLElement);
  await vi.waitFor(() => expect(casos.getByText('42')).toBeDefined());
  expect(leituras).toBe(1);
  expect(casos.getByText('3')).toBeDefined();

  await vi.advanceTimersByTimeAsync(new Date('2026-12-07T03:00:00Z').getTime() - Date.now());
  await vi.waitFor(() => expect(casos.getByText('0')).toBeDefined());
  expect(leituras).toBe(2);
  expect(casos.queryByText('3')).toBeNull();
});
