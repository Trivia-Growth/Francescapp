// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { within } from '@testing-library/dom';
import { afterEach, expect, it, vi } from 'vitest';
import { criarErroPublicoSemCampos } from '../packages/contracts/src/erros.js';
import { pendenciaHttp } from '../packages/contracts/src/pendencia-http.js';
import { montarCascaParaTeste } from './teste-casca.js';

const A = '10000000-0000-4000-8000-00000000000a';
const B = '10000000-0000-4000-8000-00000000000b';
const C = '10000000-0000-4000-8000-00000000000c';
const sessionId = '20000000-0000-4000-8000-000000000001';
const usuarioId = '30000000-0000-4000-8000-000000000001';
const envelope = (dados: unknown) => Response.json({ dados, request_id: A });
const pacientes = [
  { id: A, nome: 'Helena Souza', nome_preferencia: 'Lena', versao: 1 },
  { id: B, nome: 'Bruno Costa', nome_preferencia: null, versao: 1 },
];
const tarefa = (descricao: string) => ({
  tarefa_id: A,
  versao: 1,
  ator_usuario_id: A,
  data: '2026-11-05T12:00:00Z',
  tarefa: {
    descricao,
    responsavel: 'Equipe',
    prazo: '2026-12-01',
    prioridade: 'alta',
    estado: 'pendente',
  },
});

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
  window.history.replaceState(null, '', '/');
});

function preparar(
  perfil: 'administrador' | 'profissional',
  capacidades: string[],
  rotas: (caminho: string) => Response | Promise<Response> | undefined = () => undefined,
  lista: unknown[] = pacientes,
) {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  // A rota inicial passou a ser a home; quem não escolheu rota aqui exercita a carteira.
  // Os casos que abrem a ficha direto já definiram o fragmento antes de chamar.
  if (!window.location.hash) window.location.hash = '#carteira';
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessionId);
  const caminhos: string[] = [];
  vi.stubGlobal('fetch', async (url: URL | string) => {
    const caminho = typeof url === 'string' ? url.split('?')[0] : url.pathname;
    caminhos.push(caminho as string);
    if (caminho === '/api/sessao')
      return envelope({
        session_id: sessionId,
        usuario: { id: usuarioId, perfil, ativo: true, versao: 1 },
        capacidades,
      });
    if (caminho === '/api/pacientes') return envelope({ itens: lista, proximo_cursor: null });
    const resposta = rotas(caminho as string);
    if (resposta) return resposta;
    if (caminho === `/api/pacientes/${A}/plano`)
      return envelope({ itens: [], proximo_cursor: null });
    if (caminho === `/api/pacientes/${B}/plano`)
      return envelope({ itens: [], proximo_cursor: null });
    if (caminho === `/api/pacientes/${A}/tarefas`) return envelope([tarefa('Tarefa de Helena')]);
    if (caminho === `/api/pacientes/${B}/tarefas`) return envelope([tarefa('Tarefa de Bruno')]);
    if (caminho.endsWith('/execucao-turno/reconciliar'))
      return envelope({ epoca: 1, resultado_pendente: null });
    if (caminho.endsWith('/execucao-turno/catalogo')) return envelope([]);
    if (caminho.endsWith('/execucao-turno/consentimento')) return envelope(null);
    if (caminho.endsWith('/anamnese')) return envelope(null);
    if (caminho.endsWith('/pendencias'))
      return envelope({
        paciente_id: caminho.split('/')[3],
        estado: 'em_dia',
        acordo: null,
        ultima_atualizacao_em: null,
        pendencias: [],
        perfil_escrita_acordo: false,
      });
    return new Response(null, { status: 404 });
  });
  return caminhos;
}

const linha = (id: string) => `[data-paciente-id="${id}"]`;
const painel = () => document.getElementById('ficha-painel')?.textContent ?? '';
const el = (id: string) => document.getElementById(id) as HTMLElement;

