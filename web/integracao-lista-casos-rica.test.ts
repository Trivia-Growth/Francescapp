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
const interfaceLista = vi.hoisted(() => ({
  atual: undefined as PropsRicas | undefined,
  distribuicoesProntas: 0,
}));
vi.mock('./telas/lista-pacientes.js', async (importOriginal) => {
  const telas = await importOriginal<typeof import('./telas/lista-pacientes.js')>();
  return {
    ...telas,
    TelaListaPacientes: (props: PropsRicas) => {
      interfaceLista.atual = props;
      if (props.distribuicaoEtapas?.estado === 'pronta') interfaceLista.distribuicoesProntas++;
      return createElement(telas.TelaListaPacientes, props);
    },
  };
});

const id = '10000000-0000-4000-8000-000000000001';
const sessionId = '20000000-0000-4000-8000-000000000001';
const envelope = (dados: unknown) => Response.json({ dados, request_id: id });
const rotaRica = '/api/pacientes/casos';
const rotaBasica = '/api/pacientes';
const rotaEquipe = '/api/admin/concessoes-equipe';
const rotaEtapas = caminhosEtapasCaso.distribuicao;
const cm = '10000000-0000-4000-8000-000000000002';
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
  catalogo = false,
  tela,
}: {
  tela?: unknown;
  flag?: boolean;
  rota?: string;
  perfil?: 'profissional' | 'familia' | 'administrador';
  integral?: boolean;
  catalogo?: boolean;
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
    // bff-lista: sem `tela`, o interruptor está desligado (404) e a Lista usa as rotas atuais.
    if (url.pathname === '/api/telas/lista')
      return Promise.resolve(
        tela === 'recusa'
          ? Response.json(
              { erro: { codigo: 'sem_permissao', mensagem: 'x' }, request_id: id },
              { status: 403 },
            )
          : tela
            ? envelope(tela)
            : new Response(null, { status: 404 }),
      );
    if (url.pathname === '/api/sessao' || url.pathname === '/api/familiar/sessao')
      return Promise.resolve(
        envelope({
          session_id: sessionId,
          usuario: { id, perfil, ativo: true, versao: 1 },
          capacidades: [
            ...(integral ? ['consultar_carteira_integral'] : []),
            ...(catalogo ? ['administrar_concessoes'] : []),
          ],
        }),
      );
    if (url.pathname === `/api/pacientes/${id}/vinculo`)
      return Promise.resolve(envelope({ paciente_id: id }));
    if (url.pathname === '/api/operacao/indicadores')
      return Promise.resolve(
        envelope({
          data: '2026-12-04',
          casos: { total: 2, por_situacao: {}, sem_situacao: 2, por_etapa: null },
          turnos: { previstos_hoje: 0, em_andamento: 0, encerrados_hoje: 0, nao_encerrados: 0 },
          familia: { aguardando: 0, mais_antigo: null, respondidos_30d: 0, mediana_dias_30d: null },
          carteira: {
            casos_sem_responsavel: 1,
            sem_responsavel_em_atencao: 0,
            responsaveis: [
              {
                responsavel_id: cm,
                nome: 'CM fictício',
                casos: 1,
                em_atencao: 0,
                com_pendencia_vencida: 0,
              },
            ],
          },
        }),
      );
    if (
      [rotaBasica, rotaRica, rotaEtapas, rotaEquipe, '/api/familiar/pacientes'].includes(
        url.pathname,
      )
    )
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
  interfaceLista.distribuicoesProntas = 0;
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
  sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});

