// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { fireEvent, within } from '@testing-library/dom';
import { createElement, Fragment, type ReactNode } from 'react';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { criarErroPublicoSemCampos, type CodigoErro } from '../packages/contracts/src/erros.js';
import { montarCascaParaTeste } from './teste-casca.js';

// O encaixe visual é entregue na outra frente. O teste usa main, Ficha, cliente,
// cache e painel reais, deixando a Visão só como região consumidora.
vi.mock('./visao-caso.js', () => ({
  TelaVisaoCaso: ({
    etapaEAndamento,
    acoesEquipe = [],
    aoAbrirDestino,
  }: {
    etapaEAndamento?: ReactNode;
    acoesEquipe?: readonly string[];
    aoAbrirDestino?: (acao: string) => void;
  }) =>
    createElement(
      Fragment,
      null,
      etapaEAndamento,
      ...(
        [
          ['novo-objetivo', 'Novo objetivo na Visão'],
          ['agendar-compromisso', 'Verificar disponibilidade para agendar'],
        ] as const
      )
        .filter(([acao]) => acoesEquipe.includes(acao))
        .map(([acao, rotulo]) =>
          createElement(
            'button',
            {
              key: acao,
              type: 'button',
              onClick: () => aoAbrirDestino?.(acao),
            },
            rotulo,
          ),
        ),
    ),
}));

const ana = '10000000-0000-4000-8000-000000000001';
const bia = '10000000-0000-4000-8000-000000000002';
const sessao = '20000000-0000-4000-8000-000000000001';
const caminho = (id = ana, painel = 'etapa') => `/api/casos/${id}/${painel}`;
const vinculo = `/api/pacientes/${ana}/vinculo`;
const envelope = (dados: unknown) => Response.json({ dados, request_id: ana });
const falha = (codigo: CodigoErro, status: number) =>
  Response.json(criarErroPublicoSemCampos(codigo, ana), { status });
const caso = (id: string, nome: string) => ({ id, nome, versao: 1, nome_preferencia: null });
const pessoas = [caso(ana, 'Ana exemplo'), caso(bia, 'Bia exemplo')];
const etapa = {
  etapa: null,
  versao: 0,
  pode_alterar: true,
  motivos_atencao: ['Revisão pendente.'],
};
const progresso = () => envelope({ andamento: { concluidos: 2, total: 7 } });

function promessaResposta() {
  let responder!: (value: Response) => void;
  const promessa = new Promise<Response>((resolver) => {
    responder = resolver;
  });
  return { responder, promessa };
}

