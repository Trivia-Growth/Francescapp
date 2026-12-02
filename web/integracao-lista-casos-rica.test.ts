// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { within } from '@testing-library/dom';
import { createElement } from 'react';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import {
  caminhosEtapasCaso,
  type distribuicaoEtapasCasoSchema,
  etapaCasoSchema,
} from '../packages/contracts/src/etapas-caso.js';
import type { ItemListaCasos } from '../packages/contracts/src/lista-casos.js';
import type { ConsultaListaCasos } from './api.js';
import type { PropsListaPacientes } from './telas/lista-pacientes.js';
import { montarCascaParaTeste } from './teste-casca.js';

type PropsRicas = PropsListaPacientes & {
  casosRicos?: readonly ItemListaCasos[];
  distribuicaoEtapas?:
    | { estado: 'carregando' | 'indisponivel' | 'negada' }
    | { estado: 'pronta'; dados: ReturnType<typeof distribuicaoEtapasCasoSchema.parse> }
    | { estado: 'erro'; aoTentarNovamente: () => void };

  buscaAplicada?: string;
  aoAplicarBusca?: (texto: string) => void;
  aoFiltrarRicos?: (filtros: NonNullable<ConsultaListaCasos['filtros']>) => void;
};

// Exercita a montagem real, observando o contrato com o componente para que a
// prova do consumidor também rode sobre a base visual compatível.
const interfaceLista = vi.hoisted(() => ({ atual: undefined as PropsRicas | undefined }));
vi.mock('./telas/lista-pacientes.js', async (importOriginal) => {
  const telas = await importOriginal<typeof import('./telas/lista-pacientes.js')>();
  return {
    ...telas,
    TelaListaPacientes: (props: PropsRicas) => {
      interfaceLista.atual = props;
      return createElement(telas.TelaListaPacientes, props);
    },
  };
});

const id = '10000000-0000-4000-8000-000000000001';
const sessionId = '20000000-0000-4000-8000-000000000001';
const envelope = (dados: unknown) => Response.json({ dados, request_id: id });
const rotaRica = '/api/pacientes/casos';
const rotaBasica = '/api/pacientes';
const rotaEtapas = caminhosEtapasCaso.distribuicao;
const distribuicao = {
  total: 11,
  sem_etapa: 1,
  etapas: etapaCasoSchema.options.map((etapa) => ({ etapa, quantidade: 2 })),
};
const pessoa = (nome: string) => ({ id, nome, nome_preferencia: null, versao: 1 });
const paginaRica = (nome: string, cursor: string | null = null) =>
  envelope({
    itens: [{ ...pessoa(nome), codigo: 'CASO-0123', etapa: null }],
    proximo_cursor: cursor,
  });
const paginaBasica = (nome: string) => envelope({ itens: [pessoa(nome)], proximo_cursor: null });

type Pedido = {
  url: URL;
  init: RequestInit;
  responder: (resposta: Response) => void;
};

async function montar({
  flag = true,
  rota = '#carteira',
  perfil = 'profissional',
  integral = false,
}: {
  flag?: boolean;
  rota?: string;
  perfil?: 'profissional' | 'familia' | 'administrador';
  integral?: boolean;
} = {}) {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  vi.stubEnv('VITE_FFCM_LISTA_CASOS_RICA', flag ? 'true' : '');
  const modo = perfil === 'familia' ? 'familiar' : 'tecnica';
  sessionStorage.setItem('modo-acesso', modo);
  sessionStorage.setItem(
    `fluxo-${modo === 'tecnica' ? 'tecnico' : modo}`,
    'AAAAAAAAAAAAAAAAAAAAAA',
  );
  sessionStorage.setItem(`sessao-${modo}`, sessionId);
  window.history.replaceState(null, '', rota);
  const pedidos: Pedido[] = [];
  const trafego: string[] = [];
  vi.stubGlobal('fetch', (url: URL, init: RequestInit) => {
    trafego.push(url.pathname);
    if (url.pathname === '/api/sessao' || url.pathname === '/api/familiar/sessao')
      return Promise.resolve(
        envelope({
          session_id: sessionId,
          usuario: { id, perfil, ativo: true, versao: 1 },
          capacidades: integral ? ['consultar_carteira_integral'] : [],
        }),
      );
    if (url.pathname === `/api/pacientes/${id}/vinculo`)
      return Promise.resolve(envelope({ paciente_id: id }));
    if ([rotaBasica, rotaRica, rotaEtapas, '/api/familiar/pacientes'].includes(url.pathname))
      return new Promise<Response>((responder) => pedidos.push({ url, init, responder }));
    return Promise.resolve(new Response(null, { status: 503 }));
  });
  onTestFinished(() => window.dispatchEvent(new Event('pagehide')));
  await montarCascaParaTeste();
  const de = (rota: string) => pedidos.filter(({ url }) => url.pathname === rota);
  const pedido = (rota: string, n = 1) =>
    vi.waitFor(() => {
      const encontrado = de(rota)[n - 1];
      if (!encontrado) throw new Error(`Pedido ${n} ausente em ${rota}`);
      return encontrado;
    });
  return { de, pedido, trafego };
}

