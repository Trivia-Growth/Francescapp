// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { montarCascaParaTeste } from './teste-casca.js';
import { aguardarConfirmacao, responderConfirmacoes } from './confirmacao-prova.js';

const id = '10000000-0000-4000-8000-000000000001';
const sessionId = '20000000-0000-4000-8000-000000000001';
const envelope = (dados: unknown) => Response.json({ dados, request_id: id });
const abrirFicha = 'button[data-paciente-id]';

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
  window.history.replaceState(null, '', '/');
});

async function abrirAnamnese(): Promise<void> {
  await vi.waitFor(() => expect(document.querySelector(abrirFicha)).not.toBeNull());
  document.querySelector<HTMLButtonElement>(abrirFicha)?.click();
  document.getElementById('ficha-aba-anamnese')?.click();
}

it.each([404, 401])('abre paciente real e trata falha %s sem sucesso simulado', async (status) => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessionId);
  const caminhos: string[] = [];
  vi.stubGlobal('fetch', async (url: URL) => {
    caminhos.push(url.pathname);
    if (url.pathname === '/api/sessao')
      return envelope({
        session_id: sessionId,
        usuario: { id, perfil: 'profissional', ativo: true, versao: 1 },
        capacidades: [],
      });
    if (url.pathname === '/api/pacientes')
      return envelope({
        itens: [
          {
            id,
            nome: 'Paciente fictício',
            nome_preferencia: null,
            versao: 1,
          },
        ],
        proximo_cursor: null,
      });
    if (url.pathname === `/api/pacientes/${id}/anamnese`) return new Response(null, { status });
    throw new Error('Rota inesperada');
  });
  await montarCascaParaTeste('#carteira');
  await vi.waitFor(() => expect(document.querySelector(abrirFicha)).not.toBeNull());
  document.querySelector<HTMLButtonElement>(abrirFicha)?.click();
  expect(document.activeElement?.id).toBe('ficha-title');
  document.getElementById('ficha-aba-anamnese')?.click();
  /* Espera acrescentada em 26/11/2026, e a garantia é a mesma: abrir a aba consulta a
     anamnese daquele paciente. O que mudou foi o instante — a seção passou a chegar por
     importação dinâmica, para o código de cada aba só descer quando alguém a abre, então
     a consulta sai um passo depois do clique em vez de no mesmo quadro.
     A asserção não foi enfraquecida: continua exigindo o MESMO caminho, com o mesmo
     identificador de paciente. */
  await vi.waitFor(() => expect(caminhos).toContain(`/api/pacientes/${id}/anamnese`));
  if (status === 401) {
    await vi.waitFor(() => expect(document.getElementById('login-view')?.hidden).toBe(false));
    expect(document.getElementById('ficha-view')?.textContent).toBe('');
    expect(document.getElementById('ficha-view')?.hidden).toBe(true);
    expect(document.activeElement?.id).toBe('login-title');
  } else {
    await vi.waitFor(() =>
      expect(document.getElementById('ficha-painel')?.textContent).not.toContain('Carregando'),
    );
    expect(document.querySelector('[data-secao="anamnese"] form')).toBeNull();
    document.getElementById('ficha-voltar')?.click();
    expect(document.activeElement).toBe(document.querySelector(abrirFicha));
    expect(document.getElementById('ficha-view')?.textContent).toBe('');
  }
});