it(
  'mantém Preferências abertas quando a tratativa de Pendências recebe um 403 tardio',
  { timeout: 15000 },
  async () => {
    const { promise, resolve } = Promise.withResolvers<Response>();
    const caminhoTratativa = pendenciaHttp.tratar.caminho.replace(':paciente_id', A);
    window.history.replaceState(null, '', `/#paciente/${A}/pendencias`);
    const caminhos = preparar('administrador', ['administrar_cadastro'], (caminho) => {
      if (caminho === caminhoTratativa) return promise;
      if (caminho === `/api/pacientes/${A}`)
        return envelope({
          ...pacientes[0],
          data_nascimento: null,
          contatos: [],
          acompanhamento: [],
        });
      if (caminho === `/api/pacientes/${A}/pendencias`)
        return envelope({
          paciente_id: A,
          estado: 'atencao_operacional',
          acordo: null,
          ultima_atualizacao_em: null,
          perfil_escrita_acordo: true,
          pendencias: [
            {
              tipo: 'revisao_proxima',
              chave_origem: 'revisao:ficticia',
              motivo: 'Prazo de revisão do caso fictício.',
              desde: '2026-12-01',
              estado: 'aberta',
              atribuido_usuario_id: null,
              tratada_em: null,
            },
          ],
        });
      return undefined;
    });
    await montarCascaParaTeste();
    const ficha = within(el('ficha-view'));
    (await ficha.findByRole('button', { name: 'Resolver' }, { timeout: 4000 })).click();
    await vi.waitFor(() => expect(caminhos).toContain(caminhoTratativa));
    window.location.hash =
      ficha.getByRole('link', { name: 'Editar periodicidade' }).getAttribute('href') ?? '';
    await ficha.findByRole('button', { name: 'Salvar periodicidade' });
    resolve(Response.json(criarErroPublicoSemCampos('sem_permissao', B), { status: 403 }));
    await new Promise((continuar) => setTimeout(continuar, 0));

    expect(ficha.queryByRole('button', { name: 'Salvar periodicidade' })).not.toBeNull();
    expect(window.location.hash).toBe(`#paciente/${A}/preferencias`);
    expect(el('workspace-feedback').textContent).not.toContain('Esta área não está liberada');
  },
);

it('abre a ficha pela lista, atualiza o fragmento e volta com foco na linha', async () => {
  preparar('profissional', []);
  await montarCascaParaTeste();
  await vi.waitFor(() => expect(document.querySelector(linha(A))).not.toBeNull());
  expect(document.querySelector(linha(A))?.textContent).toContain('L');
  expect(document.querySelector(linha(A))?.textContent).toContain('Helena Souza');
  expect(document.querySelector(linha(A))?.textContent).toContain('Lena');
  expect(within(el('lista-view')).getByRole('button', { name: 'Abrir ficha de Bruno Costa' })).toBe(
    document.querySelector(linha(B)),
  );
  document.querySelector<HTMLButtonElement>(linha(A))?.click();
  expect(el('ficha-view').hidden).toBe(false);
  expect(el('lista-view').hidden).toBe(true);
  expect(el('ficha-title').textContent).toBe('Helena Souza');
  expect(el('crumb-paciente').textContent).toBe('Helena Souza');
  expect(window.location.hash).toBe(`#paciente/${A}/visao`);
  await vi.waitFor(() => expect(painel()).toContain('Tarefa de Helena'));
  el('ficha-voltar').click();
  expect(el('ficha-view').hidden).toBe(true);
  expect(el('lista-view').hidden).toBe(false);
  // Sem fragmento seria a home; sair da ficha volta para a lista, que agora se nomeia.
  expect(window.location.hash).toBe('#carteira');
  expect(document.activeElement).toBe(document.querySelector(linha(A)));
  expect(el('crumb-paciente').hidden).toBe(true);
});