function irPara(hash: string) {
  window.history.pushState(null, '', hash);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

function props(): PropsRicas {
  if (!interfaceLista.atual) throw new Error('Carteira não montada.');
  return interfaceLista.atual;
}

function corpo(pedido: Pedido): ConsultaListaCasos {
  expect(pedido.init.method).toBe('POST');
  expect(pedido.init.cache).toBe('no-store');
  expect(new Headers(pedido.init.headers).get('x-sessao')).toBe(sessionId);
  expect(new Headers(pedido.init.headers).get('x-chave-idempotencia')).toBeNull();
  expect(pedido.url.search).toBe('');
  if (typeof pedido.init.body !== 'string') throw new Error('Consulta sem corpo JSON.');
  return JSON.parse(pedido.init.body) as ConsultaListaCasos;
}

afterEach(() => {
  interfaceLista.atual = undefined;
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
  sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});

it('consulta só na Carteira aberta e separa rascunho, termo aplicado, filtro operacional e cursor', async () => {
  const leitura = await montar({ rota: '#home' });
  await leitura.pedido(rotaBasica, 2);
  const atalho = document.querySelector<HTMLAnchorElement>('#casca-lateral a[href="#carteira"]');
  atalho?.focus();
  expect(leitura.de(rotaRica)).toHaveLength(0);

  irPara('#carteira');
  const primeira = await leitura.pedido(rotaRica);
  expect(corpo(primeira)).toMatchObject({ limite: 20 });
  expect(props().casosRicos).toEqual([]);
  primeira.responder(paginaRica('Pessoa inicial', 'cursor-inicial'));
  await vi.waitFor(() => expect(props().casosRicos?.[0]?.codigo).toBe('CASO-0123'));
  expect(props().pacientes).toBe(props().casosRicos);

  props().paginacao?.aoProxima?.();
  const antiga = await leitura.pedido(rotaRica, 2);
  expect(corpo(antiga).cursor).toBe('cursor-inicial');
  props().aoBuscar?.('  Pessoa de prova  ');
  expect(props().busca).toBe('  Pessoa de prova  ');
  expect(props().buscaAplicada).toBe('');
  expect(leitura.de(rotaRica)).toHaveLength(2);
  expect(leitura.de(rotaEtapas)).toHaveLength(0);
  props().aoAplicarBusca?.('  Pessoa de prova  ');
  const busca = await leitura.pedido(rotaRica, 3);
  expect(antiga.init.signal?.aborted).toBe(true);
  expect(props().paginacao?.pagina).toBe(1);
  expect(corpo(busca)).toMatchObject({ busca: 'Pessoa de prova' });
  expect(corpo(busca).cursor).toBeUndefined();
  expect(window.location.hash).toBe('#carteira');

  props().aoFiltrarRicos?.({ motivo: 'atencao_operacional', pendencia: 'abertas' });
  const filtrada = await leitura.pedido(rotaRica, 4);
  expect(busca.init.signal?.aborted).toBe(true);
  expect(corpo(filtrada)).toMatchObject({
    busca: 'Pessoa de prova',
    filtros: { motivo: 'atencao_operacional', pendencia: 'abertas' },
  });
  expect(corpo(filtrada).cursor).toBeUndefined();
  antiga.responder(paginaRica('Cursor antigo'));
  busca.responder(paginaRica('Busca antiga'));
  expect(props().pacientes).toEqual([]);
  filtrada.responder(paginaRica('Resultado autorizado', 'cursor-filtrado'));
  await vi.waitFor(() => expect(props().pacientes[0]?.nome).toBe('Resultado autorizado'));

  irPara('#carteira/documentos');
  const seletor = await leitura.pedido(rotaBasica, 3);
  expect(seletor.init.method).toBe('GET');
  expect(seletor.url.searchParams.has('cursor')).toBe(false);
  expect(props().casosRicos).toBeUndefined();
  seletor.responder(paginaBasica('Pessoa do seletor'));
  irPara('#carteira');
  const volta = await leitura.pedido(rotaRica, 5);
  expect(corpo(volta)).toEqual(corpo(filtrada));
  expect(props().casosRicos?.[0]?.nome).toBe('Resultado autorizado');
  expect(leitura.trafego.filter((caminho) => caminho.startsWith('/api/pacientes/'))).toEqual(
    expect.arrayContaining([rotaRica, '/api/pacientes/resumo']),
  );
  expect(
    leitura.trafego.every(
      (c) => !c.startsWith('/api/pacientes/') || [rotaRica, '/api/pacientes/resumo'].includes(c),
    ),
  ).toBe(true);
});

it('reconfirma a Ficha pelo vínculo sem consumir a página auditada', async () => {
  const leitura = await montar();
  (await leitura.pedido(rotaRica)).responder(paginaRica('Pessoa fictícia'));
  await vi.waitFor(() => expect(props().casosRicos?.[0]?.nome).toBe('Pessoa fictícia'));
  const linha = within(document.getElementById('lista-view') as HTMLElement).getByRole('button', {
    name: /Abrir ficha de Pessoa fictícia/,
  });
  linha.click();
  expect(window.location.hash).toContain('#paciente/');
  const oculto = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  document.dispatchEvent(new Event('visibilitychange'));
  oculto.mockReturnValue(false);
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.waitFor(() => {
    expect(leitura.trafego).toContain(`/api/pacientes/${id}/vinculo`);
    expect(document.getElementById('revalidacao-status')?.hidden).toBe(true);
  });
  expect(leitura.de(rotaRica)).toHaveLength(1);
  expect(leitura.de(rotaBasica)).toHaveLength(0);
  expect(window.location.hash).toContain('#paciente/');
});

it('só usa o modo básico com o opt-in desligado e mantém a busca na página', async () => {
  const leitura = await montar({ flag: false });
  (await leitura.pedido(rotaBasica)).responder(paginaBasica('Pessoa compatível'));
  await vi.waitFor(() => expect(props().pacientes[0]?.nome).toBe('Pessoa compatível'));
  expect(props().aoAplicarBusca).toBeUndefined();
  const lista = within(document.getElementById('lista-view') as HTMLElement);
  props().aoBuscar?.('Ausente');
  expect(lista.getByText('Nenhuma correspondência nesta página.')).toBeDefined();
  expect(leitura.de(rotaBasica)).toHaveLength(1);
  expect(leitura.de(rotaRica)).toHaveLength(0);
});

it('usa a carteira familiar mesmo quando o opt-in está ligado', async () => {
  const leitura = await montar({ perfil: 'familia' });
  (await leitura.pedido('/api/familiar/pacientes')).responder(paginaBasica('Pessoa da família'));
  expect(leitura.de(rotaBasica)).toHaveLength(0);
  expect(leitura.de(rotaRica)).toHaveLength(0);
  expect(leitura.de(rotaEtapas)).toHaveLength(0);
});

it.each([401, 403, 404, 503])('classifica HTTP %i na checagem da lista rica', async (status) => {
  const leitura = await montar();
  (await leitura.pedido(rotaRica)).responder(paginaRica('Projeção anterior', 'cursor-rico'));
  await vi.waitFor(() => expect(props().pacientes[0]?.nome).toBe('Projeção anterior'));
  irPara('#regras');
  irPara('#carteira');
  const releitura = await leitura.pedido(rotaRica, 2);
  expect(props().pacientes[0]?.nome).toBe('Projeção anterior');
  releitura.responder(new Response(null, { status }));
  if (status === 404) {
    const fallback = await leitura.pedido(rotaBasica);
    expect(fallback.url.searchParams.has('cursor')).toBe(false);
    expect(props().casosRicos).toBeUndefined();
    expect(props().pacientes).toEqual([]);
    fallback.responder(paginaBasica('Modo compatível'));
    await vi.waitFor(() => expect(props().pacientes[0]?.nome).toBe('Modo compatível'));
    return;
  }
  if (status === 401) {
    await vi.waitFor(() => expect(document.getElementById('login-view')?.hidden).toBe(false));
  } else {
    await vi.waitFor(() => expect(props().erro).toBeDefined());
    if (status === 403) expect(props().pacientes).toEqual([]);
    else {
      expect(props().casosRicos?.[0]?.nome).toBe('Projeção anterior');
      props().aoTentarNovamente?.();
      const retry = await leitura.pedido(rotaRica, 3);
      expect(corpo(retry)).toEqual(corpo(releitura));
      expect(props().casosRicos?.[0]?.nome).toBe('Projeção anterior');
      retry.responder(paginaRica('Resultado atualizado'));
      await vi.waitFor(() => expect(props().pacientes[0]?.nome).toBe('Resultado atualizado'));
    }
  }
  expect(leitura.de(rotaBasica)).toHaveLength(0);
});

it('consulta uma distribuição integral independente da tabela e repete somente o agregado', async () => {
  const leitura = await montar({ perfil: 'administrador', integral: true, rota: '#home' });
  await leitura.pedido(rotaBasica, 2);
  expect(leitura.de(rotaEtapas)).toHaveLength(0);
  irPara('#carteira');
  const pagina = await leitura.pedido(rotaRica);
  expect(leitura.de(rotaEtapas)).toHaveLength(0);
  pagina.responder(paginaRica('Pessoa da carteira', 'cursor'));
  const painel = await leitura.pedido(rotaEtapas);
  expect(painel.init.method).toBe('GET');
  expect(painel.url.search).toBe('');
  expect(painel.init.body).toBeUndefined();
  expect(props().distribuicaoEtapas?.estado).toBe('carregando');
  expect(props().casosRicos?.[0]?.nome).toBe('Pessoa da carteira');

  props().paginacao?.aoProxima?.();
  (await leitura.pedido(rotaRica, 2)).responder(paginaRica('Pessoa da segunda página'));
  await vi.waitFor(() => expect(props().casosRicos?.[0]?.nome).toBe('Pessoa da segunda página'));
  expect(leitura.de(rotaEtapas)).toHaveLength(1);
  expect(painel.init.signal?.aborted).toBe(false);
  painel.responder(new Response(null, { status: 503 }));
  const erro = await vi.waitFor(() => {
    const leitura = props().distribuicaoEtapas;
    if (leitura?.estado !== 'erro') throw new Error('Retry ausente para o painel.');
    return leitura;
  });
  expect(props().pacientes[0]?.nome).toBe('Pessoa da segunda página');
  erro.aoTentarNovamente();
  (await leitura.pedido(rotaEtapas, 2)).responder(envelope(distribuicao));
  await vi.waitFor(() =>
    expect(props().distribuicaoEtapas).toEqual({ estado: 'pronta', dados: distribuicao }),
  );
  expect(leitura.de(rotaRica)).toHaveLength(2);
});

it.each([401, 403, 404])(
  'descarta o painel em memória quando a releitura retorna %i',
  async (status) => {
    const leitura = await montar({ perfil: 'administrador', integral: true });
    (await leitura.pedido(rotaRica)).responder(paginaRica('Pessoa autorizada'));
    (await leitura.pedido(rotaEtapas)).responder(envelope(distribuicao));
    await vi.waitFor(() => expect(props().distribuicaoEtapas?.estado).toBe('pronta'));
    irPara('#regras');
    irPara('#carteira');
    (await leitura.pedido(rotaRica, 2)).responder(paginaRica('Pessoa autorizada'));
    const releitura = await leitura.pedido(rotaEtapas, 2);
    expect(props().distribuicaoEtapas?.estado).toBe('pronta');
    releitura.responder(new Response(null, { status }));
    if (status === 401) {
      await vi.waitFor(() => expect(document.getElementById('login-view')?.hidden).toBe(false));
    } else {
      await vi.waitFor(() =>
        expect(props().distribuicaoEtapas).toEqual({
          estado: status === 403 ? 'negada' : 'indisponivel',
        }),
      );
      expect(props().casosRicos?.[0]?.nome).toBe('Pessoa autorizada');
      expect(leitura.de(rotaBasica)).toHaveLength(0);
    }
  },
);

it('não consulta o painel se a lista rica estiver fechada no servidor', async () => {
  const leitura = await montar({ perfil: 'administrador', integral: true });
  (await leitura.pedido(rotaRica)).responder(new Response(null, { status: 404 }));
  (await leitura.pedido(rotaBasica)).responder(paginaBasica('Pessoa autorizada'));
  await vi.waitFor(() => expect(props().pacientes[0]?.nome).toBe('Pessoa autorizada'));
  expect(props().distribuicaoEtapas).toBeUndefined();
  expect(leitura.de(rotaEtapas)).toHaveLength(0);
});

it('cancela a distribuição ao abrir um seletor e ignora a resposta abandonada', async () => {
  const leitura = await montar({ perfil: 'administrador', integral: true });
  (await leitura.pedido(rotaRica)).responder(paginaRica('Pessoa autorizada'));
  const anterior = await leitura.pedido(rotaEtapas);
  irPara('#carteira/documentos');
  (await leitura.pedido(rotaBasica)).responder(paginaBasica('Pessoa do seletor'));
  await vi.waitFor(() => expect(anterior.init.signal?.aborted).toBe(true));
  anterior.responder(envelope(distribuicao));
  expect(props().distribuicaoEtapas).toBeUndefined();

  irPara('#carteira');
  (await leitura.pedido(rotaRica, 2)).responder(paginaRica('Pessoa autorizada'));
  const atual = await leitura.pedido(rotaEtapas, 2);
  expect(props().distribuicaoEtapas).toEqual({ estado: 'carregando' });
  atual.responder(envelope(distribuicao));
  await vi.waitFor(() => expect(props().distribuicaoEtapas?.estado).toBe('pronta'));
});
