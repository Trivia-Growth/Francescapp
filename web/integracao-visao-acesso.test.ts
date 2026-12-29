// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { fireEvent, within } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { etapaCasoSchema } from '../packages/contracts/src/etapas-caso.js';
import { criarErroPublicoSemCampos } from '../packages/contracts/src/erros.js';
import { montarCascaParaTeste } from './teste-casca.js';

const ana = '10000000-0000-4000-8000-00000000000a';
const bia = '10000000-0000-4000-8000-00000000000b';
const sessao = '20000000-0000-4000-8000-000000000001';
const base = `/api/pacientes/${ana}`;
const envelope = (dados: unknown) => Response.json({ dados, request_id: ana });
const recusa = () =>
  Response.json(criarErroPublicoSemCampos('sem_permissao', ana), { status: 403 });
const pessoa = (id: string, nome: string) => ({ id, nome, nome_preferencia: null, versao: 1 });
const titulo = () => document.getElementById('ficha-title');
const ficha = () => within(document.getElementById('ficha-view') as HTMLElement);
const painel = () => within(document.getElementById('ficha-painel') as HTMLElement);

function preparar(
  rota: string,
  excecao: (url: URL, init: RequestInit) => Response | Promise<Response> | undefined,
  administrador = false,
) {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'interno');
  sessionStorage.setItem('fluxo-interno', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-interno', sessao);
  window.history.replaceState(null, '', rota);
  onTestFinished(() => window.dispatchEvent(new Event('pagehide')));
  const chamadas: URL[] = [];
  vi.stubGlobal('fetch', async (entrada: URL | string, init: RequestInit) => {
    const url = new URL(entrada, location.origin);
    const { pathname } = url;
    chamadas.push(url);
    const especifica = excecao(url, init);
    if (especifica) return especifica;
    if (pathname === '/api/sessao')
      return envelope({
        session_id: sessao,
        usuario: {
          id: ana,
          perfil: administrador ? 'administrador' : 'profissional',
          ativo: true,
          versao: 1,
        },
        capacidades: administrador ? ['consultar_carteira_integral'] : [],
      });
    if (pathname === '/api/pacientes')
      return envelope({
        itens: [pessoa(ana, 'Ana fictícia'), pessoa(bia, 'Bia fictícia')],
        proximo_cursor: null,
      });
    const id = pathname.split('/')[3];
    if (pathname.endsWith('/vinculo')) return envelope({ paciente_id: id });
    if (pathname.endsWith('/pendencias'))
      return envelope({
        paciente_id: id,
        estado: 'em_dia',
        acordo: null,
        ultima_atualizacao_em: null,
        pendencias: [],
        perfil_escrita_acordo: false,
      });
    if (pathname.endsWith('/linha-tempo'))
      return envelope({ paciente_id: id, papel: 'colaborador', itens: [], proximo_cursor: null });
    if (pathname.endsWith('/plano')) return envelope({ itens: [], proximo_cursor: null });
    if (pathname.endsWith('/tarefas') || pathname.endsWith('/documentos')) return envelope([]);
    if (pathname.endsWith('/anamnese') || pathname.endsWith('/rede-cuidado')) return envelope(null);
    if (pathname === '/api/documentos/disponibilidade')
      return envelope({ categorias: ['Relatório'] });
    // Tela da ficha desligada (interruptor vazio): a Visão usa as rotas por bloco.
    if (pathname.includes('/api/telas/')) return new Response(null, { status: 404 });
    return new Response(null, { status: 503 });
  });
  return chamadas;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
  sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});

it('reconfirma vínculo mínimo e preserva a Visão quando apenas Pendências é negada', async () => {
  const chamadas = preparar(`#paciente/${ana}/visao`, ({ pathname }) =>
    pathname === `${base}/pendencias` ? recusa() : undefined,
  );
  await montarCascaParaTeste();
  await vi.waitFor(
    () => {
      expect(chamadas.map(({ pathname }) => pathname)).toContain(`${base}/vinculo`);
      const bloco = document.querySelector<HTMLElement>('[data-bloco="pendencias"]');
      expect(bloco?.textContent).toContain('Este bloco não foi carregado.');
    },
    { timeout: 4_000 },
  );
  expect(location.hash).toBe(`#paciente/${ana}/visao`);
  expect(titulo()?.textContent).toBe('Ana fictícia');
  expect(painel().getByRole('link', { name: 'Ver histórico completo' })).toBeDefined();
  expect(chamadas.filter(({ pathname }) => pathname === `${base}/vinculo`)).toHaveLength(1);
  expect(chamadas.filter(({ pathname }) => pathname === `${base}/pendencias`)).toHaveLength(1);
  expect(chamadas.some(({ pathname }) => pathname.endsWith('/diario'))).toBe(false);
}, 12_000);

it.each([true, false])(
  'abre a ficha administrativa diretamente quando autorizada (%s)',
  async (permitida) => {
    const chamadas = preparar(
      `#paciente/${ana}/visao`,
      ({ pathname }) => {
        if (pathname === '/api/sessao')
          return envelope({
            session_id: sessao,
            usuario: { id: ana, perfil: 'administrador', ativo: true, versao: 1 },
            capacidades: ['administrar_cadastro', 'consultar_carteira_integral'],
          });
        if (pathname === base)
          return permitida
            ? envelope({
                ...pessoa(ana, 'Ana fictícia'),
                data_nascimento: null,
                contatos: [],
                acompanhamento: [],
              })
            : recusa();
        if (pathname === '/api/pacientes/edicao/disponibilidade')
          return envelope({ disponivel: true });
      },
      true,
    );
    await montarCascaParaTeste();
    if (permitida) {
      await vi.waitFor(() =>
        expect(
          painel().getByText(/situação do caso e responsável ainda não indicados/),
        ).toBeDefined(),
      );
      expect(titulo()?.textContent).toBe('Ana fictícia');
      expect(chamadas.filter(({ pathname }) => pathname === base)).toHaveLength(1);
      expect(chamadas.some(({ pathname }) => pathname === '/api/pacientes')).toBe(false);
    } else {
      await vi.waitFor(() => expect(location.hash).toBe('#carteira'));
      expect(titulo()).toBeNull();
      expect(chamadas.some(({ pathname }) => pathname === `${base}/pendencias`)).toBe(false);
    }
  },
);

it('confirma a Gestão sem remontar a Visão ou cancelar leituras em curso', async () => {
  const gestao = Promise.withResolvers<Response>();
  const historico = Promise.withResolvers<Response>();
  let sinalDoHistorico: AbortSignal | undefined;
  const chamadas = preparar(`#paciente/${ana}/visao`, ({ pathname }, init) => {
    if (pathname === '/api/meus-casos') return gestao.promise;
    if (pathname === `${base}/linha-tempo`) {
      sinalDoHistorico = init.signal ?? undefined;
      return historico.promise;
    }
    if (pathname === `${base}/retrato-equipe`) return envelope({ foto: null });
  });
  await montarCascaParaTeste();
  await vi.waitFor(() => expect(sinalDoHistorico?.aborted).toBe(false));
  const sinal = sinalDoHistorico;
  const visao = document.querySelector('.visao-caso');
  expect(visao).not.toBeNull();
  expect(ficha().queryByRole('tab', { name: 'Relatório à família' })).toBeNull();

  gestao.resolve(
    envelope({
      motivos_disponiveis: false,
      revisao_disponivel: false,
      casos: [{ paciente_id: ana, paciente_nome: 'Ana fictícia', papel: 'titular' }],
    }),
  );
  await vi.waitFor(() => expect(ficha().getByText('Relatório à família')).toBeDefined());
  expect(document.querySelector('.visao-caso')).toBe(visao);
  expect(sinal?.aborted).toBe(false);

  historico.resolve(
    envelope({ paciente_id: ana, papel: 'colaborador', itens: [], proximo_cursor: null }),
  );
  await ficha().findByRole('link', { name: 'Ver histórico completo' });
  const leituras = chamadas
    .map(({ pathname }) => pathname)
    .filter((rota) => rota.startsWith(`${base}/`) || rota === '/api/meus-casos');
  expect(leituras).toContain(`${base}/retrato-equipe`);
  expect(leituras).toContain(`${base}/linha-tempo`);
  expect(leituras).toContain('/api/meus-casos');
  expect(leituras).toHaveLength(new Set(leituras).size);
});

