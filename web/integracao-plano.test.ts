// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { within } from '@testing-library/dom';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { criarErroPublico } from '../packages/contracts/src/comum.js';
import { montarCascaParaTeste } from './teste-casca.js';

const id = '10000000-0000-4000-8000-000000000001';
const sessionId = '20000000-0000-4000-8000-000000000001';
const envelope = (dados: unknown) => Response.json({ dados, request_id: id });

it('invalida a página e o resumo retidos da Carteira após confirmação da revisão de objetivo', async () => {
  vi.setSystemTime(new Date('2026-12-02T15:00:00Z'));
  onTestFinished(() => vi.useRealTimers());
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessionId);
  const objetivoId = '10000000-0000-4000-8000-000000000002';
  const objetivo = {
    objetivo_id: objetivoId,
    versao: 1,
    visibilidade: 'interna',
    ator_usuario_id: id,
    data: '2026-12-01T12:00:00Z',
    objetivo: {
      descricao: 'Objetivo fictício',
      area: 'Cuidado',
      responsavel: 'Equipe',
      situacaoInicial: 'Inicial',
      observacaoProgresso: 'Observação',
      dataRevisao: '2026-12-01',
      estado: 'proposto',
    },
  };
  const pagina = (motivo: string) =>
    envelope({
      itens: [
        {
          id,
          nome: 'Pessoa fictícia',
          nome_preferencia: null,
          versao: 1,
          sinal: { estado: 'atencao_operacional', motivos: [motivo] },
        },
      ],
      proximo_cursor: null,
    });
  let revisou = false;
  const resumo = (total: number) =>
    envelope({
      escopo: 'carteira_autorizada',
      total_casos: total,
      casos_com_pendencia_aberta: 0,
      cadastros_na_semana: 0,
      semana: { inicio: '2026-11-30', fim_exclusivo: '2026-12-07', fuso: 'America/Sao_Paulo' },
      casos_aguardando_retorno: null,
      casos_ativos: null,
      distribuicao_por_situacao: null,
    });
  let responderResumo: ((resposta: Response) => void) | undefined;
  let responderLista: ((resposta: Response) => void) | undefined;
  vi.stubGlobal('fetch', async (url: URL | string, init: RequestInit) => {
    const caminho = new URL(url, location.origin).pathname;
    if (caminho === '/api/sessao')
      return envelope({
        session_id: sessionId,
        usuario: { id, perfil: 'profissional', ativo: true, versao: 1 },
        capacidades: [],
      });
    if (caminho === '/api/pacientes/resumo')
      return revisou
        ? new Promise<Response>((resolver) => {
            responderResumo = resolver;
          })
        : resumo(42);
    if (caminho === '/api/pacientes')
      return revisou
        ? new Promise<Response>((resolver) => {
            responderLista = resolver;
          })
        : pagina('Sinal antigo do Plano');
    if (caminho === `/api/pacientes/${id}/plano/${objetivoId}` && init.method === 'PATCH') {
      expect(JSON.parse(String(init.body)).versao_esperada).toBe(1);
      revisou = true;
      return envelope({ ...objetivo, versao: 2 });
    }
    if (caminho === `/api/pacientes/${id}/plano`)
      return envelope({ itens: [{ ...objetivo, versao: revisou ? 2 : 1 }], proximo_cursor: null });
    if (caminho === '/api/admin/campo-extra-plano') return envelope([]);
    if (caminho === '/api/plano/reserva/consultar')
      return envelope({ epoca: 1, reserva: null, resultado_pendente: null });
    // Tela da ficha desligada (interruptor vazio): a Visão usa as rotas por bloco.
    if (caminho.includes('/api/telas/')) return new Response(null, { status: 404 });
    return new Response(null, { status: 503 });
  });
  await montarCascaParaTeste('#carteira');
  const lista = document.getElementById('lista-view');
  const painel = document.getElementById('ficha-view');
  if (!lista || !painel) throw new Error('Casca indisponível');
  await vi.waitFor(() => expect(lista.textContent).toContain('Sinal antigo do Plano'));
  await vi.waitFor(() => expect(within(lista).getByText('42')).toBeDefined());
  within(lista).getByRole('button', { name: 'Abrir ficha de Pessoa fictícia' }).click();
  document.getElementById('ficha-aba-plano')?.click();
  await vi.waitFor(() => expect(painel.textContent).toContain('Objetivo fictício'), {
    timeout: 4000,
  });
  within(painel).getByRole('button', { name: 'Revisar objetivo' }).click();
  const motivo = within(painel).getByLabelText('Motivo da revisão') as HTMLTextAreaElement;
  motivo.value = 'Revisão fictícia';
  motivo.form?.requestSubmit();
  await vi.waitFor(() => expect(revisou).toBe(true));
  await vi.waitFor(() => expect(within(painel).queryByLabelText('Motivo da revisão')).toBeNull());
  document.getElementById('ficha-voltar')?.click();
  await vi.waitFor(() => expect(responderLista).toBeDefined());
  expect(lista.textContent).not.toContain('Sinal antigo do Plano');
  await vi.waitFor(() => expect(responderResumo).toBeDefined());
  expect(within(lista).queryByText('42')).toBeNull();
  responderResumo?.(resumo(43));
  await vi.waitFor(() => expect(within(lista).getByText('43')).toBeDefined());
  responderLista?.(pagina('Sinal atualizado do Plano'));
  await vi.waitFor(() => expect(lista.textContent).toContain('Sinal atualizado do Plano'));
}, 15_000);