it('aplica o responsável da Central ao entrar na lista rica e conserva o recorte se ela faltar', async () => {
  const leitura = await montar({ rota: '#home', perfil: 'administrador', integral: true });
  const home = within(document.getElementById('home-view') as HTMLElement);
  const linha = await vi.waitFor(() => home.getByRole('button', { name: /CM fictício/ }));
  linha.click();
  const primeira = await leitura.pedido(rotaRica);
  expect(corpo(primeira)).toEqual({ limite: 20, filtros: { responsavel: cm } });
  primeira.responder(new Response(null, { status: 404 }));
  const basica = await vi.waitFor(() => {
    const pedido = leitura
      .de(rotaBasica)
      .find(({ url }) => url.searchParams.has('filtro_responsavel'));
    if (!pedido) throw new Error('A lista básica não recebeu o recorte.');
    return pedido;
  });
  expect(basica.url.searchParams.get('filtro_responsavel')).toBe(cm);
  basica.responder(paginaBasica('Pessoa acompanhada pelo CM'));
  const casos = within(document.getElementById('lista-view') as HTMLElement);
  await vi.waitFor(() =>
    expect(
      casos.getByRole('button', { name: 'Abrir ficha de Pessoa acompanhada pelo CM' }),
    ).toBeDefined(),
  );

  irPara('#home');
  const semResponsavel = await vi.waitFor(() =>
    home.getByRole('button', { name: /Sem responsável/ }),
  );
  semResponsavel.click();
  await vi.waitFor(() =>
    expect(leitura.de(rotaBasica).at(-1)?.url.searchParams.get('filtro_responsavel')).toBe(
      'nenhum',
    ),
  );
}, 10_000);

it('mantém o responsável escolhido na Central depois de abrir um atalho de acompanhamento', async () => {
  const leitura = await montar({
    rota: '#carteira/pendencias',
    perfil: 'administrador',
    integral: true,
  });
  const pendentes = await leitura.pedido(rotaRica);
  expect(corpo(pendentes).filtros).toEqual({ pendencia: 'abertas' });
  pendentes.responder(paginaBasica('Pessoa com pendência'));
  await vi.waitFor(() => expect(props().pacientes[0]?.nome).toBe('Pessoa com pendência'));
  irPara('#home');
  const home = within(document.getElementById('home-view') as HTMLElement);
  const linha = await vi.waitFor(() => home.getByRole('button', { name: /CM fictício/ }));
  linha.click();
  const pedido = await leitura.pedido(rotaRica, 2);
  expect(corpo(pedido).filtros).toEqual({ responsavel: cm });
  pedido.responder(paginaBasica('Pessoa do responsável'));
}, 10_000);

it('orienta a família sem vínculo na própria lista', async () => {
  const leitura = await montar({ perfil: 'familia' });
  (await leitura.pedido('/api/familiar/pacientes')).responder(
    envelope({ itens: [], proximo_cursor: null }),
  );
  const lista = within(document.getElementById('lista-view') as HTMLElement);
  await vi.waitFor(() =>
    expect(
      lista.getByText(
        'Se você esperava ver um acompanhamento, fale com a equipe pelo canal que já usa.',
      ),
    ).toBeDefined(),
  );
  expect(
    within(document.body).getByRole('heading', { name: 'Meu acompanhamento', level: 1 }),
  ).toBeDefined();
  expect(lista.getByRole('region', { name: 'Quem você acompanha' })).toBeDefined();
  expect(lista.getByRole('status').textContent).toBe('');
  expect(lista.getByRole('button', { name: 'Atualizar lista' })).toBeDefined();
});