// Decisão do dono de 06/12/2026: exportar o caso é só do CM responsável vigente e da
// Administradora. O banco recusa os demais; a ficha nem oferece a seção a quem só atua no caso.
it.each([
  ['titular', true],
  ['substituto', true],
  ['atuo', false],
] as const)('oferece a Exportação ao profissional com papel %s: %s', async (papel, oferece) => {
  const chamadas = preparar(`#paciente/${ana}/visao`, ({ pathname }) =>
    pathname === '/api/meus-casos'
      ? envelope({
          motivos_disponiveis: false,
          revisao_disponivel: false,
          casos: [
            {
              paciente_id: ana,
              paciente_nome: 'Ana fictícia',
              papel,
            },
          ],
        })
      : undefined,
  );
  await montarCascaParaTeste();
  if (oferece) {
    await ficha().findByText('Exportação');
    return;
  }
  await vi.waitFor(() =>
    expect(chamadas.some(({ pathname }) => pathname === '/api/meus-casos')).toBe(true),
  );
  await ficha().findByRole('link', { name: 'Ver histórico completo' });
  expect(ficha().queryByText('Exportação')).toBeNull();
  expect(ficha().queryByText('Relatório à família')).toBeNull();
});

it('abre o relatório por link direto quando a gestão é confirmada', async () => {
  preparar(`#paciente/${ana}/relatorio-mensal`, ({ pathname }) =>
    pathname === '/api/meus-casos'
      ? envelope({
          motivos_disponiveis: false,
          revisao_disponivel: false,
          casos: [{ paciente_id: ana, paciente_nome: 'Ana fictícia', papel: 'titular' }],
        })
      : undefined,
  );
  await montarCascaParaTeste();
  await ficha().findByText('Relatório à família');
  expect(location.hash).toBe(`#paciente/${ana}/relatorio-mensal`);
});

it('Enter no link canônico leva o foco ao título da Ficha ao abrir o histórico', async () => {
  preparar(`#paciente/${ana}/visao`, () => undefined);
  await montarCascaParaTeste();
  const link = await ficha().findByRole('link', { name: 'Ver histórico completo' });
  expect(link.getAttribute('href')).toBe(`#paciente/${ana}/linha-tempo`);
  // Modificadores permanecem disponíveis para o navegador e a seção atual fica montada.
  const modificado = new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true });
  document.addEventListener(
    'click',
    (evento) => {
      expect(evento.defaultPrevented).toBe(false);
      evento.preventDefault();
    },
    { once: true },
  );
  fireEvent(link, modificado);
  expect(location.hash).toBe(`#paciente/${ana}/visao`);
  link.focus();
  await userEvent.setup().keyboard('{Enter}');
  await vi.waitFor(() => {
    expect(location.hash).toBe(`#paciente/${ana}/linha-tempo`);
    expect(document.activeElement?.id).toBe('ficha-title');
  });
});

it('confere a audiência de Documentos na abertura mesmo abaixo da dobra', async () => {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  const geometria = vi
    .spyOn(Element.prototype, 'getBoundingClientRect')
    .mockReturnValue(new DOMRect(0, 3000, 200, 100));
  try {
    const chamadas = preparar(`#paciente/${ana}/visao`, ({ pathname }) =>
      pathname === `${base}/documentos` ? recusa() : undefined,
    );
    await montarCascaParaTeste();
    await vi.waitFor(() => {
      expect(chamadas.some(({ pathname }) => pathname === `${base}/vinculo`)).toBe(true);
      expect(ficha().queryByRole('tab', { name: 'Documentos' })).toBeNull();
    });
    expect(titulo()?.textContent).toBe('Ana fictícia');
    expect(ficha().queryByRole('button', { name: 'Anexar documento' })).toBeNull();
    // A prévia de Último registro, no topo, antecipa a mesma leitura do histórico.
    expect(chamadas.filter(({ pathname }) => pathname === `${base}/linha-tempo`)).toHaveLength(1);
    expect(chamadas.some(({ pathname }) => pathname === `${base}/plano`)).toBe(false);
  } finally {
    geometria.mockRestore();
  }
});

it('retira o atalho de anexar após negativa da seção e o recupera em outro caso', async () => {
  let negarDocumentos = false;
  const chamadas = preparar(`#paciente/${ana}/visao`, ({ pathname }) =>
    negarDocumentos && pathname === `${base}/documentos` ? recusa() : undefined,
  );
  await montarCascaParaTeste();
  await ficha().findAllByRole('button', { name: 'Anexar documento' });
  negarDocumentos = true;
  (await painel().findByRole('link', { name: 'Ver documentos' })).click();
  await vi.waitFor(() =>
    expect(document.getElementById('workspace-feedback')?.textContent).toContain(
      'Esta área não está liberada para o seu acesso',
    ),
  );
  expect(titulo()?.textContent).toBe('Ana fictícia');
  document.getElementById('ficha-aba-visao')?.click();
  await painel().findByRole('link', { name: 'Ver histórico completo' });
  expect(ficha().queryAllByRole('button', { name: 'Anexar documento' })).toHaveLength(0);
  expect(painel().queryByRole('link', { name: 'Ver documentos' })).toBeNull();
  expect(chamadas.filter(({ pathname }) => pathname === `${base}/documentos`)).toHaveLength(2);
  window.history.pushState(null, '', `#paciente/${bia}/visao`);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  await ficha().findByRole('heading', { name: 'Bia fictícia' });
  expect(ficha().getAllByRole('button', { name: 'Anexar documento' }).length).toBeGreaterThan(0);
});

it('descarta toda a Ficha quando o vínculo é recusado, sem usar a lista para autorizar', async () => {
  const chamadas = preparar(`#paciente/${ana}/visao`, ({ pathname }) =>
    pathname === `${base}/pendencias` || pathname === `${base}/vinculo` ? recusa() : undefined,
  );
  await montarCascaParaTeste();
  await vi.waitFor(() => {
    expect(location.hash).toBe('#carteira');
    expect(titulo()).toBeNull();
  });
  expect(chamadas.filter(({ pathname }) => pathname === `${base}/vinculo`)).toHaveLength(1);
  expect(document.getElementById('login-view')?.hidden).toBe(true);
});

it('consulta um só vínculo para recusas simultâneas e cancela a confirmação ao trocar de caso', async () => {
  let responder: ((resposta: Response) => void) | undefined;
  const chamadas = preparar(`#paciente/${ana}/visao`, ({ pathname }) => {
    if (pathname === `${base}/pendencias` || pathname === `${base}/rede-cuidado`) return recusa();
    if (pathname === `${base}/vinculo`)
      return new Promise<Response>((resolver) => {
        responder = resolver;
      });
  });
  await montarCascaParaTeste();
  await vi.waitFor(() => expect(responder).toBeDefined());
  window.history.pushState(null, '', `#paciente/${bia}/visao`);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  await ficha().findByRole('heading', { name: 'Bia fictícia' });
  responder?.(recusa());
  await vi.waitFor(() =>
    expect(ficha().getByRole('link', { name: 'Ver histórico completo' })).toBeDefined(),
  );
  expect(location.hash).toBe(`#paciente/${bia}/visao`);
  expect(chamadas.filter(({ pathname }) => pathname === `${base}/vinculo`)).toHaveLength(1);
});