afterEach(() => {
  Reflect.deleteProperty(document, 'hidden');
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
});

it('abre plano do paciente pela rota HTTP e trata dispatcher inativo sem simular sucesso', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessionId);
  const caminhos: string[] = [];
  vi.stubGlobal('fetch', async (url: URL | string) => {
    const caminho = new URL(String(url), 'http://localhost').pathname;
    caminhos.push(caminho);
    if (caminho === '/api/sessao')
      return envelope({
        session_id: sessionId,
        usuario: { id, perfil: 'profissional', ativo: true, versao: 1 },
        capacidades: [],
      });
    if (caminho === '/api/pacientes')
      return envelope({
        itens: [{ id, nome: 'Paciente fictício', nome_preferencia: null, versao: 1 }],
        proximo_cursor: null,
      });
    if (caminho === '/api/admin/campo-extra-plano') return envelope([]);
    if (caminho === `/api/pacientes/${id}/plano`) return new Response(null, { status: 404 });
    if (caminho.includes('/api/telas/')) return new Response(null, { status: 404 });
    throw new Error('Rota inesperada');
  });
  await montarCascaParaTeste('#carteira');
  await vi.waitFor(() => expect(document.querySelector('button[data-paciente-id]')).not.toBeNull());
  document.querySelector<HTMLButtonElement>('button[data-paciente-id]')?.click();
  document.getElementById('ficha-aba-plano')?.click();
  await vi.waitFor(() =>
    expect(document.querySelector('[data-secao="plano"] button')?.textContent).toBe(
      'Tentar novamente',
    ),
  );
  expect(caminhos).toContain(`/api/pacientes/${id}/plano`);
  expect(document.querySelector('[data-secao="plano"] form')).toBeNull();
  expect(document.activeElement?.id).toBe('ficha-title');
  document.getElementById('ficha-voltar')?.click();
  expect(document.getElementById('ficha-view')?.textContent).toBe('');
  expect(document.activeElement).toBe(document.querySelector('button[data-paciente-id]'));
});