it('avisa a recusa de Complexidade e responsável sem sair de Tarefas', async () => {
  const tarefas = `#paciente/${A}/tarefas`;
  window.history.replaceState(null, '', `/${tarefas}`);
  preparar('profissional', [], (caminho) => {
    if (caminho === `/api/pacientes/${A}/vinculo`) return envelope({ paciente_id: A });
    if (caminho === '/api/meus-casos')
      return envelope({
        casos: [{ paciente_id: A, paciente_nome: pacientes[0]?.nome, papel: 'atuo' }],
        motivos_disponiveis: false,
        revisao_disponivel: false,
      });
    return undefined;
  });
  await montarCascaParaTeste();
  await vi.waitFor(() => expect(painel()).toContain('Tarefa de Helena'));
  expect(window.location.hash).toBe(tarefas);

  window.location.hash = `#paciente/${A}/gestao-caso`;

  await vi.waitFor(() => expect(window.location.hash).toBe(tarefas));
  expect(el('workspace-feedback').textContent).toBe('Você não tem acesso a esta seção.');
  expect(painel()).toContain('Tarefa de Helena');
  expect(document.querySelector('#ficha-aba-gestao-caso')).toBeNull();
});

it('não deixa resíduo do paciente anterior ao abrir outro', async () => {
  preparar('profissional', []);
  await montarCascaParaTeste();
  await vi.waitFor(() => expect(document.querySelector(linha(A))).not.toBeNull());
  document.querySelector<HTMLButtonElement>(linha(A))?.click();
  await vi.waitFor(() => expect(painel()).toContain('Tarefa de Helena'));
  el('ficha-voltar').click();
  document.querySelector<HTMLButtonElement>(linha(B))?.click();
  await vi.waitFor(() => expect(painel()).toContain('Tarefa de Bruno'));
  expect(el('ficha-view').textContent).not.toContain('Helena');
  expect(el('ficha-view').textContent).not.toContain('Tarefa de Helena');
  expect(el('crumb-paciente').textContent).toBe('Bruno Costa');
});

it.each([true, false])(
  'reconfirma o vínculo antes de descarregar a ficha após recusa do retrato (%s)',
  async (vinculado) => {
    window.history.replaceState(null, '', `/#paciente/${A}/anamnese`);
    const recusa = () =>
      Response.json(criarErroPublicoSemCampos('sem_permissao', B), { status: 403 });
    const caminhos = preparar('profissional', [], (caminho) => {
      if (caminho === `/api/pacientes/${A}/retrato-equipe`) return recusa();
      if (caminho === `/api/pacientes/${A}/vinculo`)
        return vinculado ? envelope({ paciente_id: A }) : recusa();
      return undefined;
    });
    await montarCascaParaTeste();
    await vi.waitFor(() => expect(caminhos).toContain(`/api/pacientes/${A}/vinculo`));
    await vi.waitFor(() => expect(el('ficha-view').hidden).toBe(!vinculado));
    if (vinculado) {
      expect(el('ficha-title').textContent).toBe('Helena Souza');
      expect(window.location.hash).toBe(`#paciente/${A}/anamnese`);
    } else {
      expect(window.location.hash).toBe('#carteira');
    }
  },
);

it('reabre na mesma seção ao recarregar, revalidando a sessão antes de mostrar dados', async () => {
  window.history.replaceState(null, '', `/#paciente/${A}/anamnese`);
  const caminhos = preparar('profissional', []);
  await montarCascaParaTeste();
  await vi.waitFor(() => expect(el('ficha-view').hidden).toBe(false));
  // Anamnese é aba fixa (14/12/2026): a ativa marca "aria-selected" na tablist.
  expect(el('ficha-aba-anamnese').getAttribute('aria-selected')).toBe('true');
  expect(document.querySelector('#ficha-mais-secoes')?.hasAttribute('open')).toBe(false);
  expect(el('ficha-title').textContent).toBe('Helena Souza');
  await vi.waitFor(() => expect(caminhos).toContain(`/api/pacientes/${A}/anamnese`));
  expect(caminhos.indexOf('/api/sessao')).toBeLessThan(
    caminhos.indexOf(`/api/pacientes/${A}/anamnese`),
  );
  expect(caminhos).not.toContain(`/api/pacientes/${A}`);
});