it('a troca na mesma guia respeita rascunho e preserva foco movido para fora da Ficha', async () => {
  preparar(`#paciente/${ana}/visao`, ({ pathname }) =>
    pathname === `/api/casos/${ana}/etapa`
      ? envelope({
          etapa: null,
          versao: 0,
          pode_alterar: true,
          motivos_atencao: [],
        })
      : undefined,
  );
  await montarCascaParaTeste();
  (await ficha().findByRole('button', { name: 'Alterar etapa' })).click();
  const motivo = await ficha().findByLabelText('Motivo (opcional)');
  fireEvent.change(motivo, { target: { value: 'Motivo fictício ainda não gravado' } });
  const link = ficha().getByRole('link', { name: 'Ver histórico completo' });
  link.focus();
  await userEvent.setup().keyboard('{Enter}');
  const continuar = await within(document.body).findByRole('button', {
    name: 'Continuar nesta seção',
  });
  expect(location.hash).toBe(`#paciente/${ana}/visao`);
  continuar.click();
  await vi.waitFor(() => expect(continuar.isConnected).toBe(false));
  expect(ficha().getByDisplayValue('Motivo fictício ainda não gravado')).toBe(motivo);
  ficha().getByRole('button', { name: 'Cancelar' }).click();
  await vi.waitFor(() => expect(ficha().queryByLabelText('Motivo (opcional)')).toBeNull());

  const focoExterno = document.createElement('button');
  document.body.prepend(focoExterno);
  focoExterno.focus();
  fireEvent.click(link);
  await vi.waitFor(() => expect(location.hash).toBe(`#paciente/${ana}/linha-tempo`));
  expect(document.activeElement).toBe(focoExterno);
  window.history.back();
  await vi.waitFor(() => expect(location.hash).toBe(`#paciente/${ana}/visao`));
  expect(document.activeElement).toBe(focoExterno);
});

function adiarResposta() {
  let responder!: (value: Response) => void;
  const promessa = new Promise<Response>((resolver) => {
    responder = resolver;
  });
  return { promessa, responder };
}