it('encerra acesso e limpa plano quando permissão é revogada após retorno à aba', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessionId);
  let consultouVisao = false;
  let voltouParaAba = false;
  let responder: ((resposta: Response) => void) | undefined;
  vi.stubGlobal('fetch', async (url: URL | string) => {
    const caminho = new URL(String(url), 'http://localhost').pathname;
    if (caminho === '/api/sessao')
      return envelope({
        session_id: sessionId,
        usuario: { id, perfil: 'profissional', ativo: true, versao: 1 },
        capacidades: [],
      });
    if (caminho === '/api/pacientes')
      return envelope({
        itens: [{ id, nome: 'Paciente fictício', nome_preferencia: null, versao: 1 }],
        proximo_cursor: null,
      });
    if (caminho === '/api/admin/campo-extra-plano') return envelope([]);
    if (caminho === `/api/pacientes/${id}/pendencias`)
      return envelope({
        paciente_id: id,
        estado: 'em_dia',
        acordo: null,
        ultima_atualizacao_em: null,
        pendencias: [],
        perfil_escrita_acordo: false,
      });
    if (caminho === `/api/pacientes/${id}/vinculo`) return envelope({ paciente_id: id });
    if (caminho === `/api/pacientes/${id}/plano`) {
      if (!voltouParaAba) {
        consultouVisao = true;
        return envelope({ itens: [], proximo_cursor: null });
      }
      return new Promise<Response>((resolve) => {
        responder = resolve;
      });
    }
    if (caminho.includes('/api/telas/')) return new Response(null, { status: 404 });
    throw new Error('Rota inesperada');
  });
  await montarCascaParaTeste('#carteira');
  await vi.waitFor(() => expect(document.querySelector('button[data-paciente-id]')).not.toBeNull());
  document.querySelector<HTMLButtonElement>('button[data-paciente-id]')?.click();
  // As duas ilhas podem consultar o mesmo endpoint. Deixe a Visão iniciar antes de sair.
  await vi.waitFor(() => expect(consultouVisao).toBe(true));
  document.getElementById('ficha-aba-plano')?.click();
  await vi.waitFor(() =>
    expect(document.querySelector('[data-secao="plano"]')?.textContent).toContain(
      'Nenhum objetivo',
    ),
  );
  Object.defineProperty(document, 'hidden', { configurable: true, value: true });
  document.dispatchEvent(new Event('visibilitychange'));
  expect(document.getElementById('patients-view')?.hidden).toBe(true);
  voltouParaAba = true;
  Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.waitFor(() => expect(responder).toBeDefined());
  expect(document.getElementById('patients-view')?.hidden).toBe(true);
  responder?.(
    Response.json(
      { erro: { codigo: 'sem_permissao', mensagem: 'Operação não permitida.' }, request_id: id },
      { status: 403 },
    ),
  );
  // Desde 24/11/2026 permissão revogada limpa o conteúdo sem derrubar a sessão: a pessoa
  // continua dentro e a área diz que não está liberada. Derrubar mentia sobre a causa.
  await vi.waitFor(() =>
    expect(document.getElementById('workspace-feedback')?.textContent).toContain(
      'não está liberada',
    ),
  );
  await vi.waitFor(() => expect(document.getElementById('patients-view')?.hidden).toBe(false));
  expect(document.getElementById('login-view')?.hidden).toBe(true);
  expect(document.getElementById('workspace-feedback')?.getAttribute('role')).toBe('status');
  expect(document.getElementById('workspace-feedback')?.getAttribute('aria-live')).toBe('polite');
  /* Afirmação ajustada em 25/11/2026 junto com a mudança de comportamento, e a garantia
     que ela cobre ficou MAIOR, não menor.
     Antes: a ficha inteira era desmontada, e a prova era `ficha-view` vazia. O efeito
     colateral medido é que o Administrador recusado numa aba era devolvido à lista e não
     conseguia alcançar "Equipe com acesso" do mesmo caso.
     Agora o tamanho do que sai da tela corresponde ao tamanho da recusa: some a ÁREA
     negada, fica a moldura do caso. A prova passa a ser o que de fato importa — nenhum
     conteúdo da área negada permanece visível — e acrescenta que a pessoa continua
     podendo trocar de aba, que é justamente o que não funcionava. Recusa da visão do
     caso continua fechando a ficha inteira: ali a negativa é do caso, não da área. */
  const secaoPlano = document.querySelector('[data-secao="plano"]');
  expect(secaoPlano?.textContent ?? '').toBe('');
  expect(document.getElementById('ficha-view')?.hidden).toBe(false);
  expect(document.getElementById('ficha-aba-visao')).not.toBeNull();
  // A tela de acesso não é mais usada aqui, então não há mensagem de login a conferir: o
  // aviso que importa é o da área de trabalho, já verificado acima.
  expect(document.getElementById('login-feedback')?.textContent).toBe('');
});