it('protege edição não salva ao trocar de seção, fechar, sair ou recarregar', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessionId);
  const confirmacoes = responderConfirmacoes(false, 'existente');
  vi.stubGlobal('fetch', async (url: URL) => {
    if (url.pathname === '/api/sessao')
      return envelope({
        session_id: sessionId,
        usuario: { id, perfil: 'profissional', ativo: true, versao: 1 },
        capacidades: [],
      });
    if (url.pathname === '/api/pacientes')
      return envelope({
        itens: [{ id, nome: 'Paciente fictício', nome_preferencia: null, versao: 1 }],
        proximo_cursor: null,
      });
    if (url.pathname === `/api/pacientes/${id}/anamnese`) return envelope(null);
    throw new Error('Rota inesperada');
  });
  await montarCascaParaTeste('#carteira');
  await abrirAnamnese();
  await vi.waitFor(() =>
    expect(document.querySelector('[data-secao="anamnese"] form')).not.toBeNull(),
  );
  const campo = document.querySelector<HTMLInputElement>('[data-secao="anamnese"] input');
  if (!campo) throw new Error('Campo indisponível');
  campo.value = 'Seção fictícia';
  campo.dispatchEvent(new Event('input', { bubbles: true }));
  document.getElementById('ficha-aba-plano')?.click();
  await aguardarConfirmacao();
  expect(confirmacoes.chamadas).toHaveLength(1);
  // Anamnese vive em "Mais seções" (destinos primários de 3.1): "aria-current" marca a
  // seção ativa ali, "aria-selected" é só da tablist.
  expect(document.getElementById('ficha-aba-anamnese')?.getAttribute('aria-current')).toBe('true');
  document.getElementById('ficha-voltar')?.click();
  await aguardarConfirmacao();
  expect(confirmacoes.chamadas).toHaveLength(2);
  expect(document.getElementById('ficha-view')?.hidden).toBe(false);
  document.getElementById('logout')?.click();
  await aguardarConfirmacao();
  expect(confirmacoes.chamadas).toHaveLength(3);
  expect(document.getElementById('patients-view')?.hidden).toBe(false);
  const saida = new Event('beforeunload', { cancelable: true });
  expect(window.dispatchEvent(saida)).toBe(false);
  confirmacoes.resposta = true;
  document.getElementById('ficha-voltar')?.click();
  await aguardarConfirmacao();
  expect(document.getElementById('ficha-view')?.hidden).toBe(true);
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
  confirmacoes.encerrar();
});

it.each([true, false])('exibe histórico apenas quando disponibilidade é %s', async (disponivel) => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessionId);
  vi.stubGlobal('fetch', async (url: URL) => {
    if (url.pathname === '/api/sessao')
      return envelope({
        session_id: sessionId,
        usuario: { id, perfil: 'profissional', ativo: true, versao: 1 },
        capacidades: [],
      });
    if (url.pathname === '/api/pacientes')
      return envelope({
        itens: [{ id, nome: 'Paciente fictício', nome_preferencia: null, versao: 1 }],
        proximo_cursor: null,
      });
    if (url.pathname === '/api/anamnese/historico/disponibilidade') return envelope({ disponivel });
    if (url.pathname === `/api/pacientes/${id}/anamnese`) return envelope(null);
    throw new Error('Rota inesperada');
  });
  await montarCascaParaTeste('#carteira');
  await abrirAnamnese();
  await vi.waitFor(() =>
    expect(document.querySelector('[data-secao="anamnese"] form')).not.toBeNull(),
  );
  expect(
    document.querySelector('[data-secao="anamnese"]')?.textContent?.includes('Consultar histórico'),
  ).toBe(disponivel);
});