function rota(fragmento: string) {
  window.history.pushState(null, '', fragmento);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

function ficha() {
  const painel = document.getElementById('ficha-view');
  if (!painel) throw new Error('Ficha indisponível');
  return within(painel);
}

function preparar(
  responder: (url: URL, init: RequestInit) => Response | Promise<Response> | undefined,
  perfil: 'administrador' | 'profissional' | 'familia' = 'profissional',
  modoEquipe: 'tecnica' | 'interno' | 'google' = 'tecnica',
) {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  const modo = perfil === 'familia' ? 'familiar' : modoEquipe;
  const chave = modo === 'tecnica' ? 'tecnico' : modo;
  sessionStorage.setItem('modo-acesso', modo);
  sessionStorage.setItem(`fluxo-${chave}`, 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem(`sessao-${modo}`, sessao);
  window.history.replaceState(null, '', '#carteira');
  onTestFinished(() => window.dispatchEvent(new Event('pagehide')));
  const fetch = vi.fn(async (entrada: URL | string, init: RequestInit) => {
    const url = new URL(entrada, location.origin);
    const resposta = responder(url, init);
    if (resposta) return resposta;
    if (url.pathname === '/api/sessao' || url.pathname === '/api/familiar/sessao')
      return envelope({
        session_id: sessao,
        usuario: { id: ana, perfil, ativo: true, versao: 1 },
        capacidades: perfil === 'administrador' ? ['administrar_cadastro'] : [],
      });
    if (url.pathname === '/api/pacientes' || url.pathname === '/api/familiar/pacientes')
      return envelope({ itens: pessoas, proximo_cursor: null });
    if (url.pathname === `/api/familiar/pacientes/${ana}`) return envelope(pessoas[0]);
    if (url.pathname === vinculo) return envelope({ paciente_id: ana });
    // Tela da ficha desligada (interruptor vazio): a Visão usa as rotas por bloco.
    if (url.pathname.includes('/api/telas/')) return new Response(null, { status: 404 });
    return new Response(null, { status: 503 });
  });
  vi.stubGlobal('fetch', fetch);
  return () =>
    fetch.mock.calls.map(([url, init]) => ({
      url: new URL(url, location.origin),
      init,
    }));
}

/** Monta a casca e espera as importações dinâmicas em curso ao fim da montagem (Visão,
 *  consultas, linhas da carteira; com o fetch dublê imediato, também as que a sessão dispara)
 *  antes de qualquer busca com prazo. Sem isto, o primeiro teste do arquivo pagava a
 *  transformação a frio desses módulos dentro do prazo de 1 s do `findBy`, e a CI sob carga
 *  perdia a linha "Abrir ficha de Ana exemplo". Não espera fetch nem importações iniciadas
 *  depois; também tira a dependência de ordem entre os testes do arquivo. */
async function montarCasca() {
  await montarCascaParaTeste();
  await vi.dynamicImportSettled();
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});

it('lê só na Visão, publica o estágio antes do andamento, esconde a flag fechada e recupera só a fonte com falha', async () => {
  let andamento = promessaResposta();
  let ligado = false;
  const chamadas = preparar(({ pathname }) => {
    if (pathname === caminho()) return ligado ? envelope(etapa) : falha('nao_encontrado', 404);
    if (pathname === caminho(ana, 'andamento'))
      return ligado ? andamento.promessa : falha('nao_encontrado', 404);
  });
  await montarCasca();
  const linha = await within(document.body).findByRole('button', {
    name: 'Abrir ficha de Ana exemplo',
  });
  const ponteiro = new Event('pointerover', { bubbles: true });
  Object.defineProperty(ponteiro, 'pointerType', { value: 'mouse' });
  fireEvent(linha, ponteiro);
  fireEvent.focusIn(linha);
  await vi.dynamicImportSettled();
  await vi.waitFor(() =>
    expect(chamadas().some(({ url }) => url.pathname === '/api/pacientes')).toBe(true),
  );
  expect(chamadas().filter(({ url }) => url.pathname.startsWith('/api/casos/'))).toHaveLength(0);

  (
    await within(document.body).findByRole('button', { name: 'Abrir ficha de Ana exemplo' })
  ).click();
  const dadosDaVisao = () => chamadas().filter(({ url }) => url.pathname.startsWith('/api/casos/'));
  await vi.waitFor(
    () =>
      expect(
        dadosDaVisao().map(({ url }) => url.pathname),
        `Ficha em ${location.hash}, painel: ${document.getElementById('ficha-painel')?.textContent}`,
      ).toHaveLength(2),
    { timeout: 5_000 },
  );
  await vi.waitFor(() => expect(ficha().queryByRole('region', { name: 'Etapa atual' })).toBeNull());
  expect(ficha().queryByRole('region', { name: 'Andamento do plano' })).toBeNull();

  // A rota de Saúde mantém a Visão desmontada.
  rota(`#paciente/${ana}/saude`);
  await vi.waitFor(() => expect(location.hash).toBe(`#paciente/${ana}/saude`));
  expect(dadosDaVisao()).toHaveLength(2);
  ligado = true;
  rota(`#paciente/${ana}/visao`);
  await ficha().findByText('Sem etapa registrada.');
  expect(ficha().getByText('Revisão pendente.')).toBeDefined();
  const regiao = within(ficha().getByRole('region', { name: 'Andamento do plano' }));
  andamento.responder(falha('servico_indisponivel', 503));
  (await regiao.findByRole('button', { name: 'Tentar novamente' })).click();
  andamento = promessaResposta();
  await vi.waitFor(() => expect(dadosDaVisao()).toHaveLength(5));
  andamento.responder(progresso());
  await ficha().findByText('2 de 7 objetivos vigentes atingidos');
  const pedidosEtapa = dadosDaVisao().filter(({ url }) => url.pathname === caminho());
  expect(pedidosEtapa).toHaveLength(2);
  expect(new Headers(pedidosEtapa[0]?.init.headers).get('x-sessao')).toBe(sessao);
  expect(
    chamadas().filter(({ url }) => /\/historico|\/diario|\/anamnese|\/arquivo/.test(url.pathname)),
  ).toEqual([]);
}, 15_000);

it('não monta o caminho de equipe ao abrir a ficha como família', async () => {
  const chamadas = preparar(() => undefined, 'familia');
  await montarCasca();
  await vi.waitFor(() =>
    expect(chamadas().some(({ url }) => url.pathname === '/api/familiar/pacientes')).toBe(true),
  );
  rota(`#paciente/${ana}/visao`);
  await vi.waitFor(() => expect(location.hash).toBe(`#paciente/${ana}/dados`));
  expect(ficha().queryByRole('region', { name: 'Etapa atual' })).toBeNull();
  expect(chamadas().some(({ url }) => url.pathname.startsWith('/api/casos/'))).toBe(false);
});

it('reaproveita dados do caso na volta à Visão e cancela respostas tardias ao trocar de caso', async () => {
  const atrasada = promessaResposta();
  let leiturasAna = 0;
  const chamadas = preparar(({ pathname }) => {
    if (pathname === caminho()) {
      leiturasAna++;
      return leiturasAna === 1 ? envelope({ ...etapa, etapa: 'diagnostico' }) : atrasada.promessa;
    }
    if (pathname === caminho(bia)) return envelope({ ...etapa, etapa: 'monitoramento' });
    if (pathname.endsWith('/andamento')) return progresso();
  });
  await montarCasca();
  (
    await within(document.body).findByRole('button', { name: 'Abrir ficha de Ana exemplo' })
  ).click();
  await ficha().findByText('Diagnóstico');
  rota(`#paciente/${ana}/saude`);
  await vi.waitFor(() => expect(ficha().queryByText('Diagnóstico')).toBeNull());
  rota(`#paciente/${ana}/visao`);
  await ficha().findByText('Diagnóstico');
  await vi.waitFor(() => expect(leiturasAna).toBe(2));
  expect(ficha().queryByRole('button', { name: 'Alterar etapa' })).toBeNull();
  const segunda = chamadas()
    .filter(({ url }) => url.pathname === caminho())
    .at(-1);
  rota(`#paciente/${bia}/visao`);
  await ficha().findByText('Monitoramento');
  expect(segunda?.init.signal?.aborted).toBe(true);
  atrasada.responder(envelope({ ...etapa, motivos_atencao: ['Conteúdo tardio da Ana.'] }));
  await vi.waitFor(() => expect(ficha().getByText('Monitoramento')).toBeDefined());
  expect(ficha().queryByText('Conteúdo tardio da Ana.')).toBeNull();
});

it('mantém a ficha na negativa de seção e descarta o caso na recusa de vínculo, após esconder dados em reconfirmação', async () => {
  const conferir = promessaResposta();
  let checagens = 0;
  const chamadas = preparar(({ pathname }) => {
    if (pathname === caminho()) return envelope(etapa);
    if (pathname === caminho(ana, 'andamento')) return falha('sem_permissao', 403);
    if (pathname === caminho(ana, 'etapa/historico')) return falha('sem_permissao', 403);
    if (pathname === vinculo) {
      checagens++;
      return checagens === 1 ? envelope({ paciente_id: ana }) : conferir.promessa;
    }
  });
  await montarCasca();
  (
    await within(document.body).findByRole('button', { name: 'Abrir ficha de Ana exemplo' })
  ).click();
  await ficha().findByText('Esta área não está disponível para o seu acesso.');
  expect(location.hash).toBe(`#paciente/${ana}/visao`);
  ficha().getByRole('button', { name: 'Ver histórico de etapas' }).click();
  await ficha().findByText('Confirmando acesso ao caso…');
  expect(ficha().queryByRole('region', { name: 'Etapa atual' })).toBeNull();
  conferir.responder(falha('sem_permissao', 403));
  await vi.waitFor(() => expect(location.hash).toBe('#carteira'));
  expect(ficha().queryByText('Revisão pendente.')).toBeNull();
  const { clienteConsultas } = await import('./consultas.js');
  expect(
    clienteConsultas
      .getQueryCache()
      .findAll()
      .some(({ queryKey }) => queryKey.includes(ana) && queryKey.includes('visao')),
  ).toBe(false);
  expect(chamadas().filter(({ url }) => url.pathname === vinculo)).toHaveLength(2);
});

it('reenvia a mesma intenção após 503 e resolve 409 com leitura da etapa e sem terceiro POST', async () => {
  let gravacoes = 0;
  let inicial = true;
  const chamadas = preparar(({ pathname }, init) => {
    if (pathname === caminho() && init.method === 'POST') {
      gravacoes++;
      inicial = false;
      return gravacoes === 1 ? falha('pendencia_externa', 503) : falha('conflito_versao', 409);
    }
    if (pathname === caminho())
      return envelope(inicial ? etapa : { ...etapa, versao: 2, etapa: 'monitoramento' });
    if (pathname === caminho(ana, 'andamento')) return progresso();
    if (pathname === caminho(ana, 'etapa/historico'))
      return envelope({ itens: [], proxima_versao: null });
  });
  await montarCasca();
  (
    await within(document.body).findByRole('button', { name: 'Abrir ficha de Ana exemplo' })
  ).click();
  (await ficha().findByRole('button', { name: 'Alterar etapa' })).click();
  fireEvent.change(await ficha().findByRole('combobox', { name: 'Nova etapa' }), {
    target: { value: 'planejamento' },
  });
  fireEvent.change(ficha().getByLabelText('Motivo (opcional)'), {
    target: { value: '  Acordo fictício  ' },
  });
  ficha().getByRole('button', { name: 'Salvar etapa' }).click();
  (await ficha().findByRole('button', { name: 'Conferir a mesma solicitação' })).click();
  await ficha().findByText(/Confira a etapa atual/);
  await within(ficha().getByRole('region', { name: 'Etapa atual' })).findByText('Monitoramento', {
    selector: 'p',
  });
  expect(ficha().queryByText('Etapa registrada.')).toBeNull();
  const posts = chamadas().filter(({ init }) => init.method === 'POST');
  expect(posts).toHaveLength(2);
  const chave = (i: number) => new Headers(posts[i]?.init.headers).get('x-chave-idempotencia');
  expect(chave(0)).toBeTruthy();
  expect(chave(0)).toBe(chave(1));
  expect(posts[0]?.init.body).toBe(posts[1]?.init.body);
  expect(JSON.parse(String(posts[0]?.init.body))).toEqual({
    etapa: 'planejamento',
    versao_esperada: 0,
    motivo: 'Acordo fictício',
  });
  expect(chamadas().filter(({ url }) => url.pathname === caminho(ana, 'andamento'))).toHaveLength(
    1,
  );
});

it.each([
  ['nao_autenticado', 401],
  ['sem_permissao', 403],
] as const)('encerra a intenção ao receber %s da escrita', async (codigo, status) => {
  const chamadas = preparar(({ pathname }, init) => {
    if (pathname === caminho() && init.method === 'POST') return falha(codigo, status);
    if (pathname === caminho()) return envelope(etapa);
    if (pathname === caminho(ana, 'andamento')) return progresso();
  });
  await montarCasca();
  (
    await within(document.body).findByRole('button', { name: 'Abrir ficha de Ana exemplo' })
  ).click();
  (await ficha().findByRole('button', { name: 'Alterar etapa' })).click();
  fireEvent.change(await ficha().findByRole('combobox', { name: 'Nova etapa' }), {
    target: { value: 'planejamento' },
  });
  ficha().getByRole('button', { name: 'Salvar etapa' }).click();
  if (status === 401) {
    await vi.waitFor(() => expect(document.getElementById('login-view')?.hidden).toBe(false));
    expect(ficha().queryByRole('region', { name: 'Etapa atual' })).toBeNull();
  } else {
    await ficha().findByText('A alteração da etapa não está disponível para o seu acesso.');
    expect(location.hash).toBe(`#paciente/${ana}/visao`);
    expect(ficha().getByText('Sem etapa registrada.')).toBeDefined();
    expect(chamadas().filter(({ url }) => url.pathname === vinculo)).toHaveLength(1);
  }
  expect(ficha().queryByRole('button', { name: 'Alterar etapa' })).toBeNull();
  expect(chamadas().filter(({ init }) => init.method === 'POST')).toHaveLength(1);
});

it('consulta histórico para a equipe sem alçada, só nas páginas solicitadas', async () => {
  const historico = caminho(ana, 'etapa/historico');
  const chamadas = preparar((url) => {
    if (url.pathname === caminho())
      return envelope({ ...etapa, etapa: 'monitoramento', versao: 21, pode_alterar: false });
    if (url.pathname === caminho(ana, 'andamento')) return envelope({ andamento: null });
    if (url.pathname !== historico) return;
    const versao = url.search ? 1 : 21;
    return envelope({
      itens: [
        {
          id: ana,
          etapa: versao === 21 ? 'monitoramento' : 'diagnostico',
          etapa_anterior: versao === 21 ? 'coordenacao' : null,
          versao,
          ator_usuario_id: bia,
          criada_em: '2026-12-02T18:20:00Z',
          motivo: versao === 21 ? 'Motivo fictício da transição' : null,
        },
      ],
      proxima_versao: versao === 21 ? 2 : null,
    });
  });
  await montarCasca();
  (
    await within(document.body).findByRole('button', { name: 'Abrir ficha de Ana exemplo' })
  ).click();
  const abrir = await ficha().findByRole('button', { name: 'Ver histórico de etapas' });
  expect(ficha().queryByRole('button', { name: 'Alterar etapa' })).toBeNull();
  for (const nome of [
    'Registrar evolução',
    'Anexar documento',
    'Novo objetivo',
    'Novo objetivo na Visão',
  ])
    expect(ficha().queryByRole('button', { name: nome, exact: true })).toBeNull();
  expect(chamadas().filter(({ url }) => url.pathname === historico)).toHaveLength(0);
  abrir.click();
  const anterior = await ficha().findByRole('button', { name: 'Mudanças anteriores' });
  expect(ficha().getByText('Motivo fictício da transição')).toBeDefined();
  expect(chamadas().filter(({ url }) => url.pathname === historico)).toHaveLength(1);
  anterior.click();
  const regiao = () => within(ficha().getByRole('region', { name: 'Histórico de etapas' }));
  await vi.waitFor(() => expect(regiao().getByText('Diagnóstico')).toBeDefined());
  expect(regiao().queryByText('Motivo fictício da transição')).toBeNull();
  expect(
    chamadas()
      .filter(({ url }) => url.pathname === historico)
      .map(({ url }) => url.search),
  ).toEqual(['', '?antes_da_versao=2']);
});

it('o atalho do Plano usa o caso aberto, espera a barreira e foca um único editor sem enviar objetivo', async () => {
  const plano = `/api/pacientes/${ana}/plano`;
  const verificacao = promessaResposta();
  let consultas = 0;
  const estadoSeguro = { epoca: 1, reserva: null, resultado_pendente: null };
  const chamadas = preparar(
    ({ pathname }, init) => {
      if (pathname === plano && init.method === 'GET')
        return envelope({ itens: [], proximo_cursor: null });
      if (pathname === '/api/admin/campo-extra-plano') return envelope([]);
      if (pathname === '/api/plano/reserva/consultar')
        return ++consultas === 1 ? verificacao.promessa : envelope(estadoSeguro);
      if (pathname === '/api/plano/reserva/encerrar') return envelope({ estado: 'vazia' });
      if (pathname.startsWith('/api/casos/')) return falha('nao_encontrado', 404);
    },
    'profissional',
    'interno',
  );
  await montarCasca();
  (
    await within(document.body).findByRole('button', { name: 'Abrir ficha de Ana exemplo' })
  ).click();
  (await ficha().findByRole('button', { name: 'Novo objetivo na Visão' })).click();
  await vi.waitFor(() => expect(consultas).toBe(1));
  expect(location.hash).toBe(`#paciente/${ana}/plano`);
  const editor = { name: 'Novo objetivo', level: 3 };
  expect(ficha().queryByRole('heading', editor)).toBeNull();
  expect(
    chamadas()
      .filter(({ init }) => init.method === 'POST')
      .map(({ url }) => url.pathname),
  ).toEqual(['/api/plano/reserva/consultar']);
  verificacao.responder(envelope(estadoSeguro));
  const titulo = await ficha().findByRole('heading', editor);
  expect(document.activeElement).toBe(titulo);
  expect(ficha().getAllByRole('heading', editor)).toHaveLength(1);
  expect(
    chamadas()
      .filter(({ init }) => init.method === 'POST')
      .map(({ url }) => url.pathname),
  ).toEqual([
    '/api/plano/reserva/consultar',
    '/api/plano/reserva/encerrar',
    '/api/plano/reserva/consultar',
  ]);
  expect(
    chamadas().filter(({ init, url }) => init.method === 'POST' && url.pathname === plano),
  ).toHaveLength(0);
  ficha().getByRole('button', { name: 'Cancelar', exact: true }).click();
  await vi.waitFor(() => expect(ficha().queryByRole('heading', editor)).toBeNull());
});

it('cancela a leitura da Rede e rejeita um sucesso tardio do transporte', async () => {
  const { criarServicoDocumentoPacienteHttp } = await import(
    './servico-documento-paciente-http.js'
  );
  const { documentoRedeCuidadoSchema } = await import('../packages/contracts/src/rede-cuidado.js');
  const resposta = promessaResposta();
  const rede = `/api/pacientes/${ana}/rede-cuidado`;
  const chamadas = preparar(({ pathname }) => {
    if (pathname === rede) return resposta.promessa;
  });
  const servico = criarServicoDocumentoPacienteHttp(
    () => ({ session_id: sessao, usuario_id: ana }),
    'rede-cuidado',
    documentoRedeCuidadoSchema,
    'pessoas',
  );
  const controle = new AbortController();
  const consulta = servico.consultar(ana, controle.signal);
  controle.abort();
  const pedido = chamadas().find(({ url }) => url.pathname === rede);
  expect(pedido?.init.signal?.aborted).toBe(true);
  resposta.responder(envelope(null));
  await expect(consulta).rejects.toMatchObject({ name: 'AbortError' });
});

it('verifica Agenda por intenção na Ficha, aguarda a permissão e cancela ao sair da seção', async () => {
  const conexao = '/api/agenda/google/conexao';
  const resposta = promessaResposta();
  const chamadas = preparar(({ pathname }) => {
    if (pathname === conexao) return resposta.promessa;
    if (pathname.startsWith('/api/casos/')) return falha('nao_encontrado', 404);
  });
  sessionStorage.setItem('modo-acesso', 'google');
  sessionStorage.setItem('fluxo-google', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-google', sessao);
  window.history.replaceState(null, '', `#paciente/${ana}/visao`);
  await montarCasca();
  const verificar = await vi.waitFor(() => {
    // O jsdom não aplica a consulta de contêiner que alterna as ações por largura.
    const acoesDesktop = document.querySelector<HTMLElement>(
      '#ficha-view .ficha-equipe-acoes-amplas',
    );
    if (!acoesDesktop) throw new Error('Ações da Ficha de desktop indisponíveis.');
    return within(acoesDesktop).getByRole('button', {
      name: 'Verificar disponibilidade para agendar',
    });
  });
  expect(chamadas().filter(({ url }) => url.pathname.startsWith('/api/agenda/'))).toHaveLength(0);
  verificar.click();
  await within(document.body).findByRole('button', { name: 'Fechar agenda' }, { timeout: 3000 });
  const pedido = chamadas().find(({ url }) => url.pathname === conexao);
  expect(pedido).toBeDefined();
  expect(chamadas().filter(({ init }) => init.method === 'POST')).toHaveLength(0);
  expect(location.hash).toBe(`#paciente/${ana}/visao`);
  expect(within(document.body).queryByRole('button', { name: 'Novo compromisso' })).toBeNull();
  rota(`#paciente/${ana}/saude`);
  await vi.waitFor(() => expect(pedido?.init.signal?.aborted).toBe(true));
  resposta.responder(falha('sem_permissao', 403));
  expect(document.getElementById('agenda-individual')?.hidden).toBe(true);
  expect(location.hash).toBe(`#paciente/${ana}/saude`);
});

it('publica cabeçalho e Etapa do administrador antes da sondagem de edição e recupera 503 no bloco auxiliar', async () => {
  const disponibilidade = '/api/pacientes/edicao/disponibilidade';
  const aguardar = promessaResposta();
  let sondagens = 0;
  const chamadas = preparar(
    ({ pathname }) => {
      if (pathname === disponibilidade)
        return ++sondagens === 1 ? aguardar.promessa : envelope({ disponivel: false });
      if (pathname === caminho()) return envelope({ ...etapa, etapa: 'planejamento' });
      if (pathname === caminho(ana, 'andamento')) return progresso();
    },
    'administrador',
    'interno',
  );
  await montarCasca();
  (
    await within(document.body).findByRole('button', { name: 'Abrir ficha de Ana exemplo' })
  ).click();
  await ficha().findByRole('heading', { name: 'Ana exemplo' });
  await ficha().findByText('Planejamento');
  expect(ficha().getByRole('button', { name: 'Alterar etapa' })).toBeDefined();
  expect(sondagens).toBe(1);
  const leiturasEdicao = () =>
    chamadas().filter(({ url }) => url.pathname === `/api/pacientes/${ana}`);
  expect(leiturasEdicao()).toHaveLength(0);

  aguardar.responder(falha('servico_indisponivel', 503));
  const alerta = within(await ficha().findByRole('alert'));
  expect(alerta.getByText('Situação e responsável')).toBeDefined();
  expect(ficha().getByText('Planejamento')).toBeDefined();
  alerta.getByRole('button', { name: 'Tentar novamente' }).click();
  await vi.waitFor(() => expect(sondagens).toBe(2));
  expect(ficha().queryByRole('alert')).toBeNull();
  expect(ficha().getByText('Planejamento')).toBeDefined();
  expect(leiturasEdicao()).toHaveLength(0);
  expect(chamadas().filter(({ url }) => url.pathname === caminho())).toHaveLength(1);
});