it.each(['visao', 'preferencias'])('%s exige vínculo profissional', async (secao) => {
  window.history.replaceState(null, '', `/#paciente/${C}/${secao}`);
  const caminhos = preparar('profissional', []);
  await montarCascaParaTeste();
  await vi.waitFor(() =>
    expect(el('workspace-feedback').textContent).toContain('Escolha o caso na lista'),
  );
  expect(el('ficha-view').hidden).toBe(true);
  expect(el('lista-view').hidden).toBe(false);
  // Sem fragmento seria a home; sair da ficha volta para a lista, que agora se nomeia.
  expect(window.location.hash).toBe('#carteira');
  expect(caminhos).not.toContain(`/api/pacientes/${C}`);
  expect(caminhos).not.toContain(`/api/pacientes/${C}/pendencias`);
  expect(caminhos).not.toContain(`/api/revisoes-plano/${C}`);
  expect(el('login-view').hidden).toBe(true);
});

it('mantém a URL direta de Preferências atrás do login quando não há sessão', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  const fetch = vi.fn(async (_url: URL | string) => new Response(null, { status: 401 }));
  vi.stubGlobal('fetch', fetch);
  window.history.replaceState(null, '', `/#paciente/${A}/preferencias`);
  await montarCascaParaTeste();
  await vi.waitFor(() => expect(el('login-view').hidden).toBe(false));
  expect(el('ficha-view').hidden).toBe(true);
  expect(fetch.mock.calls.flat().map(String).join(' ')).not.toMatch(
    /\/pendencias|\/revisoes-plano\//,
  );
});

it('administrador reabre paciente fora da página pelo endpoint de consulta', async () => {
  window.history.replaceState(null, '', `/#paciente/${C}/plano`);
  preparar('administrador', ['administrar_cadastro'], (caminho) =>
    caminho === `/api/pacientes/${C}`
      ? envelope({
          id: C,
          nome: 'Carla Pereira',
          nome_preferencia: null,
          versao: 1,
          data_nascimento: null,
          contatos: [],
          acompanhamento: [],
        })
      : caminho === `/api/pacientes/${C}/plano`
        ? envelope({ itens: [], proximo_cursor: null })
        : undefined,
  );
  await montarCascaParaTeste();
  await vi.waitFor(() => expect(el('ficha-view').hidden).toBe(false));
  expect(el('ficha-title').textContent).toBe('Carla Pereira');
  expect(el('ficha-aba-plano').getAttribute('aria-selected')).toBe('true');
});

it.each([
  {
    perfil: 'profissional' as const,
    capacidades: [],
    primarias: [
      'Visão do caso',
      'Anamnese',
      'Diário',
      'Plano de cuidado',
      'Pendências',
      'Tarefas',
      'Documentos',
      'Linha do tempo',
      'Meu turno',
    ],
    secundarias: [
      'Preferências do caso',
      'Saúde',
      'Plano de crise',
      'Escala de turnos',
      'Encaminhamentos',
      'Orientações',
      'Rotina e recursos',
      'Rede de cuidado',
    ],
  },
  {
    perfil: 'administrador' as const,
    capacidades: ['administrar_cadastro', 'administrar_concessoes'],
    primarias: [
      'Visão do caso',
      'Anamnese',
      'Diário',
      'Plano de cuidado',
      'Pendências',
      'Tarefas',
      'Documentos',
      'Linha do tempo',
    ],
    secundarias: [
      'Preferências do caso',
      'Saúde',
      'Plano de crise',
      'Execução e relatórios',
      'Escala de turnos',
      'Exportação',
      'Encaminhamentos',
      'Orientações',
      'Rotina e recursos',
      'Rede de cuidado',
      'Relatório à família',
    ],
  },
])(
  'oferece ao perfil $perfil só as seções que ele já usa',
  async ({ perfil, capacidades, primarias, secundarias }) => {
    preparar(perfil, capacidades);
    await montarCascaParaTeste();
    await vi.waitFor(() => expect(document.querySelector(linha(A))).not.toBeNull());
    document.querySelector<HTMLButtonElement>(linha(A))?.click();
    expect([...document.querySelectorAll('[role="tab"]')].map((aba) => aba.textContent)).toEqual(
      primarias,
    );
    expect(
      [...document.querySelectorAll('#ficha-mais-secoes button[id][aria-current]')]
        .map((aba) => aba.textContent)
        .sort(),
    ).toEqual([...secundarias].sort());
    if (perfil === 'administrador') {
      const mais = document.querySelector('#ficha-mais-secoes');
      if (!(mais instanceof HTMLDetailsElement)) throw new Error('Menu Mais ausente');
      mais.open = true;
      within(mais).getByRole('button', { name: 'Configuração do caso' }).click();
      await vi.waitFor(() => {
        const configuracao = within(el('ficha-view')).getByRole('navigation', {
          name: 'Configuração do caso',
        });
        expect(
          [...configuracao.querySelectorAll('button[id]')].map((aba) => aba.textContent),
        ).toEqual([
          'Cadastro',
          'Equipe com acesso',
          'Acesso da família',
          'Complexidade e responsável',
        ]);
        expect(el('ficha-aba-cadastro').getAttribute('aria-current')).toBe('true');
      });
    }
  },
);