function abrir(rota: string) {
  window.history.pushState(null, '', rota);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

it('descarta o histórico retido quando a Linha do tempo é negada e nunca repinta o conteúdo antigo', async () => {
  const novaPrevia = adiarResposta();
  let previa = 0;
  const antiga = {
    paciente_id: ana,
    papel: 'colaborador',
    proximo_cursor: null,
    itens: [
      {
        id: ana,
        fonte: 'diario',
        subtipo: null,
        tipo_evento: 'registro',
        registrado_em: '2026-12-02T15:00:00Z',
        aconteceu_em: null,
        autor_usuario_id: null,
        audiencia: 'equipe',
        versao: 1,
        registro_id: bia,
        objetivo_id: null,
        area: 'Área histórica fictícia',
        detalhe: {},
      },
    ],
  };
  preparar(`#paciente/${ana}/visao`, (url) => {
    if (url.pathname !== `${base}/linha-tempo`) return;
    if (url.searchParams.get('limite') !== '5') return recusa();
    return ++previa === 1 ? envelope(antiga) : novaPrevia.promessa;
  });
  await montarCascaParaTeste();
  await vi.waitFor(() => expect(ficha().getAllByText(/Área histórica fictícia/)).toHaveLength(2));
  const { clienteConsultas } = await import('./consultas.js');
  const previaRetida = () =>
    clienteConsultas
      .getQueryCache()
      .findAll()
      .find(
        ({ queryKey }) =>
          queryKey.includes('visao') && queryKey.includes(ana) && queryKey.includes('historico'),
      )?.state.data;
  expect(previaRetida()).toBeDefined();
  ficha().getByRole('link', { name: 'Ver histórico completo' }).click();
  await vi.waitFor(() => expect(previaRetida()).toBeUndefined());
  document.getElementById('ficha-aba-visao')?.click();
  await vi.waitFor(() =>
    expect(painel().getByRole('link', { name: 'Ver plano completo' })).toBeDefined(),
  );
  expect(painel().queryByText(/Área histórica fictícia/)).toBeNull();
  expect(previa).toBe(1);
  document.getElementById('ficha-voltar')?.click();
  await vi.waitFor(() => expect(location.hash).toBe('#carteira'));
  abrir(`#paciente/${ana}/visao`);
  await vi.waitFor(() => expect(previa).toBe(2));
  expect(painel().queryByText(/Área histórica fictícia/)).toBeNull();
  novaPrevia.responder(envelope({ ...antiga, itens: [] }));
  await painel().findByText('Nada registrado neste caso ainda.');
});

it('mantém o andamento no erro incerto do Plano e o invalida só após o recibo confirmado', async () => {
  const seguinte = adiarResposta();
  const andamento = `/api/casos/${ana}/andamento`;
  const barreira = '/api/plano/reserva/consultar';
  let leituras = 0;
  let consultas = 0;
  const chamadas = preparar(`#paciente/${ana}/visao`, ({ pathname }) => {
    if (pathname === andamento)
      return ++leituras === 1
        ? envelope({ andamento: { concluidos: 1, total: 2 } })
        : seguinte.promessa;
    if (pathname === `/api/casos/${ana}/etapa`)
      return envelope({ etapa: null, versao: 0, pode_alterar: true, motivos_atencao: [] });
    if (pathname === '/api/admin/campo-extra-plano') return envelope([]);
    if (pathname === barreira)
      return ++consultas === 1
        ? new Response(null, { status: 503 })
        : envelope({
            epoca: 2,
            reserva: null,
            resultado_pendente: {
              resultado: 'confirmada',
              recibo_id: ana,
              reserva_id: bia,
              paciente_id: ana,
              objetivo_id: bia,
            },
          });
  });
  await montarCascaParaTeste();
  await ficha().findByText('1 de 2 objetivos vigentes atingidos');
  const { clienteConsultas } = await import('./consultas.js');
  const retido = () =>
    clienteConsultas
      .getQueryCache()
      .findAll()
      .find(
        ({ queryKey }) =>
          queryKey.includes('visao') && queryKey.includes(ana) && queryKey.includes('andamento'),
      )?.state.data;
  expect(retido()).toBeDefined();
  ficha().getByRole('link', { name: 'Ver plano completo' }).click();
  (await ficha().findByRole('button', { name: 'Montar o primeiro objetivo' })).click();
  await ficha().findByText('Não foi possível conferir agora. Tente novamente.');
  const conferir = await ficha().findByRole('button', { name: 'Continuar' });
  expect(retido()).toBeDefined();
  conferir.click();
  await ficha().findByText(/O objetivo enviado antes foi salvo/);
  expect(retido()).toBeUndefined();
  expect(leituras).toBe(1);
  document.getElementById('ficha-aba-visao')?.click();
  await vi.waitFor(() => expect(leituras).toBe(2));
  expect(painel().queryByText('1 de 2 objetivos vigentes atingidos')).toBeNull();
  seguinte.responder(envelope({ andamento: { concluidos: 1, total: 3 } }));
  await painel().findByText('1 de 3 objetivos vigentes atingidos');
  expect(
    chamadas
      .filter(({ pathname }) => pathname.startsWith('/api/plano/reserva/'))
      .map(({ pathname }) => pathname),
  ).toEqual([barreira, barreira]);
});

it('a Etapa só invalida a lista rica e a distribuição após o reenvio confirmado', async () => {
  vi.stubEnv('VITE_FFCM_LISTA_CASOS_RICA', 'true');
  let posts = 0;
  let listas = 0;
  let agregados = 0;
  const listaNova = adiarResposta();
  const agregadoNovo = adiarResposta();
  const distribuicao = (nova: boolean) => ({
    total: 1,
    sem_etapa: nova ? 0 : 1,
    etapas: etapaCasoSchema.options.map((etapa) => ({
      etapa,
      quantidade: Number(nova && etapa === 'planejamento'),
    })),
  });
  const pagina = (nova: boolean) => ({
    itens: [
      { ...pessoa(ana, 'Ana fictícia'), codigo: 'CASO-0123', etapa: nova ? 'planejamento' : null },
    ],
    proximo_cursor: null,
  });
  preparar(
    '#carteira',
    ({ pathname }, init) => {
      if (pathname === '/api/pacientes/casos')
        return ++listas === 1 ? envelope(pagina(false)) : listaNova.promessa;
      if (pathname === '/api/carteira/distribuicao-etapas')
        return ++agregados === 1 ? envelope(distribuicao(false)) : agregadoNovo.promessa;
      if (pathname === `/api/casos/${ana}/etapa`) {
        if (init.method === 'POST') {
          if (++posts === 1) return new Response(null, { status: 503 });
          return envelope({ etapa: 'planejamento', versao: 1 });
        }
        return envelope({
          etapa: posts === 2 ? 'planejamento' : null,
          versao: posts === 2 ? 1 : 0,
          pode_alterar: true,
          motivos_atencao: [],
        });
      }
    },
    true,
  );
  await montarCascaParaTeste();
  const { clienteConsultas } = await import('./consultas.js');
  const retidas = () =>
    clienteConsultas
      .getQueryCache()
      .findAll()
      .filter(
        ({ queryKey, state }) =>
          queryKey.includes('carteira') && queryKey.includes('rica') && state.data !== undefined,
      );
  await vi.waitFor(() => expect(retidas()).toHaveLength(2));
  abrir(`#paciente/${ana}/visao`);
  (await ficha().findByRole('button', { name: 'Alterar etapa' })).click();
  fireEvent.change(await ficha().findByRole('combobox', { name: 'Nova etapa' }), {
    target: { value: 'planejamento' },
  });
  ficha().getByRole('button', { name: 'Salvar etapa' }).click();
  const conferir = await ficha().findByRole('button', { name: 'Conferir a mesma solicitação' });
  expect(retidas()).toHaveLength(2);
  conferir.click();
  await ficha().findByText('Etapa registrada.');
  expect(retidas()).toHaveLength(0);
  expect({ listas, agregados, posts }).toEqual({ listas: 1, agregados: 1, posts: 2 });
  document.getElementById('ficha-voltar')?.click();
  await vi.waitFor(() => expect(listas).toBe(2));
  expect(retidas()).toHaveLength(0);
  listaNova.responder(envelope(pagina(true)));
  await vi.waitFor(() => expect(agregados).toBe(2));
  agregadoNovo.responder(envelope(distribuicao(true)));
  await vi.waitFor(() => expect(retidas()).toHaveLength(2));
});

it.each(['mantido', 'vinculo negado', 'alçada retirada'] as const)(
  'mantém a Ficha neutra no retorno da aba com acesso %s e resolve a intenção no mesmo caso',
  async (destino) => {
    onTestFinished(() => {
      Reflect.deleteProperty(document, 'hidden');
    });
    const primeiraGravacao = adiarResposta();
    const novaSessao = adiarResposta();
    const novoVinculo = adiarResposta();
    const vinculoDoAndamento = adiarResposta();
    const novaEtapa = adiarResposta();
    const novoAndamento = adiarResposta();
    const enviadas: { chave: string | null; corpo: BodyInit | null | undefined }[] = [];
    const etapa = `/api/casos/${ana}/etapa`;
    const andamento = `/api/casos/${ana}/andamento`;
    const historico = `${etapa}/historico`;
    const dadosSessao = {
      session_id: sessao,
      usuario: { id: ana, perfil: 'profissional', ativo: true, versao: 1 },
      capacidades: [],
    };
    const inicial = { etapa: null, versao: 0, pode_alterar: true, motivos_atencao: [] };
    let retornando = false;
    let vinculos = 0;
    let etapas = 0;
    let andamentos = 0;
    let historicos = 0;
    const chamadas = preparar(`#paciente/${ana}/visao`, ({ pathname }, init) => {
      if (pathname === '/api/sessao' && retornando) return novaSessao.promessa;
      if (pathname === `${base}/vinculo`) {
        return ++vinculos === 1 ? novoVinculo.promessa : vinculoDoAndamento.promessa;
      }
      if (pathname === andamento) {
        if (++andamentos === 1) return envelope({ andamento: { concluidos: 2, total: 4 } });
        return novoAndamento.promessa;
      }
      if (pathname === historico) {
        historicos++;
        return envelope({ itens: [], proxima_versao: null });
      }
      if (pathname === etapa) {
        if (init.method === 'POST') {
          enviadas.push({
            chave: new Headers(init.headers).get('x-chave-idempotencia'),
            corpo: init.body,
          });
          return enviadas.length === 1
            ? primeiraGravacao.promessa
            : envelope({ etapa: 'planejamento', versao: 1 });
        }
        etapas++;
        if (!retornando) return envelope(inicial);
        return etapas === 2
          ? novaEtapa.promessa
          : envelope({ ...inicial, etapa: 'planejamento', versao: 1 });
      }
    });
    await montarCascaParaTeste();
    await ficha().findByText('2 de 4 objetivos vigentes atingidos');
    ficha().getByRole('button', { name: 'Ver histórico de etapas' }).click();
    await ficha().findByText('Nenhuma mudança de etapa registrada.');
    ficha().getByRole('button', { name: 'Alterar etapa' }).click();
    fireEvent.change(await ficha().findByRole('combobox', { name: 'Nova etapa' }), {
      target: { value: 'planejamento' },
    });
    const texto = 'Motivo fictício preservado no mesmo caso';
    fireEvent.change(ficha().getByLabelText('Motivo (opcional)'), { target: { value: texto } });
    ficha().getByRole('button', { name: 'Salvar etapa' }).click();
    await vi.waitFor(() => expect(enviadas).toHaveLength(1));

    function visibilidade(oculta: boolean) {
      Object.defineProperty(document, 'hidden', { configurable: true, value: oculta });
      document.dispatchEvent(new Event('visibilitychange'));
    }
    const ocultou = () => document.getElementById('patients-view')?.hidden;
    visibilidade(true);
    expect(ocultou()).toBe(true);
    primeiraGravacao.responder(new Response(null, { status: 503 }));
    retornando = true;
    visibilidade(false);
    await vi.waitFor(() =>
      expect(chamadas.filter(({ pathname }) => pathname === '/api/sessao')).toHaveLength(2),
    );
    expect(ocultou()).toBe(true);
    expect(vinculos).toBe(0);
    expect(etapas).toBe(1);
    novaSessao.responder(envelope(dadosSessao));
    await vi.waitFor(() => expect(vinculos).toBe(1));
    expect(ocultou()).toBe(true);
    expect(etapas).toBe(1);
    novoVinculo.responder(destino === 'vinculo negado' ? recusa() : envelope({ paciente_id: ana }));

    if (destino === 'vinculo negado') {
      await vi.waitFor(() => expect(location.hash).toBe('#carteira'));
      expect(titulo()).toBeNull();
      expect(document.getElementById('login-view')?.hidden).toBe(true);
      expect(etapas).toBe(1);
      expect(enviadas).toHaveLength(1);
      return;
    }
    await vi.waitFor(() => expect(etapas).toBe(2));
    expect(ocultou()).toBe(true);
    expect(enviadas).toHaveLength(1);
    novaEtapa.responder(
      envelope({
        ...inicial,
        etapa: 'planejamento',
        versao: 1,
        pode_alterar: destino === 'mantido',
      }),
    );
    await vi.waitFor(() => expect(ocultou()).toBe(false));
    await vi.waitFor(() => expect(andamentos).toBe(2));
    expect(ficha().queryByText('2 de 4 objetivos vigentes atingidos')).toBeNull();
    expect(ficha().queryByRole('region', { name: 'Histórico de etapas' })).toBeNull();
    expect(historicos).toBe(1);
    if (destino === 'alçada retirada') {
      expect(ficha().queryByLabelText('Motivo (opcional)')).toBeNull();
      expect(ficha().queryByRole('button', { name: 'Conferir a mesma solicitação' })).toBeNull();
      expect(ficha().queryByRole('button', { name: 'Alterar etapa' })).toBeNull();
      expect(enviadas).toHaveLength(1);
      novoAndamento.responder(envelope({ andamento: null }));
      return;
    }
    const conferir = await ficha().findByRole('button', { name: 'Conferir a mesma solicitação' });
    expect(ficha().getByDisplayValue(texto)).toBeDefined();
    expect(enviadas).toHaveLength(1);
    novoAndamento.responder(recusa());
    await vi.waitFor(() => expect(vinculos).toBe(2));
    expect(ficha().getByRole('button', { name: 'Conferir a mesma solicitação' })).toBe(conferir);
    vinculoDoAndamento.responder(envelope({ paciente_id: ana }));
    const regiao = within(ficha().getByRole('region', { name: 'Andamento do plano' }));
    await regiao.findByText('Esta área não está disponível para o seu acesso.');
    expect(regiao.queryByText('2 de 4 objetivos vigentes atingidos')).toBeNull();
    expect(location.hash).toBe(`#paciente/${ana}/visao`);
    expect(ficha().getByRole('button', { name: 'Conferir a mesma solicitação' })).toBe(conferir);
    ficha().getByRole('button', { name: 'Ver histórico de etapas' }).click();
    await vi.waitFor(() => expect(historicos).toBe(2));
    conferir.click();
    await ficha().findByText('Etapa registrada.');
    expect(enviadas).toHaveLength(2);
    expect(enviadas[0]?.chave).toBeTruthy();
    expect(enviadas[1]).toEqual(enviadas[0]);
    expect(JSON.parse(String(enviadas[1]?.corpo))).toEqual({
      etapa: 'planejamento',
      versao_esperada: 0,
      motivo: texto,
    });
  },
);

it('fecha a Ficha se a recusa de Documentos também recusa o vínculo', async () => {
  const chamadas = preparar(`#paciente/${ana}/documentos`, ({ pathname }) =>
    pathname === `${base}/documentos` || pathname === `${base}/vinculo` ? recusa() : undefined,
  );
  await montarCascaParaTeste();
  await vi.waitFor(() => {
    expect(location.hash).toBe('#carteira');
    expect(titulo()).toBeNull();
  });
  expect(document.getElementById('login-view')?.hidden).toBe(true);
  expect(chamadas.filter(({ pathname }) => pathname === `${base}/vinculo`)).toHaveLength(1);
  expect(chamadas.some(({ pathname }) => pathname.startsWith('/api/casos/'))).toBe(false);
});

it('a revisão confirmada do Plano invalida apenas o andamento do caso alterado', async () => {
  const andamento = `/api/casos/${ana}/andamento`;
  const respostaAtualizada = adiarResposta();
  const objetivo = {
    objetivo_id: bia,
    versao: 1,
    visibilidade: 'interna',
    ator_usuario_id: ana,
    data: '2026-12-02T15:00:00Z',
    objetivo: {
      descricao: 'Objetivo fictício revisável',
      area: 'Cuidado',
      responsavel: 'Equipe',
      situacaoInicial: 'Inicial',
      observacaoProgresso: 'Observação',
      dataRevisao: '2026-12-02',
      estado: 'proposto',
    },
  };
  let revisoes = 0;
  let leituras = 0;
  preparar(`#paciente/${ana}/visao`, ({ pathname }, init) => {
    if (pathname === andamento)
      return ++leituras === 1
        ? envelope({ andamento: { concluidos: 0, total: 1 } })
        : respostaAtualizada.promessa;
    if (pathname === '/api/admin/campo-extra-plano') return envelope([]);
    if (pathname === `${base}/plano`)
      return envelope({ itens: [{ ...objetivo, versao: 1 + revisoes }], proximo_cursor: null });
    if (pathname === `${base}/plano/${bia}` && init.method === 'PATCH') {
      revisoes++;
      return envelope({ ...objetivo, versao: 2 });
    }
  });
  await montarCascaParaTeste();
  await ficha().findByText('0 de 1 objetivos vigentes atingidos');
  const { clienteConsultas, chaveDaSessao } = await import('./consultas.js');
  const outroCaso = chaveDaSessao(
    { usuario_id: ana, session_id: sessao },
    'visao',
    bia,
    'andamento',
    'prova',
  );
  clienteConsultas.setQueryData(outroCaso, { andamento: null });
  ficha().getByRole('link', { name: 'Ver plano completo' }).click();
  (await ficha().findByRole('button', { name: 'Revisar objetivo' })).click();
  const motivo = ficha().getByLabelText('Motivo da revisão') as HTMLTextAreaElement;
  fireEvent.input(motivo, { target: { value: 'Revisão fictícia' } });
  motivo.form?.requestSubmit();
  await vi.waitFor(() => expect(revisoes).toBe(1));
  await vi.waitFor(() => expect(ficha().queryByLabelText('Motivo da revisão')).toBeNull());
  expect(clienteConsultas.getQueryData(outroCaso)).toEqual({ andamento: null });
  expect(leituras).toBe(1);
  document.getElementById('ficha-aba-visao')?.click();
  await vi.waitFor(() => expect(leituras).toBe(2));
  expect(painel().queryByText('0 de 1 objetivos vigentes atingidos')).toBeNull();
  respostaAtualizada.responder(envelope({ andamento: { concluidos: 1, total: 1 } }));
  await painel().findByText('1 de 1 objetivos vigentes atingidos');
});

/* Volta ao app (item 8 do plano de otimização de 03/12/2026): com a intenção de Etapa pendente,
 * os blocos da Visão já lidos sobrevivem à ocultação e à volta em menos de 60 s (a tela só
 * reaparece depois da sessão, do vínculo e da Etapa reconfirmados, como provado acima). Oculta
 * por 60 s ou mais, a volta os descarta antes de revalidar, conservando a Etapa e o andamento. */
it.each([
  ['leitura recente', 0, 30_000, true],
  ['leitura vencida antes de ocultar', 61_000, 0, true],
  ['aba oculta por mais de 60 s', 0, 61_000, false],
] as const)('Visão com Etapa pendente: %s', async (_rotulo, idadeAntes, oculta, conserva) => {
  onTestFinished(() => {
    Reflect.deleteProperty(document, 'hidden');
  });
  const gravacao = adiarResposta();
  const novaSessao = adiarResposta();
  const novaLeitura = adiarResposta();
  let retornando = false;
  const etapa = `/api/casos/${ana}/etapa`;
  const chamadas = preparar(`#paciente/${ana}/visao`, ({ pathname }, init) => {
    if (pathname === '/api/sessao' && retornando) return novaSessao.promessa;
    if (pathname === `${base}/pendencias` && retornando) return novaLeitura.promessa;
    if (pathname === `/api/casos/${ana}/andamento`)
      return envelope({ andamento: { concluidos: 2, total: 4 } });
    if (pathname === `${etapa}/historico`) return envelope({ itens: [], proxima_versao: null });
    if (pathname === etapa) {
      if (init.method === 'POST') return gravacao.promessa;
      return envelope({ etapa: null, versao: 0, pode_alterar: true, motivos_atencao: [] });
    }
  });
  await montarCascaParaTeste();
  await ficha().findByText('2 de 4 objetivos vigentes atingidos');
  const mensagemPendencias = 'Nenhuma pendência em aberto.';
  await painel().findByText(mensagemPendencias);
  const { clienteConsultas } = await import('./consultas.js');
  // A Etapa e o andamento sustentam a intenção no mesmo caso e nunca são descartados aqui.
  const blocos = (conservados: boolean) =>
    clienteConsultas
      .getQueryCache()
      .findAll()
      .filter(
        ({ queryKey, state }) =>
          queryKey.includes('visao') &&
          queryKey.includes(ana) &&
          (queryKey.includes('andamento') || queryKey.includes('etapa-atual')) === conservados &&
          state.data !== undefined,
      );
  await vi.waitFor(() => expect(blocos(false).length).toBeGreaterThan(0));
  const lidos = blocos(false).length;
  ficha().getByRole('button', { name: 'Alterar etapa' }).click();
  fireEvent.change(await ficha().findByRole('combobox', { name: 'Nova etapa' }), {
    target: { value: 'planejamento' },
  });
  ficha().getByRole('button', { name: 'Salvar etapa' }).click();

  const visibilidade = (valor: boolean) => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: valor });
    document.dispatchEvent(new Event('visibilitychange'));
  };
  const agora = Date.now();
  const relogio = vi.spyOn(Date, 'now').mockReturnValue(agora + idadeAntes);
  onTestFinished(() => relogio.mockRestore());
  visibilidade(true);
  expect(document.getElementById('patients-view')?.hidden).toBe(true);
  expect(blocos(false)).toHaveLength(lidos);
  gravacao.responder(new Response(null, { status: 503 }));
  retornando = true;
  relogio.mockReturnValue(agora + idadeAntes + oculta);
  const antesDaVolta = chamadas.length;
  visibilidade(false);
  // A conferência roda antes de revalidar: a sessão ainda não respondeu.
  expect(document.getElementById('patients-view')?.hidden).toBe(true);
  expect(blocos(false)).toHaveLength(conserva ? lidos : 0);
  expect(blocos(true).length).toBeGreaterThan(0);
  novaSessao.responder(
    envelope({
      session_id: sessao,
      usuario: { id: ana, perfil: 'profissional', ativo: true, versao: 1 },
      capacidades: [],
    }),
  );
  await vi.waitFor(() => {
    expect(document.getElementById('patients-view')?.hidden).toBe(false);
    expect(chamadas.slice(antesDaVolta).map(({ pathname }) => pathname)).toContain(
      `${base}/pendencias`,
    );
  });
  expect(painel().queryByText(mensagemPendencias)).toBeNull();
  novaLeitura.responder(
    envelope({
      paciente_id: ana,
      estado: 'em_dia',
      acordo: null,
      ultima_atualizacao_em: null,
      pendencias: [],
      perfil_escrita_acordo: false,
    }),
  );
  await painel().findByText(mensagemPendencias);
});