it('revalida pela Anamnese fora do recorte e mantém a ficha neutra na recusa da seção', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessionId);
  let revogado = false;
  let saiuDoRecorte = false;
  let consultasVinculo = 0;
  let consultasDaLista = 0;
  let consultasLaterais = 0;
  const pedidosPaginados: string[] = [];
  vi.stubGlobal('fetch', async (url: URL) => {
    if (url.pathname === '/api/sessao')
      return envelope({
        session_id: sessionId,
        usuario: { id, perfil: 'profissional', ativo: true, versao: 1 },
        capacidades: [],
      });
    if (url.pathname === '/api/pacientes') {
      consultasDaLista++;
      if (url.searchParams.has('cursor')) pedidosPaginados.push(url.search);
      return envelope({
        itens: saiuDoRecorte
          ? []
          : [{ id, nome: 'Pessoa fictícia', nome_preferencia: null, versao: 1 }],
        proximo_cursor: saiuDoRecorte ? 'outra-pagina' : null,
      });
    }
    if (url.pathname === `/api/pacientes/${id}/anamnese`) {
      consultasVinculo++;
      return revogado ? new Response(null, { status: 403 }) : envelope(null);
    }
    if (url.pathname === `/api/pacientes/${id}/pendencias`) consultasLaterais++;
    return new Response(null, { status: 503 });
  });
  const abrirAba = () => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
  };
  try {
    await montarCascaParaTeste('#carteira');
    await vi.waitFor(() => expect(document.querySelector(abrirFicha)).not.toBeNull());
    const filtro = document.querySelector<HTMLSelectElement>('#filtro-carteira-pendencia');
    if (!filtro) throw new Error('Filtro indisponível');
    filtro.value = 'abertas';
    filtro.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(consultasDaLista).toBe(2));
    await abrirAnamnese();
    const campo = () => document.querySelector<HTMLInputElement>('[data-secao="anamnese"] input');
    await vi.waitFor(() => expect(campo()).not.toBeNull());
    const rascunho = campo();
    if (!rascunho) throw new Error('Rascunho indisponível');
    rascunho.value = 'Rascunho fictício';
    rascunho.dispatchEvent(new Event('input', { bubbles: true }));
    saiuDoRecorte = true;
    const antes = consultasVinculo;
    const lateraisAntes = consultasLaterais;
    abrirAba();
    expect(document.getElementById('patients-view')?.hidden).toBe(true);
    await vi.waitFor(() => expect(document.getElementById('patients-view')?.hidden).toBe(false));
    expect(consultasVinculo).toBeGreaterThan(antes);
    expect(consultasDaLista).toBe(3);
    expect(pedidosPaginados).toEqual([]);
    expect(consultasLaterais).toBe(lateraisAntes);
    expect(campo()).toBe(rascunho);
    expect(campo()?.value).toBe('Rascunho fictício');
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
    revogado = true;
    abrirAba();
    await vi.waitFor(() => expect(campo()).toBeNull());
    expect(document.getElementById('patients-view')?.hidden).toBe(true);
    expect(document.getElementById('login-view')?.hidden).toBe(true);
    expect(document.activeElement?.textContent).toBe('Tentar novamente');
    expect(consultasLaterais).toBe(lateraisAntes);
    const voltar = document.activeElement?.nextElementSibling as HTMLButtonElement;
    voltar.click();
    await vi.waitFor(() => expect(document.getElementById('lista-view')?.hidden).toBe(false));
    expect(document.getElementById('ficha-view')?.textContent).toBe('');
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
  } finally {
    Reflect.deleteProperty(document, 'hidden');
  }
});

it('invalida a página retida quando o servidor confirma gravação da Anamnese', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessionId);
  let gravou = false;
  let responderLista: ((r: Response) => void) | undefined;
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
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    if (url.pathname === '/api/sessao')
      return envelope({
        session_id: sessionId,
        usuario: { id, perfil: 'profissional', ativo: true, versao: 1 },
        capacidades: [],
      });
    if (url.pathname === '/api/pacientes')
      return gravou
        ? new Promise<Response>((resolver) => {
            responderLista = resolver;
          })
        : pagina('Sinal anterior');
    if (url.pathname === `/api/pacientes/${id}/anamnese` && init.method === 'PATCH') {
      gravou = true;
      const { secoes } = JSON.parse(String(init.body));
      return envelope({ versao: 1, secoes });
    }
    if (url.pathname === `/api/pacientes/${id}/anamnese`) return envelope(null);
    return new Response(null, { status: 503 });
  });
  await montarCascaParaTeste('#carteira');
  const lista = document.getElementById('lista-view');
  await vi.waitFor(() => expect(lista?.textContent).toContain('Sinal anterior'));
  await abrirAnamnese();
  const form = () => document.querySelector<HTMLFormElement>('[data-secao="anamnese"] form');
  await vi.waitFor(() => expect(form()).not.toBeNull());
  const [secao, campo] = form()?.querySelectorAll('input') ?? [];
  if (!secao || !campo) throw new Error('Campos indisponíveis');
  secao.value = 'Seção fictícia';
  campo.value = 'Campo fictício';
  [...(form()?.querySelectorAll('button') ?? [])]
    .find(({ textContent }) => textContent === 'Adicionar campo')
    ?.click();
  form()?.requestSubmit();
  await vi.waitFor(() =>
    expect(document.getElementById('ficha-painel')?.textContent).toContain('Anamnese salva'),
  );
  document.getElementById('ficha-voltar')?.click();
  await vi.waitFor(() => expect(responderLista).toBeDefined());
  expect(lista?.textContent).not.toContain('Sinal anterior');
  responderLista?.(pagina('Sinal atualizado'));
  await vi.waitFor(() => expect(lista?.textContent).toContain('Sinal atualizado'));
});