it('monta Meu turno no caso atual e desmonta ao sair da seção', async () => {
  const caminhos = preparar('profissional', [], (caminho) =>
    caminho === '/api/turnos/barreira'
      ? envelope({ epoca: 1, reserva: null, resultado_pendente: null })
      : caminho === `/api/pacientes/${A}/turnos/atual` ||
          caminho === `/api/pacientes/${A}/turnos/ultimo`
        ? envelope(null)
        : undefined,
  );
  await montarCascaParaTeste();
  await vi.waitFor(() => expect(document.querySelector(linha(A))).not.toBeNull());
  document.querySelector<HTMLButtonElement>(linha(A))?.click();
  el('ficha-aba-meu-turno').click();
  await vi.waitFor(() => expect(painel()).toContain('Você não tem turno aberto neste caso.'), {
    timeout: 3_000,
  });
  expect(window.location.hash).toBe(`#paciente/${A}/meu-turno`);
  expect(caminhos).toContain(`/api/pacientes/${A}/turnos/atual`);
  expect(caminhos).toContain(`/api/pacientes/${A}/turnos/ultimo`);
  expect(caminhos).not.toContain(`/api/pacientes/${B}/turnos/atual`);
  expect(caminhos).not.toContain(`/api/pacientes/${B}/turnos/ultimo`);
  const secao = within(el('ficha-painel'));
  const abrir = secao.getByRole('button', { name: 'Abrir meu turno' });
  expect(abrir).toHaveProperty('disabled', true);
  secao.getByRole('checkbox', { name: 'Confirmo que desejo abrir meu turno neste caso.' }).click();
  expect(abrir).toHaveProperty('disabled', false);
  el('ficha-aba-visao').click();
  expect(window.location.hash).toBe(`#paciente/${A}/visao`);
  expect(document.querySelector('[data-turno-proprio]')).toBeNull();
  expect(caminhos).not.toContain(`/api/pacientes/${A}/turnos/abrir`);
});

it('inclui os próximos passos na visão da Administração com acesso ao caso', async () => {
  preparar('administrador', ['administrar_cadastro']);
  await montarCascaParaTeste();
  await vi.waitFor(() => expect(document.querySelector(linha(A))).not.toBeNull());
  document.querySelector<HTMLButtonElement>(linha(A))?.click();
  await vi.waitFor(() =>
    expect(el('ficha-painel').textContent).toContain('Nenhum objetivo ativo nesta consulta.'),
  );
  const proximos = document.querySelector('[data-bloco="tarefas"]');
  await vi.waitFor(() => expect(proximos?.textContent).toContain('Tarefa de Helena'));
  expect(proximos?.textContent).toContain('Próximos passos');
  expect(proximos?.textContent).not.toContain('Tarefa de Bruno');
});