it('recusa de uma área não fecha o caso: a pessoa troca de aba e segue', async () => {
  /* O defeito que isto conserta, medido em 25/11/2026: qualquer 403 fechava a ficha
     inteira, e o Administrador que esbarrasse numa área não liberada era devolvido à
     lista — sem conseguir alcançar "Equipe com acesso" do MESMO caso, que ele tem
     direito de ver. A recusa quase sempre é da área, não do caso.

     A garantia de sigilo não é afrouxada: o conteúdo da área negada some. O que muda é
     que a moldura do caso fica, porque nada nela foi negado. */
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessionId);
  vi.stubGlobal('fetch', async (url: URL | string) => {
    const caminho = new URL(String(url), 'http://localhost').pathname;
    if (caminho === '/api/sessao')
      return envelope({
        session_id: sessionId,
        usuario: { id, perfil: 'administrador', ativo: true, versao: 1 },
        capacidades: [],
      });
    if (caminho === '/api/pacientes')
      return envelope({
        itens: [{ id, nome: 'Paciente fictício', nome_preferencia: null, versao: 1 }],
        proximo_cursor: null,
      });
    if (caminho === '/api/admin/campo-extra-plano') return envelope([]);
    if (caminho === `/api/pacientes/${id}/plano`)
      return Response.json(
        { erro: { codigo: 'sem_permissao', mensagem: 'Operação não permitida.' }, request_id: id },
        { status: 403 },
      );
    return envelope({ itens: [], proximo_cursor: null });
  });
  await montarCascaParaTeste('#carteira');
  await vi.waitFor(() => expect(document.querySelector('button[data-paciente-id]')).not.toBeNull());
  document.querySelector<HTMLButtonElement>('button[data-paciente-id]')?.click();
  document.getElementById('ficha-aba-plano')?.click();

  await vi.waitFor(() =>
    expect(document.getElementById('workspace-feedback')?.textContent).toContain(
      'não está liberada',
    ),
  );
  // Some a área negada.
  expect(document.querySelector('[data-secao="plano"]')?.textContent ?? '').toBe('');
  // Fica o caso, e as outras abas continuam alcançáveis — o que não acontecia antes.
  expect(document.getElementById('ficha-view')?.hidden).toBe(false);
  const outraAba = document.getElementById('ficha-aba-visao');
  expect(outraAba).not.toBeNull();
  outraAba?.click();
  await vi.waitFor(() => expect(document.querySelector('[data-secao="visao"]')).not.toBeNull());
});