const telaLigada = (blocos: Record<string, unknown> = {}) => {
  const corpo = {
    versao: 1,
    paciente_id: ana,
    perfil: 'profissional',
    gere_caso: false,
    cabecalho: { nome: 'Ana fictícia', nome_preferencia: null },
    blocos: {
      retrato: { estado: 'ok', dados: { foto: null } },
      etapa: {
        estado: 'ok',
        dados: { etapa: 'diagnostico', versao: 1, pode_alterar: false, motivos_atencao: [] },
      },
      andamento: { estado: 'ok', dados: { andamento: null } },
      pendencias: {
        estado: 'ok',
        dados: {
          paciente_id: ana,
          estado: 'em_dia',
          acordo: null,
          ultima_atualizacao_em: null,
          pendencias: [],
          perfil_escrita_acordo: false,
        },
      },
      linha_tempo: {
        estado: 'ok',
        dados: { paciente_id: ana, papel: 'colaborador', itens: [], proximo_cursor: null },
      },
      documentos: { estado: 'ok', dados: [] },
    },
    sob_demanda: ['plano', 'rede', 'anamnese', 'relatos', 'documentos', 'tarefas'],
  };
  return { ...corpo, blocos: { ...corpo.blocos, ...blocos } };
};
const blocosLigados = () => ({
  versao: 1,
  paciente_id: ana,
  blocos: {
    plano: { estado: 'ok', dados: { itens: [], mais: false } },
    rede: { estado: 'ok', dados: null },
    tarefas: { estado: 'ok', dados: [] },
    anamnese: { estado: 'ok', dados: null },
    relatos: { estado: 'ok', dados: [] },
  },
});
/** Dublê da tela ligada; `undefined` deixa o pedido com as outras regras. */
const responderTela = (pathname: string, blocos: Record<string, unknown> = {}) =>
  pathname === `/api/telas/ficha/${ana}`
    ? envelope(telaLigada(blocos))
    : pathname === `/api/telas/ficha/${ana}/blocos`
      ? envelope(blocosLigados())
      : undefined;