it.each([false, true])('família só acessa o próprio portal (%s)', async (urlDireta) => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'familiar');
  sessionStorage.setItem('fluxo-familiar', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-familiar', sessionId);
  const caminhos: string[] = [];
  vi.stubGlobal('fetch', async (url: URL | string) => {
    const caminho = typeof url === 'string' ? url.split('?')[0] : url.pathname;
    caminhos.push(caminho as string);
    if (caminho === '/api/familiar/sessao')
      return envelope({
        session_id: sessionId,
        usuario: { id: usuarioId, perfil: 'familia', ativo: true, versao: 1 },
        capacidades: [],
      });
    if (caminho === '/api/familiar/pacientes')
      return envelope({ itens: [pacientes[0]], proximo_cursor: null });
    if (caminho === `/api/familiar/pacientes/${A}`) return envelope(pacientes[0]);
    return new Response(null, { status: 404 });
  });
  if (urlDireta) window.history.replaceState(null, '', `/#paciente/${A}/preferencias`);
  await montarCascaParaTeste();
  if (!urlDireta) {
    await vi.waitFor(() => expect(document.querySelector(linha(A))).not.toBeNull());
    document.querySelector<HTMLButtonElement>(linha(A))?.click();
  }
  await vi.waitFor(() => expect(painel()).toContain('Helena Souza'));
  // FR-008: além dos dados do paciente, família tem Diário, Plano de cuidado, Documentos e
  // Orientações (sem Mais seções — `destinosPrimarios` exige "visao" para dividir e família
  // não tem).
  expect([...document.querySelectorAll('[role="tab"]')].map((aba) => aba.textContent)).toEqual([
    'Dados da pessoa acompanhada',
    'Diário',
    'Relatórios do cuidado',
    'Relatório do mês',
    'Plano de cuidado',
    'Documentos',
    'Orientações',
  ]);
  expect(document.querySelector('#ficha-mais-secoes')).toBeNull();
  expect(painel()).toContain('Lena');
  expect(painel()).not.toContain('Plano de cuidado');
  if (urlDireta) {
    expect(window.location.hash).toBe(`#paciente/${A}/dados`);
    expect(el('workspace-feedback').textContent).toContain('Você não tem acesso a esta seção.');
    expect(caminhos).not.toContain(`/api/pacientes/${A}/pendencias`);
    expect(caminhos).not.toContain(`/api/revisoes-plano/${A}`);
  }
});

it('remove a visão do caso do DOM com a aba oculta e a recarrega ao voltar', async () => {
  const caminhos = preparar('profissional', [], (caminho) =>
    caminho === `/api/pacientes/${A}/vinculo` ? envelope({ paciente_id: A }) : undefined,
  );
  await montarCascaParaTeste();
  await vi.waitFor(() => expect(document.querySelector(linha(A))).not.toBeNull());
  document.querySelector<HTMLButtonElement>(linha(A))?.click();
  await vi.waitFor(() => expect(painel()).toContain('Tarefa de Helena'));
  const antesDeRevalidar = caminhos.length;
  Object.defineProperty(document, 'hidden', { configurable: true, value: true });
  document.dispatchEvent(new Event('visibilitychange'));
  expect(painel()).toBe('');
  expect(el('patients-view').hidden).toBe(true);
  Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.waitFor(() => expect(painel()).toContain('Tarefa de Helena'));
  expect(el('patients-view').hidden).toBe(false);
  expect(caminhos.slice(antesDeRevalidar)).toContain(`/api/pacientes/${A}/vinculo`);
  expect(caminhos.slice(antesDeRevalidar)).not.toContain('/api/pacientes');
  Reflect.deleteProperty(document, 'hidden');
});