it('mantém o rascunho de Plano oculto até reconfirmar o caso e a própria área, e o limpa no 401', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessionId);
  let faseVinculo: 'prazo' | 'confirmado' | 'sessao_perdida' = 'confirmado';
  let consultasDaLista = 0;
  let consultasVinculo = 0;
  let ultimoPrazo: AbortController | undefined;
  let prazoDoVinculo: AbortController | undefined;
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  const simularPrazos = vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
    if (faseVinculo !== 'prazo') return timeout(ms);
    ultimoPrazo = new AbortController();
    return ultimoPrazo.signal;
  });
  onTestFinished(() => simularPrazos.mockRestore());
  let statusPlano = 200;
  const laterais: string[] = [];
  let etapaDeRevalidacao = false;
  let leiturasPlano = 0;
  const objetivo = {
    objetivo_id: id,
    versao: 1,
    visibilidade: 'interna',
    ator_usuario_id: id,
    data: '2026-12-01T12:00:00Z',
    objetivo: {
      descricao: 'Objetivo fictício',
      area: 'Cuidado',
      responsavel: 'Equipe',
      situacaoInicial: 'Inicial',
      observacaoProgresso: 'Observação',
      dataRevisao: '2026-12-01',
      estado: 'proposto',
    },
  };
  vi.stubGlobal('fetch', async (url: URL | string, init: RequestInit) => {
    const caminho = new URL(url, location.origin).pathname;
    if (caminho === '/api/sessao')
      return envelope({
        session_id: sessionId,
        usuario: { id, perfil: 'profissional', ativo: true, versao: 1 },
        capacidades: [],
      });
    if (caminho === '/api/pacientes') {
      consultasDaLista++;
      return envelope({
        itens: [{ id, nome: 'Pessoa fictícia', nome_preferencia: null, versao: 1 }],
        proximo_cursor: null,
      });
    }
    if (caminho === `/api/pacientes/${id}/vinculo`) {
      consultasVinculo++;
      if (faseVinculo === 'prazo') {
        prazoDoVinculo = ultimoPrazo;
        return new Promise<Response>((_, rejeitar) => {
          const sinal = init.signal;
          sinal?.addEventListener('abort', () => rejeitar(sinal.reason), { once: true });
        });
      }
      if (faseVinculo === 'sessao_perdida')
        return Response.json(criarErroPublico('nao_autenticado', id), { status: 401 });
      return envelope({ paciente_id: id });
    }
    if (caminho === `/api/pacientes/${id}/plano`) {
      leiturasPlano++;
      return statusPlano === 200
        ? envelope({ itens: [objetivo], proximo_cursor: null })
        : Response.json(
            criarErroPublico(statusPlano === 401 ? 'nao_autenticado' : 'servico_indisponivel', id),
            { status: statusPlano },
          );
    }
    if (etapaDeRevalidacao && caminho.startsWith(`/api/pacientes/${id}/`)) laterais.push(caminho);
    if (caminho === '/api/admin/campo-extra-plano') return envelope([]);
    if (caminho === '/api/plano/reserva/consultar')
      return envelope({ epoca: 1, reserva: null, resultado_pendente: null });
    // Tela da ficha desligada (interruptor vazio): a Visão usa as rotas por bloco.
    if (caminho.includes('/api/telas/')) return new Response(null, { status: 404 });
    return new Response(null, { status: 503 });
  });
  await montarCascaParaTeste('#carteira');
  const abrir = 'button[data-paciente-id]';
  await vi.waitFor(() => expect(document.querySelector(abrir)).not.toBeNull());
  document.querySelector<HTMLButtonElement>(abrir)?.click();
  document.getElementById('ficha-aba-plano')?.click();
  const painel = document.getElementById('ficha-view');
  const pacientes = document.getElementById('patients-view');
  if (!painel || !pacientes) throw new Error('Casca indisponível');
  await vi.waitFor(() => expect(painel.textContent).toContain('Objetivo fictício'), {
    timeout: 4000,
  });
  within(painel).getByRole('button', { name: 'Revisar objetivo' }).click();
  const rascunho = within(painel).getByLabelText('Motivo da revisão') as HTMLTextAreaElement;
  rascunho.value = 'Motivo em rascunho';
  rascunho.dispatchEvent(new Event('input', { bubbles: true }));
  await vi.waitFor(() =>
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false),
  );
  const aba = (oculta: boolean) => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: oculta });
    document.dispatchEvent(new Event('visibilitychange'));
  };
  const mensagem = () => document.getElementById('revalidacao-status')?.textContent;
  const tentar = () => (document.activeElement as HTMLButtonElement).click();

  const antes = leiturasPlano;
  etapaDeRevalidacao = true;
  const listasAntes = consultasDaLista;
  faseVinculo = 'prazo';
  aba(true);
  aba(false);
  await vi.waitFor(() => expect(prazoDoVinculo).toBeDefined());
  expect(pacientes.hidden).toBe(true);
  // A sessão foi confirmada. Vínculo e audiência são lidos em paralelo, com a ficha oculta.
  expect(leiturasPlano).toBe(antes + 1);
  expect(laterais).toEqual([]);
  prazoDoVinculo?.abort(new DOMException('Prazo excedido', 'TimeoutError'));
  await vi.waitFor(() => expect(mensagem()).toContain('acesso ao caso'));
  expect(pacientes.hidden).toBe(true);
  expect(leiturasPlano).toBe(antes + 1);

  faseVinculo = 'confirmado';
  statusPlano = 503;
  tentar();
  await vi.waitFor(() => expect(mensagem()).toContain('acesso ao plano'));
  expect(pacientes.hidden).toBe(true);
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
  expect(rascunho.value).toBe('Motivo em rascunho');
  expect(laterais).toEqual([]);

  statusPlano = 200;
  tentar();
  await vi.waitFor(() => expect(pacientes.hidden).toBe(false));
  expect(within(painel).getByLabelText('Motivo da revisão')).toBe(rascunho);
  expect(rascunho.value).toBe('Motivo em rascunho');
  await vi.waitFor(() => expect(laterais).toEqual([`/api/pacientes/${id}/retrato-equipe`]));

  faseVinculo = 'sessao_perdida';
  aba(true);
  aba(false);
  await vi.waitFor(() => expect(document.getElementById('login-view')?.hidden).toBe(false));
  expect(rascunho.isConnected).toBe(false);
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
  expect(document.getElementById('login-feedback')?.textContent).toContain(
    'O rascunho do plano foi descartado.',
  );
  expect(laterais).toEqual([`/api/pacientes/${id}/retrato-equipe`]);
  expect(consultasDaLista).toBe(listasAntes);
  expect(consultasVinculo).toBe(4);
});