it('publica a ação inconclusiva com a página autorizada e mantém o cursor sem outra leitura', async () => {
  const leitura = await montar();
  (await leitura.pedido(rotaRica)).responder(
    envelope({
      itens: [
        {
          ...pessoa('Pessoa fictícia'),
          codigo: 'CASO-0123',
          proxima_acao: null,
          proxima_acao_estado: 'indisponivel',
          etapa: 'monitoramento',
        },
      ],
      proximo_cursor: 'cursor-ficticio',
    }),
  );
  const casos = within(document.getElementById('lista-view') as HTMLElement);
  await vi.waitFor(() => expect(casos.getByText('Não foi possível confirmar')).toBeDefined());
  expect(casos.getByText('Monitoramento')).toBeDefined();
  expect(casos.getByRole('button', { name: /Abrir ficha de Pessoa fictícia/ })).toBeDefined();
  expect(casos.getByRole('button', { name: 'Próxima' }).getAttribute('aria-disabled')).toBe(
    'false',
  );
  expect(props().erro).toBeUndefined();
  expect(
    leitura.trafego
      .filter(
        (caminho) => caminho.startsWith('/api/pacientes') || caminho.startsWith('/api/agenda'),
      )
      .sort(),
  ).toEqual([rotaRica, '/api/pacientes/resumo'].sort());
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
  const casos = within(document.getElementById('lista-view') as HTMLElement);
  if (status === 404) casos.getByRole('searchbox').focus();
  releitura.responder(new Response(null, { status }));
  if (status === 404) {
    const fallback = await leitura.pedido(rotaBasica);
    expect(fallback.url.searchParams.has('cursor')).toBe(false);
    expect(props().casosRicos).toBeUndefined();
    expect(props().pacientes).toEqual([]);
    const buscaLocal = casos.getByRole('searchbox', { name: /Buscar pessoa acompanhada por nome/ });
    expect(document.activeElement).toBe(buscaLocal);
    fallback.responder(paginaBasica('Modo compatível'));
    await vi.waitFor(() => expect(props().pacientes[0]?.nome).toBe('Modo compatível'));
    expect(document.activeElement).toBe(buscaLocal);
    expect(leitura.de(rotaRica)).toHaveLength(2);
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

it('preserva o foco externo no fallback e respeita a navegação antes do GET básico terminar', async () => {
  const leitura = await montar();
  const rica = await leitura.pedido(rotaRica);
  const casos = within(document.getElementById('lista-view') as HTMLElement);
  (await casos.findByRole('searchbox')).focus();
  const conteudo = document.getElementById('conteudo');
  conteudo?.focus();
  expect(document.activeElement).toBe(conteudo);
  rica.responder(new Response(null, { status: 404 }));
  const basica = await leitura.pedido(rotaBasica);
  expect(document.activeElement).toBe(conteudo);

  irPara('#regras');
  const foco = document.activeElement;
  await vi.waitFor(() => expect(basica.init.signal?.aborted).toBe(true));
  basica.responder(paginaBasica('Resposta abandonada'));
  expect(window.location.hash).toBe('#regras');
  expect(document.activeElement).toBe(foco);
  expect(casos.queryByRole('searchbox')).toBeNull();
  expect(leitura.de(rotaRica)).toHaveLength(1);
});

it('consulta uma distribuição integral independente da tabela e repete somente o agregado', async () => {
  const leitura = await montar({ perfil: 'administrador', integral: true, rota: '#home' });
  // J3: a Home da Administradora é a Central, que não lê a página da carteira nem o painel.
  await vi.waitFor(() => expect(leitura.trafego).toContain('/api/operacao/atencao'));
  expect(leitura.de(rotaBasica)).toHaveLength(0);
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

      const renderizacoesProntas = interfaceLista.distribuicoesProntas;
      irPara('#regras');
      irPara('#carteira');
      (await leitura.pedido(rotaRica, 3)).responder(paginaRica('Pessoa autorizada'));
      const terceira = await leitura.pedido(rotaEtapas, 3);
      expect(interfaceLista.distribuicoesProntas).toBe(renderizacoesProntas);
      expect(props().distribuicaoEtapas).toEqual({ estado: 'carregando' });
      const painel = within(document.getElementById('lista-view') as HTMLElement).getByRole(
        'region',
        { name: 'Distribuição por etapa' },
      );
      expect(painel.textContent).not.toMatch(/11\s+casos no total/);
      terceira.responder(envelope(distribuicao));
      await vi.waitFor(() => expect(painel.textContent).toMatch(/11\s+casos no total/));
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

it.each([
  { flag: false, interacao: 'nenhuma' },
  { flag: true, interacao: 'nenhuma' },
  { flag: true, interacao: 'foco externo' },
  { flag: false, interacao: 'rolagem manual' },
  { flag: true, interacao: 'rolagem manual' },
  { flag: true, interacao: 'navegação' },
])('trata a linha retirada na releitura (%j)', async ({ flag, interacao }) => {
  const leitura = await montar({ flag });
  const rota = flag ? rotaRica : rotaBasica;
  const casos = within(document.getElementById('lista-view') as HTMLElement);
  (await leitura.pedido(rota)).responder(
    envelope({ itens: [pessoa('Pessoa da primeira página')], proximo_cursor: 'cursor-inicial' }),
  );
  await vi.waitFor(() => expect(props().paginacao?.aoProxima).toBeDefined());
  const filtro = { pendencia: 'abertas' } as const;
  (flag ? props().aoFiltrarRicos : props().aoFiltrar)?.(filtro);
  (await leitura.pedido(rota, 2)).responder(
    envelope({ itens: [pessoa('Pessoa da primeira página')], proximo_cursor: 'cursor-filtrado' }),
  );
  await vi.waitFor(() => expect(props().paginacao?.aoProxima).toBeDefined());
  props().paginacao?.aoProxima?.();
  (await leitura.pedido(rota, 3)).responder(paginaBasica('Pessoa retirada'));
  const nomeAbrir = 'Abrir ficha de Pessoa retirada';
  const nomeLer = 'Ler linha de Pessoa retirada';
  const linha = await casos.findByRole('button', { name: nomeAbrir });
  const rolar = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  const posicao = vi.spyOn(window, 'scrollY', 'get').mockReturnValueOnce(413).mockReturnValue(0);
  linha.click();
  irPara('#carteira/pendencias');
  const releitura = await leitura.pedido(rota, 4);
  expect(document.activeElement).toBe(casos.getByRole('button', { name: nomeAbrir }));
  expect(casos.getByRole('button', { name: nomeLer })).toBeDefined();
  expect(rolar).toHaveBeenCalledWith(0, 413);
  if (flag) expect(corpo(releitura)).toMatchObject({ cursor: 'cursor-filtrado', filtros: filtro });
  else {
    expect(releitura.url.searchParams.get('cursor')).toBe('cursor-filtrado');
    expect(releitura.url.searchParams.get('filtro_pendencia')).toBe('abertas');
  }
  const busca = casos.getByRole('searchbox');
  if (interacao === 'navegação') {
    irPara('#regras');
    const foco = document.activeElement;
    const chamadasAnteriores = rolar.mock.calls.length;
    await vi.waitFor(() => expect(releitura.init.signal?.aborted).toBe(true));
    releitura.responder(envelope({ itens: [], proximo_cursor: null }));
    expect(window.location.hash).toBe('#regras');
    expect(document.activeElement).toBe(foco);
    expect(rolar.mock.calls).toHaveLength(chamadasAnteriores);
    return;
  }
  const focoExterno = interacao === 'foco externo';
  if (focoExterno) busca.focus();
  if (interacao === 'rolagem manual') {
    window.dispatchEvent(new WheelEvent('wheel', { deltaY: -34 }));
    posicao.mockReturnValue(379);
    expect(document.activeElement).toBe(casos.getByRole('button', { name: nomeAbrir }));
  }
  const titulo = casos.getByRole('heading', { name: 'Casos', exact: true });
  const focarTitulo = vi.spyOn(titulo, 'focus');
  const chamadasAnteriores = rolar.mock.calls.length;
  releitura.responder(envelope({ itens: [], proximo_cursor: null }));
  await vi.waitFor(() => {
    expect(casos.queryByRole('button', { name: nomeAbrir })).toBeNull();
    expect(casos.queryByRole('button', { name: nomeLer })).toBeNull();
  });
  const aviso = document.querySelector('[data-retorno-carteira]');
  expect(document.activeElement).toBe(focoExterno ? busca : titulo);
  if (focoExterno) expect(focarTitulo).not.toHaveBeenCalled();
  else expect(focarTitulo).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
  expect(aviso?.textContent).toBe(focoExterno ? '' : 'O caso não está mais nesta lista.');
  expect(props().paginacao?.pagina).toBe(2);
  expect(props().filtros).toEqual(filtro);
  expect(rolar.mock.calls).toHaveLength(chamadasAnteriores);
  if (interacao === 'rolagem manual') expect(window.scrollY).toBe(379);
});

it.each([false, true])(
  'foca a linha quando apenas o atalho de Pendências some (rica=%s)',
  async (flag) => {
    const leitura = await montar({ flag });
    const rota = flag ? rotaRica : rotaBasica;
    const casos = within(document.getElementById('lista-view') as HTMLElement);
    const nome = 'Pessoa com pendências';
    const pessoaComPendencias = {
      ...pessoa(nome),
      sinal: { estado: 'atencao_operacional', motivos: ['Revisão atrasada.'] },
    };
    (await leitura.pedido(rota)).responder(
      envelope({ itens: [pessoaComPendencias], proximo_cursor: null }),
    );
    const localizarPendencias = () =>
      casos
        .queryAllByRole('link', { name: /Abrir pendências de Pessoa com pendências/i })
        .find((alvo) => alvo.hasAttribute('data-pendencias-paciente-id'));
    const atalho = await vi.waitFor(() => {
      const alvo = localizarPendencias();
      if (!alvo) throw new Error('Atalho de Pendências ausente na linha.');
      return alvo;
    });
    const rolar = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    atalho.click();
    expect(window.location.hash).toMatch(/#paciente\/.+\/pendencias$/);
    irPara('#carteira');
    const releitura = await leitura.pedido(rota, 2);
    expect(document.activeElement).toBe(localizarPendencias());
    const linha = casos.getByRole('button', { name: /Abrir ficha de Pessoa com pendências/ });
    const focarLinha = vi.spyOn(linha, 'focus');
    const chamadasAnteriores = rolar.mock.calls.length;
    releitura.responder(
      envelope({
        itens: [
          { ...pessoaComPendencias, sinal: { estado: 'em_dia', motivos: ['Revisão em dia.'] } },
        ],
        proximo_cursor: null,
      }),
    );
    await vi.waitFor(() => expect(localizarPendencias()).toBeUndefined());
    expect(props().pacientes[0]?.id).toBe(id);
    expect(document.activeElement).toBe(linha);
    expect(focarLinha).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
    expect(document.querySelector('[data-retorno-carteira]')?.textContent).toBe('');
    expect(rolar.mock.calls).toHaveLength(chamadasAnteriores);
  },
);

it.each([
  { flag: true, nome: 'Responsável fictício', consultaAoExibir: false },
  { flag: true, nome: null, consultaAoExibir: false },
  { flag: true, nome: undefined, consultaAoExibir: true },
  { flag: false, nome: undefined, consultaAoExibir: true },
])('consulta a equipe sob demanda do consumidor (%j)', async ({ flag, nome, consultaAoExibir }) => {
  const leitura = await montar({ flag, perfil: 'administrador', integral: true, catalogo: true });
  (await leitura.pedido(flag ? rotaRica : rotaBasica)).responder(
    envelope({
      itens: [
        {
          ...pessoa('Pessoa fictícia'),
          responsavel_usuario_id: id,
          ...(nome === undefined ? {} : { responsavel_nome: nome }),
        },
      ],
      proximo_cursor: null,
    }),
  );
  await vi.waitFor(() => expect(props().pacientes).toHaveLength(1));
  expect(leitura.de(rotaEquipe)).toHaveLength(consultaAoExibir ? 1 : 0);
  const filtros = document.querySelector<HTMLDetailsElement>('.francescato-filtros');
  if (!filtros) throw new Error('Filtros da Carteira ausentes.');
  filtros.open = true;
  await leitura.pedido(rotaEquipe);
  expect(leitura.de(rotaEquipe)).toHaveLength(1);
});

it('com a tela da Lista ligada, a primeira página sai em um pedido, sem casos, resumo nem distribuição separados', async () => {
  const resumo = {
    escopo: 'carteira_autorizada',
    total_casos: 1,
    casos_com_pendencia_aberta: 0,
    cadastros_na_semana: 0,
    semana: { inicio: '2026-11-30', fim_exclusivo: '2026-12-07', fuso: 'America/Sao_Paulo' },
    casos_aguardando_retorno: 0,
    casos_ativos: 1,
    distribuicao_por_situacao: [{ situacao: 'ativo', quantidade: 1 }],
  };
  const tela = {
    versao: 1,
    perfil: 'administrador',
    pagina: {
      estado: 'ok',
      dados: {
        itens: [{ ...pessoa('Pessoa da tela'), codigo: 'CASO-0123', etapa: null }],
        proximo_cursor: null,
      },
    },
    resumo: { estado: 'ok', dados: resumo },
    distribuicao_etapas: { estado: 'ok', dados: distribuicao },
    agenda: 'nao_requer',
  };
  const { de, trafego } = await montar({ perfil: 'administrador', integral: true, tela });
  await vi.waitFor(() =>
    expect(props().casosRicos?.map(({ nome }) => nome)).toEqual(['Pessoa da tela']),
  );
  await vi.waitFor(() => expect(props().distribuicaoEtapas?.estado).toBe('pronta'));
  expect(trafego.filter((rota) => rota === '/api/telas/lista')).toHaveLength(1);
  expect(de(rotaRica)).toHaveLength(0);
  expect(de(rotaEtapas)).toHaveLength(0);
  expect(trafego).not.toContain('/api/pacientes/resumo');
});

it('recusa da tela da Lista não cai nas rotas de reserva', async () => {
  const { de, trafego } = await montar({ perfil: 'administrador', integral: true, tela: 'recusa' });
  await vi.waitFor(() => expect(trafego).toContain('/api/telas/lista'));
  await new Promise((resolver) => setTimeout(resolver, 50));
  expect(de(rotaRica)).toHaveLength(0);
  expect(de(rotaEtapas)).toHaveLength(0);
  expect(trafego.filter((rota) => rota === '/api/telas/lista')).toHaveLength(1);
});

it('resumo recusado na tela da Lista não cai na rota do resumo', async () => {
  const tela = {
    versao: 1,
    perfil: 'administrador',
    pagina: {
      estado: 'ok',
      dados: {
        itens: [{ ...pessoa('Pessoa da tela'), codigo: 'CASO-0123', etapa: null }],
        proximo_cursor: null,
      },
    },
    resumo: { estado: 'sem_permissao' },
    distribuicao_etapas: { estado: 'sem_permissao' },
    agenda: 'nao_requer',
  };
  const { de, trafego } = await montar({ perfil: 'administrador', integral: true, tela });
  await vi.waitFor(() =>
    expect(props().casosRicos?.map(({ nome }) => nome)).toEqual(['Pessoa da tela']),
  );
  await new Promise((resolver) => setTimeout(resolver, 50));
  expect(trafego).not.toContain('/api/pacientes/resumo');
  expect(de(rotaEtapas)).toHaveLength(0);
});

it.each([true, false])(
  'separa os recortes de revisão e pendência e volta à carteira completa (rica %s)',
  async (flag) => {
    const leitura = await montar({ flag, rota: '#carteira/revisoes' });
    const rota = flag ? rotaRica : rotaBasica;
    const revisoes = await leitura.pedido(rota);
    if (flag) expect(corpo(revisoes)).toMatchObject({ filtros: { revisao: 'vencida' } });
    else expect(revisoes.url.searchParams.get('filtro_revisao')).toBe('vencida');
    revisoes.responder(paginaBasica('Pessoa com revisão vencida'));
    await vi.waitFor(() => expect(props().pacientes[0]?.nome).toBe('Pessoa com revisão vencida'));
    irPara('#carteira/pendencias');
    const abertas = await leitura.pedido(rota, 2);
    if (flag) expect(corpo(abertas).filtros).toEqual({ pendencia: 'abertas' });
    else {
      expect(abertas.url.searchParams.get('filtro_pendencia')).toBe('abertas');
      expect(abertas.url.searchParams.has('filtro_revisao')).toBe(false);
    }
    abertas.responder(paginaBasica('Pessoa com pendência'));
    irPara('#carteira');
    const todos = await leitura.pedido(rota, 3);
    if (flag) expect(corpo(todos).filtros ?? {}).toEqual({});
    else expect(todos.url.searchParams.has('filtro_pendencia')).toBe(false);
    todos.responder(paginaBasica('Pessoa da carteira'));
  },
);