it('mostra situação e responsável na visão só ao Administrador com edição disponível', async () => {
  const caminhos = preparar('administrador', ['administrar_cadastro'], (caminho) =>
    caminho === '/api/pacientes/edicao/disponibilidade'
      ? envelope({ disponivel: true })
      : caminho === `/api/pacientes/${A}`
        ? envelope({
            id: A,
            nome: 'Helena Souza',
            nome_preferencia: 'Lena',
            data_nascimento: null,
            contatos: [],
            versao: 3,
            acompanhamento: [
              {
                versao: 3,
                situacao: 'pausado',
                responsavel_id: usuarioId,
                responsavel_ativo: true,
                ator_id: usuarioId,
                criado_em: '2026-11-06T15:00:00.000000+00:00',
                motivo: 'Pausa fictícia',
              },
            ],
          })
        : undefined,
  );
  await montarCascaParaTeste();
  await vi.waitFor(() => expect(document.querySelector(linha(A))).not.toBeNull());
  document.querySelector<HTMLButtonElement>(linha(A))?.click();
  await vi.waitFor(() => expect(painel()).toContain('Situação: Pausado'));
  expect(painel()).toContain('Responsável: Responsável indicado');
  expect(painel()).not.toContain('Pausa fictícia');
  expect(painel()).not.toContain('Situação do caso e responsável: indisponíveis');
  expect(caminhos).not.toContain('/api/admin/concessoes-equipe');
});

it('não consulta nem mostra situação e responsável para o Profissional', async () => {
  const caminhos = preparar('profissional', [], (caminho) =>
    caminho === `/api/pacientes/${A}/tarefas/responsaveis`
      ? envelope({ pode_atribuir: false, atribuicoes: [], contas: [] })
      : undefined,
  );
  await montarCascaParaTeste();
  await vi.waitFor(() => expect(document.querySelector(linha(A))).not.toBeNull());
  document.querySelector<HTMLButtonElement>(linha(A))?.click();
  await vi.waitFor(() => expect(painel()).toContain('Tarefa de Helena'));
  expect(document.querySelector('[data-bloco="situacao"]')).toBeNull();
  // Sem fonte, a visão não mostra o bloco nem anuncia que ele falta.
  expect(painel()).not.toContain('Situação do caso');
  // O responsável de uma tarefa já vem na leitura autorizada. A gestão do caso continua restrita.
  expect(document.querySelector('[data-bloco="tarefas"]')?.textContent).toContain(
    'Responsável informado: Equipe',
  );
  expect(painel().replace('Responsável informado: Equipe', '')).not.toContain('Responsável');
  expect(caminhos).not.toContain(`/api/pacientes/${A}`);
});

it('mostra a situação de cada pessoa na lista do Administrador, inclusive "a completar"', async () => {
  preparar('administrador', ['consultar_carteira_integral'], () => undefined, [
    { ...pacientes[0], situacao: 'ativo' },
    { ...pacientes[1], situacao: null },
  ]);
  await montarCascaParaTeste();
  await vi.waitFor(() => expect(document.querySelector(linha(A))).not.toBeNull());
  const comSituacao = document.querySelector<HTMLElement>(linha(A))?.closest('tr');
  expect(comSituacao?.querySelector('[data-campo="situacao"]')?.textContent).toMatch(
    /Situação\s*Ativo$/,
  );
  expect(comSituacao?.textContent).toContain('Helena Souza');
  const aCompletar = document.querySelector<HTMLElement>(linha(B))?.closest('tr');
  expect(aCompletar?.querySelector('[data-campo="situacao"] [data-tom]')?.textContent).toBe(
    'A completar',
  );
  expect(aCompletar?.textContent).toContain('Bruno Costa');
});

it('não mostra situação na lista quando o servidor não devolve o campo', async () => {
  preparar('profissional', []);
  await montarCascaParaTeste();
  await vi.waitFor(() => expect(document.querySelector(linha(A))).not.toBeNull());
  expect(document.querySelector('#lista-view [data-situacao]')).toBeNull();
  expect(document.querySelector(linha(A))?.textContent).toContain('Helena Souza');
  // O rótulo "Situação" do formulário de cadastro novo não conta: só a lista de pacientes.
  expect(document.querySelector('#lista-view tbody')?.textContent).not.toContain('Situação');
});