it('com a tela ligada, a Visão lê a primeira dobra e os blocos de baixo em dois pedidos', async () => {
  const blocosAntigos = [
    'retrato-equipe',
    'pendencias',
    'linha-tempo',
    'documentos',
    'plano',
    'rede-cuidado',
    'tarefas',
    'anamnese',
    'previa-relatos',
  ].map((sufixo) => `${base}/${sufixo}`);
  const chamadas = preparar(`#paciente/${ana}/visao`, ({ pathname }) => responderTela(pathname));
  await montarCascaParaTeste();
  await vi.waitFor(() => {
    expect(chamadas.some(({ pathname }) => pathname === `/api/telas/ficha/${ana}/blocos`)).toBe(
      true,
    );
    expect(painel().getByText('A equipe ainda não registrou a história do cuidado.')).toBeDefined();
  });
  const caminhos = chamadas.map(({ pathname }) => pathname);
  expect(caminhos.filter((c) => c === `/api/telas/ficha/${ana}`)).toHaveLength(1);
  expect(caminhos.filter((c) => c === `/api/telas/ficha/${ana}/blocos`)).toHaveLength(1);
  expect(caminhos.filter((c) => blocosAntigos.includes(c))).toEqual([]);
  expect(caminhos.some((c) => c.startsWith('/api/casos/'))).toBe(false);
  expect(titulo()?.textContent).toBe('Ana fictícia');
});

it('com a tela ligada, a recusa da tela derruba a Visão uma vez, pela confirmação de vínculo', async () => {
  const chamadas = preparar(`#paciente/${ana}/visao`, ({ pathname }) =>
    pathname.startsWith('/api/telas/') || pathname === `${base}/vinculo` ? recusa() : undefined,
  );
  await montarCascaParaTeste();
  await vi.waitFor(() => expect(location.hash).toBe('#carteira'));
  expect(titulo()).toBeNull();
  const caminhos = chamadas.map(({ pathname }) => pathname);
  expect(caminhos.filter((c) => c === `${base}/vinculo`)).toHaveLength(1);
  expect(caminhos.filter((c) => c === `/api/telas/ficha/${ana}`)).toHaveLength(1);
  expect(
    caminhos.some((c) => /\/(pendencias|linha-tempo|documentos|plano|anamnese)$/.test(c)),
  ).toBe(false);
});

it('com a tela ligada, Documentos sem permissão tira o atalho de anexar, sem pedir a rota', async () => {
  const chamadas = preparar(`#paciente/${ana}/visao`, ({ pathname }) =>
    responderTela(pathname, { documentos: { estado: 'sem_permissao' } }),
  );
  await montarCascaParaTeste();
  await vi.waitFor(() =>
    expect(painel().getByRole('link', { name: 'Ver histórico completo' })).toBeDefined(),
  );
  await vi.waitFor(() =>
    expect(ficha().queryAllByRole('button', { name: 'Anexar documento' })).toHaveLength(0),
  );
  expect(titulo()?.textContent).toBe('Ana fictícia');
  expect(chamadas.some(({ pathname }) => pathname === `${base}/documentos`)).toBe(false);
});