it('administrador revalida sem consultar Edição desligada e mantém o caso neutro na recusa da seção', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessionId);
  let casoNaCarteira = true;
  let falhaSessao = false;
  let statusAnamnese = 200;
  let consultasCarteira = 0;
  let consultasAnamnese = 0;
  let consultasEdicao = 0;
  let sondagensEdicao = 0;
  const laterais: string[] = [];
  vi.stubGlobal('fetch', async (entrada: URL | string) => {
    const caminho = new URL(entrada, location.origin).pathname;
    if (caminho === '/api/sessao')
      return falhaSessao
        ? new Response(null, { status: 503 })
        : envelope({
            session_id: sessionId,
            usuario: { id, perfil: 'administrador', ativo: true, versao: 1 },
            capacidades: ['administrar_cadastro', 'consultar_carteira_integral'],
          });
    if (caminho === '/api/pacientes') {
      consultasCarteira++;
      return envelope({
        itens: casoNaCarteira
          ? [{ id, nome: 'Pessoa fictícia', nome_preferencia: null, versao: 1 }]
          : [],
        proximo_cursor: casoNaCarteira ? null : 'outra-pagina',
      });
    }
    if (caminho === '/api/pacientes/edicao/disponibilidade') {
      sondagensEdicao++;
      return envelope({ disponivel: false });
    }
    if (caminho === `/api/pacientes/${id}`) {
      consultasEdicao++;
      return new Response(null, { status: 503 });
    }
    if (caminho === `/api/pacientes/${id}/anamnese`) {
      consultasAnamnese++;
      return statusAnamnese === 200
        ? envelope(null)
        : new Response(null, { status: statusAnamnese });
    }
    if (!casoNaCarteira && caminho.startsWith(`/api/pacientes/${id}/`)) laterais.push(caminho);
    return new Response(null, { status: 503 });
  });
  await montarCascaParaTeste('#carteira');
  await abrirAnamnese();
  const campo = () => document.querySelector<HTMLInputElement>('[data-secao="anamnese"] input');
  await vi.waitFor(() => expect(campo()).not.toBeNull());
  const rascunho = campo();
  if (!rascunho) throw new Error('Rascunho indisponível');
  rascunho.value = 'Rascunho fictício';
  rascunho.dispatchEvent(new Event('input', { bubbles: true }));
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
  const pagina = () => document.getElementById('patients-view');
  const status = () => document.getElementById('revalidacao-status')?.textContent;
  const voltar = () =>
    document.querySelector<HTMLButtonElement>('#revalidacao-status + div button:last-child');
  const tentar = () => {
    expect(document.activeElement?.textContent).toBe('Tentar novamente');
    (document.activeElement as HTMLButtonElement).click();
  };

  falhaSessao = true;
  const antesDaSessao = consultasCarteira;
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.waitFor(() => expect(status()).toContain('confirmar a sessão'));
  expect(pagina()?.hidden).toBe(true);
  expect(document.getElementById('login-view')?.hidden).toBe(true);
  expect(voltar()?.hidden).toBe(true);
  expect(consultasCarteira).toBe(antesDaSessao);
  expect(campo()).toBe(rascunho);

  falhaSessao = false;
  const propriaAntes = consultasAnamnese;
  tentar();
  await vi.waitFor(() => expect(pagina()?.hidden).toBe(false));
  expect(consultasCarteira).toBe(antesDaSessao + 1);
  expect(consultasAnamnese).toBe(propriaAntes);
  expect(sondagensEdicao).toBeGreaterThan(0);
  expect(consultasEdicao).toBe(0);
  expect(campo()).toBe(rascunho);
  expect(campo()?.value).toBe('Rascunho fictício');

  casoNaCarteira = false;
  statusAnamnese = 503;
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.waitFor(() => expect(status()).toContain('confirmar o acesso ao caso'));
  expect(pagina()?.hidden).toBe(true);
  expect(voltar()?.hidden).toBe(false);
  expect(campo()).toBe(rascunho);
  expect(consultasAnamnese).toBe(propriaAntes + 1);

  statusAnamnese = 403;
  tentar();
  await vi.waitFor(() => expect(campo()).toBeNull());
  expect(pagina()?.hidden).toBe(true);
  expect(window.location.hash).toBe(`#paciente/${id}/anamnese`);
  expect(document.getElementById('login-view')?.hidden).toBe(true);
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
  expect(consultasEdicao).toBe(0);
  expect(laterais).toEqual([]);
});
