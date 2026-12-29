// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { within } from '@testing-library/dom';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import type { ResumoCarteira } from '../packages/contracts/src/cadastro.js';
import { caminhosRevisaoPlano } from '../packages/contracts/src/revisao-plano.js';
import { caminhosRelatorioMensal } from '../packages/contracts/src/relatorio-mensal.js';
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

const resumoDaSemanaSeguinte: ResumoCarteira = {
  ...resumo,
  semana: { ...resumo.semana, inicio: '2026-12-07', fim_exclusivo: '2026-12-14' },
  cadastros_na_semana: 0,
};

const resumoComData = (dados: ResumoCarteira, utc: string) =>
  Response.json({ dados, request_id: id }, { headers: { Date: new Date(utc).toUTCString() } });

function preparar() {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessao);
  expect(document.hidden).toBe(false);
  onTestFinished(() => window.dispatchEvent(new Event('pagehide')));
}

function respostaDaJornada(caminho: string) {
  if (caminho === caminhosRevisaoPlano.lembretes || caminho === caminhosRelatorioMensal.lembretes)
    return envelope([]);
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
  // J4a: profissional sem caso sob responsabilidade (o painel "Meus casos" não aparece).
  if (caminho === '/api/meus-casos')
    return envelope({ motivos_disponiveis: false, revisao_disponivel: false, casos: [] });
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

it(
  'compartilha o resumo em voo entre Seu dia e a carteira e repete só o agregado',
  { timeout: 15000 },
  async () => {
    preparar();
    sessionStorage.setItem('perfil-sessao', `${sessao}|profissional`);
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
    expect(leiturasPaciente).toEqual([]);
    responderSessao?.(respostaDaJornada('/api/sessao'));
    const home = within(document.getElementById('home-view') as HTMLElement);
    const casos = within(document.getElementById('lista-view') as HTMLElement);
    await vi.waitFor(() => {
      expect(home.getByText('Carregando indicadores da carteira…')).toBeDefined();
      expect(responderResumo).toHaveLength(1);
    });
    expect(leiturasPaciente).toEqual([]);

    irPara('#carteira');
    await vi.waitFor(() =>
      expect(casos.getByRole('button', { name: 'Abrir ficha de Pessoa fictícia' })).toBeDefined(),
    );
    expect(responderResumo).toHaveLength(1);
    expect(leiturasPaciente.every((caminho) => caminho === '/api/pacientes')).toBe(true);
    responderResumo[0]?.(new Response(null, { status: 503 }));

    const region = within(casos.getByRole('region', { name: 'Casos disponíveis para sua conta' }));
    await vi.waitFor(() => expect(region.getByRole('alert')).toBeDefined());
    expect(casos.getByRole('button', { name: 'Abrir ficha de Pessoa fictícia' })).toBeDefined();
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
  },
);

it('mostra o resumo enquanto os recortes carregam e o atualiza sem repetir as listas', async () => {
  preparar();
  vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(new Date('2026-12-07T02:59:55Z'));
  const pedidosResumo: ((resposta: Response) => void)[] = [];
  const pedidosLista: { busca: string; responder: (resposta: Response) => void }[] = [];
  let responderAvisos: ((resposta: Response) => void) | undefined;
  vi.stubGlobal('fetch', async (url: URL) => {
    if (url.pathname === caminhoResumo)
      return new Promise<Response>((responder) => pedidosResumo.push(responder));
    if (url.pathname === '/api/avisos')
      return new Promise<Response>((responder) => {
        responderAvisos = responder;
      });
    if (url.pathname === '/api/pacientes')
      return new Promise<Response>((responder) =>
        pedidosLista.push({ busca: url.search, responder }),
      );
    return respostaDaJornada(url.pathname);
  });

  await montarCascaParaTeste();
  const home = within(document.getElementById('home-view') as HTMLElement);
  await vi.waitFor(() => {
    expect(pedidosResumo).toHaveLength(1);
    expect(responderAvisos).toBeDefined();
  });
  expect(pedidosLista).toEqual([]);
  pedidosResumo[0]?.(resumoComData(resumo, '2026-12-07T02:59:55Z'));
  await vi.waitFor(() => expect(home.getByText('42')).toBeDefined());
  expect(pedidosLista).toEqual([]);

  // A indisponibilidade dos avisos tem estado próprio e não impede as leituras restantes.
  responderAvisos?.(new Response(null, { status: 503 }));
  await vi.waitFor(() => expect(pedidosLista).toHaveLength(2));
  expect(
    pedidosLista.map(({ busca }) => new URLSearchParams(busca).get('filtro_pendencia')).sort(),
  ).toEqual(['abertas', null]);
  expect(home.getByText('42')).toBeDefined();
  expect(home.queryByRole('link', { name: /Pessoa fictícia/ })).toBeNull();
  for (const pedido of pedidosLista) pedido.responder(respostaDaJornada('/api/pacientes'));
  const fila = within(home.getByRole('region', { name: 'Casos que precisam de atenção' }));
  await vi.waitFor(() => expect(fila.getByRole('link', { name: /Pessoa fictícia/ })).toBeDefined());

  await vi.advanceTimersByTimeAsync(5_000);
  await vi.waitFor(() => expect(pedidosResumo).toHaveLength(2));
  expect(fila.getByRole('link', { name: /Pessoa fictícia/ })).toBeDefined();
  pedidosResumo[1]?.(
    resumoComData({ ...resumoDaSemanaSeguinte, total_casos: 43 }, '2026-12-07T03:00:01Z'),
  );
  await vi.waitFor(() => expect(home.getByText('43')).toBeDefined());
  expect(pedidosLista).toHaveLength(2);
});

it('agenda a nova semana pelo relógio local compatível quando a resposta vem sem Date', async () => {
  preparar();
  vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout'] });
  // Domingo ainda vigente em São Paulo, embora o dia UTC já seja segunda.
  vi.setSystemTime(new Date('2026-12-07T02:59:55Z'));
  let leituras = 0;
  vi.stubGlobal('fetch', async (url: URL) => {
    if (url.pathname === caminhoResumo) {
      leituras++;
      if (leituras === 1) return envelope(resumo);
      return envelope(resumoDaSemanaSeguinte);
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

it('reconsulta na segunda do aparelho e aceita o domingo do servidor sem Date', async () => {
  preparar();
  vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(new Date('2026-12-07T02:59:55Z'));
  const domingoNoServidor = Date.parse('2026-12-07T02:57:55Z');
  const viradaNoServidor = Date.parse('2026-12-07T03:00:00Z');
  const pedidos: string[] = [];
  vi.stubGlobal('fetch', async (url: URL) => {
    // Lembretes (J9 e J11) são painéis próprios, fora da sequência medida aqui.
    if (![caminhosRevisaoPlano.lembretes, caminhosRelatorioMensal.lembretes].includes(url.pathname))
      pedidos.push(url.pathname);
    if (url.pathname !== caminhoResumo) return respostaDaJornada(url.pathname);
    const segundaNoServidor = domingoNoServidor + performance.now() >= viradaNoServidor;
    return envelope(segundaNoServidor ? resumoDaSemanaSeguinte : resumo);
  });

  await montarCascaParaTeste('#carteira');
  const casos = within(document.getElementById('lista-view') as HTMLElement);
  await vi.waitFor(() => expect(casos.getByText('3')).toBeDefined());
  await vi.waitFor(() =>
    expect(casos.getByRole('button', { name: 'Abrir ficha de Pessoa fictícia' })).toBeDefined(),
  );
  const pedidosAntesDaVirada = [...pedidos];

  await vi.advanceTimersByTimeAsync(Date.parse('2026-12-07T03:00:00Z') - Date.now());
  expect(pedidos).toEqual([...pedidosAntesDaVirada, caminhoResumo]);
  expect(casos.getByText('3')).toBeDefined();
  expect(casos.queryByRole('alert')).toBeNull();

  await vi.advanceTimersByTimeAsync(299_000);
  expect(pedidos).toEqual([...pedidosAntesDaVirada, caminhoResumo]);
  await vi.advanceTimersByTimeAsync(1_000);
  await vi.waitFor(() => expect(casos.getByText('0')).toBeDefined());
  expect(casos.queryByText('3')).toBeNull();
  expect(pedidos).toEqual([...pedidosAntesDaVirada, caminhoResumo, caminhoResumo]);
});

it('reabre com a semana em cache após a estimativa e aceita o mesmo período no retry após 503', async () => {
  preparar();
  vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(new Date('2026-12-07T02:59:55Z'));
  const responderResumo: ((resposta: Response) => void)[] = [];
  let leiturasDaFila = 0;
  vi.stubGlobal('fetch', async (url: URL) => {
    if (url.pathname === '/api/pacientes' && url.searchParams.has('filtro_pendencia'))
      leiturasDaFila++;
    if (url.pathname !== caminhoResumo) return respostaDaJornada(url.pathname);
    return new Promise<Response>((resolver) => responderResumo.push(resolver));
  });

  await montarCascaParaTeste('#carteira');
  const casos = within(document.getElementById('lista-view') as HTMLElement);
  await vi.waitFor(() => expect(responderResumo).toHaveLength(1));
  responderResumo[0]?.(envelope(resumo));
  await vi.waitFor(() => expect(casos.getByText('3')).toBeDefined());
  irPara('#carteira/documentos');
  await vi.advanceTimersByTimeAsync(6_000);
  expect(responderResumo).toHaveLength(1);

  irPara('#carteira');
  await vi.waitFor(() => expect(responderResumo).toHaveLength(2));
  expect(casos.getByText('3')).toBeDefined();
  irPara('#home');
  const home = within(document.getElementById('home-view') as HTMLElement);
  expect(home.getByText('3')).toBeDefined();
  expect(responderResumo).toHaveLength(2);
  expect(leiturasDaFila).toBe(0);
  responderResumo[1]?.(new Response(null, { status: 503 }));
  await vi.waitFor(() =>
    expect(home.getByRole('alert').textContent).toBe(
      'Não foi possível consultar os indicadores da carteira.',
    ),
  );

  await vi.waitFor(() => expect(leiturasDaFila).toBe(1));
  await vi.advanceTimersByTimeAsync(15_000);
  expect(responderResumo).toHaveLength(2);
  home.getByRole('button', { name: 'Tentar novamente' }).click();
  await vi.waitFor(() => expect(responderResumo).toHaveLength(3));
  responderResumo[2]?.(envelope(resumo));
  await vi.waitFor(() => expect(home.getByText('3')).toBeDefined());
  expect(home.queryByRole('alert')).toBeNull();
});

it('reconcilia a semana sem Date e cancela a próxima verificação ao sair do painel', async () => {
  preparar();
  vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(new Date('2026-12-21T15:00:00Z'));
  const pedidos: string[] = [];
  let dados = resumo;
  vi.stubGlobal('fetch', async (url: URL) => {
    // Lembretes (J9 e J11) são painéis próprios, fora da sequência medida aqui.
    if (![caminhosRevisaoPlano.lembretes, caminhosRelatorioMensal.lembretes].includes(url.pathname))
      pedidos.push(url.pathname);
    return url.pathname === caminhoResumo ? envelope(dados) : respostaDaJornada(url.pathname);
  });

  await montarCascaParaTeste('#carteira');
  const casos = within(document.getElementById('lista-view') as HTMLElement);
  await vi.waitFor(() => expect(casos.getByText('3')).toBeDefined());
  await vi.waitFor(() =>
    expect(casos.getByRole('button', { name: 'Abrir ficha de Pessoa fictícia' })).toBeDefined(),
  );
  const pedidosIniciais = [...pedidos];

  await vi.advanceTimersByTimeAsync(299_000);
  expect(pedidos).toEqual(pedidosIniciais);
  await vi.advanceTimersByTimeAsync(1_000);
  expect(pedidos).toEqual([...pedidosIniciais, caminhoResumo]);
  expect(casos.getByText('3')).toBeDefined();

  dados = resumoDaSemanaSeguinte;
  await vi.advanceTimersByTimeAsync(300_000);
  await vi.waitFor(() => expect(casos.getByText('0')).toBeDefined());
  expect(pedidos).toEqual([...pedidosIniciais, caminhoResumo, caminhoResumo]);
  expect(casos.queryByText('3')).toBeNull();

  irPara('#carteira/documentos');
  expect(casos.queryByRole('region', { name: 'Casos disponíveis para sua conta' })).toBeNull();
  await vi.advanceTimersByTimeAsync(300_000);
  expect(pedidos).toEqual([...pedidosIniciais, caminhoResumo, caminhoResumo]);
});

it('interrompe a reconciliação automática sem Date após uma falha', async () => {
  preparar();
  vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(new Date('2026-12-21T15:00:00Z'));
  let leituras = 0;
  vi.stubGlobal('fetch', async (url: URL) => {
    if (url.pathname !== caminhoResumo) return respostaDaJornada(url.pathname);
    leituras++;
    return leituras === 1 ? envelope(resumo) : new Response(null, { status: 503 });
  });

  await montarCascaParaTeste('#carteira');
  const casos = within(document.getElementById('lista-view') as HTMLElement);
  await vi.waitFor(() => expect(casos.getByText('3')).toBeDefined());
  await vi.advanceTimersByTimeAsync(300_000);
  const painel = within(casos.getByRole('region', { name: 'Casos disponíveis para sua conta' }));
  await vi.waitFor(() => expect(painel.getByRole('alert')).toBeDefined());

  await vi.advanceTimersByTimeAsync(600_000);
  expect(leituras).toBe(2);
  expect(painel.getByRole('button', { name: 'Tentar novamente' })).toBeDefined();
});

it('renova o período pela segunda-feira do servidor com o relógio do aparelho defasado', async () => {
  preparar();
  vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(new Date('2026-12-21T03:00:03Z'));
  const pedidos: string[] = [];
  const responderResumo: ((resposta: Response) => void)[] = [];
  vi.stubGlobal('fetch', async (url: URL) => {
    // Lembretes (J9 e J11) são painéis próprios, fora da sequência medida aqui.
    if (![caminhosRevisaoPlano.lembretes, caminhosRelatorioMensal.lembretes].includes(url.pathname))
      pedidos.push(url.pathname);
    if (url.pathname === caminhoResumo)
      return new Promise<Response>((resolver) => responderResumo.push(resolver));
    return respostaDaJornada(url.pathname);
  });

  await montarCascaParaTeste('#carteira');
  const casos = within(document.getElementById('lista-view') as HTMLElement);
  await vi.waitFor(() => expect(responderResumo).toHaveLength(1));
  responderResumo[0]?.(resumoComData(resumo, '2026-12-07T02:59:55Z'));
  await vi.waitFor(() => expect(casos.getByText('3')).toBeDefined());
  const antesDaVirada = [...pedidos];

  vi.setSystemTime(new Date('2026-10-11T18:00:00Z'));
  await vi.advanceTimersByTimeAsync(3_000);
  expect(pedidos).toEqual(antesDaVirada);
  expect(casos.getByText('3')).toBeDefined();

  await vi.advanceTimersByTimeAsync(2_000);
  await vi.waitFor(() => expect(responderResumo).toHaveLength(2));
  expect(casos.queryByText('3')).toBeNull();
  expect(casos.getByRole('button', { name: 'Abrir ficha de Pessoa fictícia' })).toBeDefined();
  responderResumo[1]?.(resumoComData(resumoDaSemanaSeguinte, '2026-12-07T03:00:00Z'));
  await vi.waitFor(() => expect(casos.getByText('0')).toBeDefined());
  await vi.advanceTimersByTimeAsync(300_000);
  expect(pedidos).toEqual([...antesDaVirada, caminhoResumo]);
});

it('cancela a revalidação em voo na virada e bloqueia o retorno da semana anterior', async () => {
  preparar();
  vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(new Date('2026-12-07T02:59:50Z'));
  const pedidos: { sinal: AbortSignal; responder: (resposta: Response) => void }[] = [];
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    if (url.pathname !== caminhoResumo) return respostaDaJornada(url.pathname);
    const sinal = init.signal;
    if (!sinal) throw new Error('Sinal da leitura ausente');
    // Simula transporte que ainda entrega uma resposta mesmo após o cancelamento.
    return new Promise<Response>((responder) => pedidos.push({ sinal, responder }));
  });

  await montarCascaParaTeste('#carteira');
  const casos = within(document.getElementById('lista-view') as HTMLElement);
  await vi.waitFor(() => expect(pedidos).toHaveLength(1));
  pedidos[0]?.responder(resumoComData(resumo, '2026-12-07T02:59:50Z'));
  await vi.waitFor(() => expect(casos.getByText('3')).toBeDefined());

  irPara('#home');
  const home = within(document.getElementById('home-view') as HTMLElement);
  await vi.waitFor(() => expect(pedidos).toHaveLength(2));
  expect(home.getByText('3')).toBeDefined();
  expect(pedidos[1]?.sinal.aborted).toBe(false);

  await vi.advanceTimersByTimeAsync(10_000);
  await vi.waitFor(() => expect(pedidos).toHaveLength(3));
  expect(pedidos[1]?.sinal.aborted).toBe(true);
  expect(home.queryByText('3')).toBeNull();
  pedidos[2]?.responder(resumoComData(resumo, '2026-12-07T02:59:59Z'));
  await vi.waitFor(() =>
    expect(home.getByRole('alert').textContent).toBe(
      'Não foi possível consultar os indicadores da carteira.',
    ),
  );
  expect(home.queryByText('3')).toBeNull();
  await vi.advanceTimersByTimeAsync(1_000);
  expect(pedidos).toHaveLength(3);

  home.getByRole('button', { name: 'Tentar novamente' }).click();
  await vi.waitFor(() => expect(pedidos).toHaveLength(4));
  pedidos[3]?.responder(resumoComData(resumoDaSemanaSeguinte, '2026-12-07T03:00:01Z'));
  await vi.waitFor(() => expect(home.getByText('0')).toBeDefined());

  pedidos[1]?.responder(resumoComData({ ...resumo, total_casos: 999 }, '2026-12-07T02:59:59Z'));
  await vi.advanceTimersByTimeAsync(1_000);
  expect(home.getByText('0')).toBeDefined();
  expect(home.queryByText('999')).toBeNull();
  expect(pedidos).toHaveLength(4);
});