it('com a tela ligada, bloco com erro mostra o erro só nele e a nova tentativa vai à rota dele', async () => {
  const chamadas = preparar(`#paciente/${ana}/visao`, ({ pathname }) =>
    responderTela(pathname, { pendencias: { estado: 'erro' } }),
  );
  await montarCascaParaTeste();
  const bloco = () => document.querySelector<HTMLElement>('[data-bloco="pendencias"]');
  await vi.waitFor(() => expect(bloco()?.textContent).toContain('Este bloco não foi carregado.'));
  expect(painel().getByText('Nada registrado neste caso ainda.')).toBeDefined();
  expect(chamadas.some(({ pathname }) => pathname === `${base}/pendencias`)).toBe(false);
  within(bloco() as HTMLElement)
    .getByRole('button', { name: 'Tentar novamente' })
    .click();
  await vi.waitFor(() =>
    expect(bloco()?.textContent).not.toContain('Este bloco não foi carregado.'),
  );
  expect(chamadas.filter(({ pathname }) => pathname === `${base}/pendencias`)).toHaveLength(1);
  expect(chamadas.filter(({ pathname }) => pathname === `/api/telas/ficha/${ana}`)).toHaveLength(1);
});

function prepararCadastroGuiado(
  rota: string,
  papel: 'titular' | 'atuo' | (() => 'titular' | 'atuo'),
  fonte?: (caminho: string) => Response | Promise<Response> | undefined,
) {
  return preparar(rota, ({ pathname }) => {
    const resposta = fonte?.(pathname);
    if (resposta) return resposta;
    if (pathname === '/api/sessao')
      return envelope({
        session_id: sessao,
        usuario: {
          id: bia,
          perfil: 'profissional',
          funcao: 'case_manager',
          ativo: true,
          versao: 1,
        },
        capacidades: [],
      });
    if (pathname === '/api/meus-casos')
      return envelope({
        motivos_disponiveis: false,
        revisao_disponivel: false,
        casos: [
          {
            paciente_id: ana,
            paciente_nome: 'Ana fictícia',
            papel: typeof papel === 'function' ? papel() : papel,
          },
        ],
      });
    if (pathname.endsWith('/contexto-cuidado') || pathname.endsWith('/saude'))
      return envelope(null);
    if (pathname === '/api/documentos/disponibilidade') return envelope({ categorias: ['Termo'] });
    return undefined;
  });
}

it('pula um passo e retoma a pendência pela Visão em um caso do CM titular', async () => {
  prepararCadastroGuiado(`#paciente/${ana}/cadastro-guiado/responsaveis`, 'titular');
  await montarCascaParaTeste();
  await vi.waitFor(() =>
    expect(painel().getByRole('heading', { name: 'Responsáveis e rede próxima' })).toBeDefined(),
  );
  expect(document.activeElement?.id).toBe('cadastro-guiado-titulo');
  fireEvent.click(painel().getByRole('button', { name: 'Pular por agora' }));
  await vi.waitFor(() =>
    expect(painel().getByRole('heading', { name: 'Consentimentos e autorizações' })).toBeDefined(),
  );
  expect(location.hash).toBe(`#paciente/${ana}/cadastro-guiado/consentimentos`);
  fireEvent.click(painel().getByRole('button', { name: 'Sair e continuar depois' }));
  const continuar = await vi.waitFor(() =>
    painel().getByRole('link', { name: 'Continuar cadastro' }),
  );
  expect(continuar.getAttribute('href')).toBe(`#paciente/${ana}/cadastro-guiado/responsaveis`);
  expect(painel().getByRole('progressbar')).toHaveProperty('value', 0);
});

it('recusa a rota clínica do guia para profissional vinculada sem titularidade', async () => {
  prepararCadastroGuiado(`#paciente/${ana}/cadastro-guiado/responsaveis`, 'atuo');
  await montarCascaParaTeste();
  await vi.waitFor(() =>
    expect(document.getElementById('workspace-feedback')?.textContent).toContain(
      'Você não tem acesso a esta seção.',
    ),
  );
  expect(location.hash).toBe(`#paciente/${ana}/visao`);
  expect(painel().queryByRole('button', { name: 'Pular por agora' })).toBeNull();
  expect(painel().queryByRole('link', { name: 'Continuar cadastro' })).toBeNull();
});

it('continua navegável após revalidar a sessão e preserva a Visão após perder a titularidade', async () => {
  let papel: 'titular' | 'atuo' = 'titular';
  prepararCadastroGuiado(`#paciente/${ana}/cadastro-guiado/responsaveis`, () => papel);
  onTestFinished(() => {
    Reflect.deleteProperty(document, 'hidden');
  });
  const ocultar = (valor: boolean) => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: valor });
    document.dispatchEvent(new Event('visibilitychange'));
  };
  const area = document.getElementById('patients-view');
  await montarCascaParaTeste();
  await vi.waitFor(() =>
    expect(painel().getByRole('heading', { name: 'Responsáveis e rede próxima' })).toBeDefined(),
  );
  ocultar(true);
  expect(area?.hidden).toBe(true);
  ocultar(false);
  await vi.waitFor(() => expect(area?.hidden).toBe(false));
  const pular = await vi.waitFor(() => painel().getByRole('button', { name: 'Pular por agora' }));
  fireEvent.click(pular);
  await vi.waitFor(() =>
    expect(location.hash).toBe(`#paciente/${ana}/cadastro-guiado/consentimentos`),
  );
  await vi.waitFor(() =>
    expect(painel().getByRole('heading', { name: 'Consentimentos e autorizações' })).toBeDefined(),
  );
  papel = 'atuo';
  ocultar(true);
  ocultar(false);
  await vi.waitFor(() => {
    expect(area?.hidden).toBe(false);
    expect(location.hash).toBe(`#paciente/${ana}/visao`);
    expect(painel().getByRole('heading', { name: 'Visão do caso' })).toBeDefined();
  });
  expect(document.getElementById('workspace-feedback')?.textContent).toContain(
    'Você não tem acesso a esta seção.',
  );
  expect(painel().queryByRole('link', { name: 'Continuar cadastro' })).toBeNull();
});

function prepararRepasse(
  inicial: string,
  responsaveis: () => Promise<Response> | Response,
  opcoes: {
    bff?: boolean;
    papel?: () => 'titular' | 'atuo';
    estado?: () => string;
    fonte?: (caminho: string) => Response | undefined;
  } = {},
) {
  // Próximos passos consulta a mesma rota de responsáveis para identificar a equipe.
  // Deixe esse bloco fora da vista para isolar as duas leituras do repasse do cadastro.
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  const geometria = vi
    .spyOn(Element.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: Element) {
      return new DOMRect(0, this.matches('[data-bloco="tarefas"]') ? 3000 : 0, 200, 100);
    });
  onTestFinished(() => geometria.mockRestore());
  return prepararCadastroGuiado(`#paciente/${ana}/visao`, opcoes.papel ?? 'titular', (caminho) => {
    const resposta = opcoes.fonte?.(caminho) ?? (opcoes.bff ? responderTela(caminho) : undefined);
    if (resposta) return resposta;
    const estado = opcoes.estado?.() ?? inicial;
    if (caminho === `${base}/tarefas/responsaveis`) return responsaveis();
    if (caminho === `${base}/tarefas`)
      return envelope([
        {
          tarefa_id: ana,
          versao: 3,
          ator_usuario_id: ana,
          data: '2026-01-01T10:00:00Z',
          tarefa: {
            estado,
            descricao: 'Texto fictício da tarefa',
            prazo: '2030-01-01',
            prioridade: 'media',
            ...(estado === 'concluida' ? { acaoRealizada: 'Feito' } : {}),
          },
        },
      ]);
    return undefined;
  });
}

const atribuicao = {
  tarefa_id: ana,
  responsavel_usuario_id: bia,
  com_acesso: true,
  versao: 1,
  atribuida_em: new Date(Date.now() - 7200000).toISOString(),
};
const respostaAtribuicao = (item = atribuicao) =>
  envelope({ pode_atribuir: true, atribuicoes: [item], contas: [] });

it.each([true, false])(
  'mantém a retomada e só mostra o repasse reconfirmado (BFF %s)',
  async (bff) => {
    const resposta = adiarResposta();
    const confirmacao = adiarResposta();
    const consultar = vi
      .fn()
      .mockReturnValueOnce(resposta.promessa)
      .mockReturnValueOnce(confirmacao.promessa);
    const chamadas = prepararRepasse('em_andamento', consultar, { bff });
    await montarCascaParaTeste();
    // Aguarde a abertura assíncrona da ficha antes de medir a reconfirmação.
    await vi.waitFor(() => expect(consultar).toHaveBeenCalledTimes(1), { timeout: 4_000 });
    const continuar = await vi.waitFor(
      () => painel().getByRole('link', { name: 'Continuar cadastro' }),
      { timeout: 4_000 },
    );
    continuar.focus();
    const resumo = painel().getByRole('region', { name: 'Cadastro do caso' });
    expect(resumo.textContent).not.toContain('Atribuída');
    const inicio = chamadas.length;
    resposta.responder(respostaAtribuicao());
    await vi.waitFor(() => expect(consultar).toHaveBeenCalledTimes(2));
    expect(chamadas.slice(inicio).map(({ pathname }) => pathname)).toEqual(
      expect.arrayContaining(['/api/meus-casos', `${base}/vinculo`, `${base}/tarefas`]),
    );
    expect(chamadas.some(({ pathname }) => pathname === `/api/telas/ficha/${ana}/blocos`)).toBe(
      bff,
    );
    expect(resumo.textContent).not.toContain('Atribuída');
    confirmacao.responder(respostaAtribuicao());
    await vi.waitFor(() =>
      expect(resumo.textContent).toContain(
        'Completar o cadastro do caso · Em andamento · Atribuída a você há 2 h',
      ),
    );
    expect(consultar).toHaveBeenCalledTimes(2);
    expect(resumo.querySelector('time')?.dateTime).toBe(atribuicao.atribuida_em);
    expect(resumo.querySelector('time')?.textContent).toContain('horário de Brasília');
    expect(resumo.textContent).not.toContain('Texto fictício');
    expect(document.activeElement).toBe(continuar);
  },
);

it('descarta a atribuição tardia da visita anterior após sair e voltar à Visão', async () => {
  const resposta = adiarResposta();
  const nova = adiarResposta();
  const consultar = vi
    .fn()
    .mockReturnValueOnce(resposta.promessa)
    .mockReturnValueOnce(nova.promessa);
  const chamadas = prepararRepasse('pendente', consultar);
  await montarCascaParaTeste();
  await vi.waitFor(() => expect(consultar).toHaveBeenCalledTimes(1));
  fireEvent.click(painel().getByRole('link', { name: 'Continuar cadastro' }));
  const sair = await vi.waitFor(() =>
    painel().getByRole('button', { name: 'Sair e continuar depois' }),
  );
  fireEvent.click(sair);
  await vi.waitFor(() => expect(consultar).toHaveBeenCalledTimes(2));
  const inicio = chamadas.length;
  resposta.responder(respostaAtribuicao());
  nova.responder(recusa());
  await vi.waitFor(() =>
    expect(chamadas.slice(inicio).map(({ pathname }) => pathname)).toContain(`${base}/vinculo`),
  );
  expect(consultar).toHaveBeenCalledTimes(2);
  expect(painel().getByRole('region', { name: 'Cadastro do caso' }).textContent).not.toContain(
    'Atribuída',
  );
  expect(painel().getByRole('link', { name: 'Continuar cadastro' })).toBeDefined();
});

it.each(['concluida', 'cancelada'])('não consulta atribuição da tarefa %s', async (estado) => {
  const consultar = vi.fn(() => respostaAtribuicao());
  prepararRepasse(estado, consultar);
  await montarCascaParaTeste();
  await vi.waitFor(() => expect(painel().getByRole('progressbar')).toHaveProperty('value', 1), {
    timeout: 4_000,
  });
  expect(consultar).not.toHaveBeenCalled();
});

it.each(['titularidade', 'conclusão', 'reatribuição', 'revogação'])(
  'descarta o repasse após mudança durante a consulta de responsáveis (%s)',
  async (mudanca) => {
    const resposta = adiarResposta();
    let mudou = false;
    const consultar = vi
      .fn()
      .mockReturnValueOnce(resposta.promessa)
      .mockImplementation(() =>
        respostaAtribuicao({ ...atribuicao, versao: mudanca === 'reatribuição' ? 2 : 1 }),
      );
    const chamadas = prepararRepasse('pendente', consultar, {
      papel: () => (mudou && mudanca === 'titularidade' ? 'atuo' : 'titular'),
      estado: () => (mudou && mudanca === 'conclusão' ? 'concluida' : 'pendente'),
      fonte: (caminho) =>
        mudou && mudanca === 'revogação' && caminho === `${base}/vinculo` ? recusa() : undefined,
    });
    await montarCascaParaTeste();
    await vi.waitFor(() => expect(consultar).toHaveBeenCalledTimes(1));
    const inicio = chamadas.length;
    mudou = true;
    resposta.responder(respostaAtribuicao());
    await vi.waitFor(() => expect(consultar).toHaveBeenCalledTimes(2));
    expect(chamadas.slice(inicio).map(({ pathname }) => pathname)).toEqual(
      expect.arrayContaining(['/api/meus-casos', `${base}/vinculo`, `${base}/tarefas`]),
    );
    if (mudanca === 'revogação') {
      await vi.waitFor(() => expect(location.hash).toBe('#carteira'));
      expect(titulo()).toBeNull();
      return;
    }
    expect(painel().getByRole('region', { name: 'Cadastro do caso' }).textContent).not.toContain(
      'Atribuída',
    );
    expect(titulo()?.textContent).toBe('Ana fictícia');
  },
);

it('não aplica a confirmação tardia a outra ficha', async () => {
  const confirmacao = adiarResposta();
  const consultar = vi
    .fn()
    .mockReturnValueOnce(respostaAtribuicao())
    .mockReturnValueOnce(confirmacao.promessa);
  prepararRepasse('pendente', consultar);
  await montarCascaParaTeste();
  await vi.waitFor(() => expect(consultar).toHaveBeenCalledTimes(2));
  abrir(`#paciente/${bia}/visao`);
  await ficha().findByRole('heading', { name: 'Bia fictícia' });
  confirmacao.responder(respostaAtribuicao());
  await ficha().findByRole('link', { name: 'Ver histórico completo' });
  expect(location.hash).toBe(`#paciente/${bia}/visao`);
  expect(painel().queryByText(/Atribuída a você/)).toBeNull();
});

it('descarta a resposta da conta anterior quando a sessão muda na mesma aba', async () => {
  const resposta = adiarResposta();
  const consultar = vi.fn(() => resposta.promessa);
  let trocou = false;
  const chamadas = prepararRepasse('pendente', consultar, {
    fonte: (caminho) =>
      trocou && caminho === '/api/sessao'
        ? envelope({
            session_id: '20000000-0000-4000-8000-000000000002',
            usuario: {
              id: ana,
              perfil: 'profissional',
              funcao: 'case_manager',
              ativo: true,
              versao: 1,
            },
            capacidades: [],
          })
        : undefined,
  });
  await montarCascaParaTeste();
  await vi.waitFor(() => expect(consultar).toHaveBeenCalledTimes(1));
  onTestFinished(() => {
    Reflect.deleteProperty(document, 'hidden');
  });
  trocou = true;
  const inicio = chamadas.length;
  for (const valor of [true, false]) {
    Object.defineProperty(document, 'hidden', { configurable: true, value: valor });
    document.dispatchEvent(new Event('visibilitychange'));
  }
  await vi.waitFor(() => expect(document.getElementById('login-view')?.hidden).toBe(false));
  expect(chamadas.slice(inicio).map(({ pathname }) => pathname)).toContain('/api/sessao');
  resposta.responder(respostaAtribuicao());
  await resposta.promessa;
  expect(titulo()).toBeNull();
  expect(document.body.textContent).not.toContain('Atribuída a você');
  expect(consultar).toHaveBeenCalledTimes(1);
});
