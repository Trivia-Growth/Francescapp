// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { fireEvent, within } from '@testing-library/dom';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { montarCascaParaTeste } from './teste-casca.js';

const id = '10000000-0000-4000-8000-000000000001';
const sessaoId = '20000000-0000-4000-8000-000000000001';
const envelope = (dados: unknown) => Response.json({ dados, request_id: id });
const pagina = (nome: string | null, cursor: string | null = null) =>
  envelope({
    itens: nome ? [{ id, nome, nome_preferencia: null, versao: 1 }] : [],
    proximo_cursor: cursor,
  });
const sessaoDaEquipe = (integral = false, perfil = 'administrador') =>
  envelope({
    session_id: sessaoId,
    usuario: { id, perfil, ativo: true, versao: 1 },
    capacidades: integral ? ['consultar_carteira_integral'] : [],
  });

type Pedido = { url: URL; sinal: AbortSignal | null | undefined; responder: (r: Response) => void };

async function abrir(rota?: '#carteira', modo: 'tecnica' | 'google' = 'tecnica') {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', modo);
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('fluxo-google', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessaoId);
  const pedidos: Pedido[] = [];
  const caminhos: string[] = [];
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    caminhos.push(url.pathname);
    if (['/api/sessao', '/api/pacientes', '/api/agenda/google/conexao'].includes(url.pathname))
      return new Promise<Response>((responder) => {
        pedidos.push({ url, sinal: init.signal, responder });
      });
    return new Response(null, { status: 503 });
  });
  onTestFinished(() => window.dispatchEvent(new Event('pagehide')));
  await montarCascaParaTeste(rota);
  const pedidosDe = (caminho: string) => pedidos.filter(({ url }) => url.pathname === caminho);
  const aguardar = async (caminho: string, n: number) =>
    vi.waitFor(() => {
      const pedido = pedidosDe(caminho)[n - 1];
      if (!pedido) throw new Error(`Pedido ${n} ausente: ${caminho}`);
      return pedido;
    });
  return {
    caminhos,
    agenda: () => aguardar('/api/agenda/google/conexao', 1),
    sessoes: (n: number) => aguardar('/api/sessao', n),
    paginas: (n: number) => aguardar('/api/pacientes', n),
    totalPaginas: () => pedidosDe('/api/pacientes').length,
  };
}

const casos = () => within(document.getElementById('lista-view') as HTMLElement);
const linhas = () => casos().queryAllByRole('button', { name: /^Abrir ficha de / });
const erroDaLista = () =>
  casos()
    .queryAllByRole('alert')
    .find((alerta) => alerta.textContent?.startsWith('Não foi possível consultar os casos.'));
const vazio = () =>
  casos().queryByText(/^Nenhum caso nesta página/, { selector: '.francescato-casos-resultados p' });

function irPara(hash: string) {
  window.history.pushState(null, '', hash);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

function visibilidade(oculta: boolean) {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(oculta);
  document.dispatchEvent(new Event('visibilitychange'));
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
  sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});

it('conserva a página confirmada e a busca durante falha transitória, retry e retorno da ficha', async () => {
  const leitura = await abrir('#carteira');
  const confirmar = await leitura.sessoes(1);
  expect(leitura.totalPaginas()).toBe(0);
  confirmar.responder(sessaoDaEquipe());
  (await leitura.paginas(1)).responder(pagina('Primeira pessoa', 'proximo'));
  await vi.waitFor(() => expect(linhas()).toHaveLength(1));
  casos().getByRole('button', { name: 'Próxima' }).click();
  const segunda = await leitura.paginas(2);
  expect(segunda.url.searchParams.get('cursor')).toBe('proximo');
  segunda.responder(pagina('Segunda pessoa', 'mais'));
  await vi.waitFor(() => expect(linhas()[0]?.textContent).toContain('Segunda pessoa'));
  fireEvent.change(casos().getByRole('searchbox'), { target: { value: 'Segunda' } });
  const rolar = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.spyOn(window, 'scrollY', 'get').mockReturnValueOnce(413).mockReturnValue(0);
  linhas()[0]?.click();
  await vi.waitFor(() => expect(location.hash).toContain('#paciente/'));
  irPara('#carteira');
  const releitura = await leitura.paginas(3);
  expect(releitura.url.searchParams.get('cursor')).toBe('proximo');
  expect(document.activeElement).toBe(linhas()[0]);
  expect(rolar).toHaveBeenCalledWith(0, 413);
  releitura.responder(new Response(null, { status: 503 }));
  await vi.waitFor(() => expect(erroDaLista()).toBeDefined());
  expect(linhas()[0]?.textContent).toContain('Segunda pessoa');
  expect((casos().getByRole('searchbox') as HTMLInputElement).value).toBe('Segunda');
  expect(
    within(casos().getByRole('navigation', { name: 'Páginas dos casos' })).getByText('Página 2'),
  ).toBeDefined();
  within(erroDaLista()?.parentElement as HTMLElement)
    .getByRole('button', { name: 'Tentar novamente' })
    .click();
  const retry = await leitura.paginas(4);
  expect(retry.url.search).toBe(releitura.url.search);
  expect(linhas()[0]?.textContent).toContain('Segunda pessoa');
  retry.responder(pagina('Segunda pessoa atualizada'));
  await vi.waitFor(() => expect(linhas()[0]?.textContent).toContain('Segunda pessoa atualizada'));
  expect(erroDaLista()).toBeUndefined();
});

it('mantém a Carteira neutra na revalidação inconclusiva e recomeça sem preview após mudança de audiência', async () => {
  const leitura = await abrir('#carteira');
  (await leitura.sessoes(1)).responder(sessaoDaEquipe(true));
  (await leitura.paginas(1)).responder(pagina('Projeção anterior', 'proximo'));
  await vi.waitFor(() => expect(linhas()).toHaveLength(1));
  casos().getByRole('button', { name: 'Próxima' }).click();
  const anterior = await leitura.paginas(2);

  visibilidade(true);
  visibilidade(false);
  expect(linhas()).toHaveLength(0);
  (await leitura.sessoes(2)).responder(new Response(null, { status: 503 }));
  const retry = await vi.waitFor(() => {
    const botao = document.querySelector<HTMLButtonElement>(
      '#revalidacao-status + div button:first-child',
    );
    expect(botao?.parentElement?.hidden).toBe(false);
    return botao;
  });
  expect(linhas()).toHaveLength(0);
  expect(leitura.totalPaginas()).toBe(2);
  retry?.click();
  (await leitura.sessoes(3)).responder(sessaoDaEquipe());
  const atual = await leitura.paginas(3);
  expect(atual.url.searchParams.has('cursor')).toBe(false);
  expect(anterior.sinal?.aborted).toBe(true);
  anterior.responder(pagina('Resposta tardia'));
  expect(linhas()).toHaveLength(0);
  expect(vazio()).toBeNull();
  atual.responder(pagina('Projeção vigente'));
  await vi.waitFor(() => expect(linhas()[0]?.textContent).toContain('Projeção vigente'));
});

it.each([401, 403])(
  'retira a página retida imediatamente quando a releitura retorna %i',
  async (status) => {
    const leitura = await abrir('#carteira');
    (await leitura.sessoes(1)).responder(sessaoDaEquipe());
    (await leitura.paginas(1)).responder(pagina('Página confirmada'));
    await vi.waitFor(() => expect(linhas()).toHaveLength(1));
    irPara('#regras');
    irPara('#carteira');
    const atual = await leitura.paginas(2);
    expect(linhas()).toHaveLength(1);
    atual.responder(new Response(null, { status }));
    await vi.waitFor(() => expect(linhas()).toHaveLength(0));
    expect(vazio()).toBeNull();
    if (status === 403) {
      expect(erroDaLista()).toBeDefined();
      irPara('#regras');
      irPara('#carteira');
      (await leitura.paginas(3)).responder(pagina(null));
      await vi.waitFor(() => expect(vazio()).not.toBeNull());
      expect(linhas()).toHaveLength(0);
    } else {
      expect(document.getElementById('login-view')?.hidden).toBe(false);
    }
  },
);

it('publica as primeiras linhas enquanto a agenda espera e não antecipa leituras por pessoa', async () => {
  const leitura = await abrir('#carteira', 'google');
  const confirmar = await leitura.sessoes(1);
  expect(leitura.caminhos).toEqual(['/api/sessao']);
  expect(vazio()).toBeNull();
  confirmar.responder(sessaoDaEquipe(false, 'profissional'));
  const lista = await leitura.paginas(1);
  const agenda = await leitura.agenda();
  expect(vazio()).toBeNull();
  expect(linhas()).toHaveLength(0);
  lista.responder(pagina('Pessoa com agenda lenta'));
  await vi.waitFor(() => expect(linhas()[0]?.textContent).toContain('Pessoa com agenda lenta'));
  expect(linhas()[0]?.hasAttribute('disabled')).toBe(false);
  linhas()[0]?.focus();
  expect(leitura.caminhos.filter((caminho) => caminho.startsWith('/api/pacientes'))).toEqual([
    '/api/pacientes',
    '/api/pacientes/resumo',
  ]);
  agenda.responder(new Response(null, { status: 503 }));
  await vi.waitFor(() => expect(casos().getByText('A agenda está indisponível.')).toBeDefined());
  expect(linhas()).toHaveLength(1);
});

it('compartilha a página padrão em voo entre a Home e o clique em Casos', async () => {
  const leitura = await abrir();
  // A Home do Profissional lê a carteira; a da Administradora é a Central (J3).
  (await leitura.sessoes(1)).responder(sessaoDaEquipe(false, 'profissional'));
  const aberta = await leitura.paginas(2);
  const anteriores = [await leitura.paginas(1), aberta];
  const padrao = anteriores.find(({ url }) => !url.searchParams.has('filtro_pendencia'));
  expect(padrao).toBeDefined();
  const atalho = document.querySelector<HTMLAnchorElement>('#casca-lateral a[href="#carteira"]');
  expect(atalho).toBeDefined();
  atalho?.focus();
  atalho?.click();
  expect(window.location.hash).toBe('#carteira');
  expect(vazio()).toBeNull();
  await vi.waitFor(() => {
    expect(padrao?.sinal?.aborted).toBe(false);
    expect(leitura.totalPaginas()).toBe(2);
  });
  padrao?.responder(pagina('Página compartilhada'));
  await vi.waitFor(() => expect(linhas()[0]?.textContent).toContain('Página compartilhada'));
  expect(leitura.totalPaginas()).toBe(2);
});

it('isola filtros e cursores mesmo quando o transporte ignora o cancelamento', async () => {
  const leitura = await abrir('#carteira');
  (await leitura.sessoes(1)).responder(sessaoDaEquipe());
  (await leitura.paginas(1)).responder(pagina('Página padrão', 'cursor-padrao'));
  await vi.waitFor(() => expect(linhas()).toHaveLength(1));
  casos().getByRole('button', { name: 'Próxima' }).click();
  const antiga = await leitura.paginas(2);
  expect(antiga.url.searchParams.get('cursor')).toBe('cursor-padrao');

  const filtro = document.querySelector<HTMLSelectElement>(
    '.francescato-filtros select[name="pendencia"]',
  );
  if (!filtro) throw new Error('Filtro de pendências ausente.');
  fireEvent.change(filtro, { target: { value: 'abertas' } });
  const abertas = await leitura.paginas(3);
  expect(abertas.url.searchParams.has('cursor')).toBe(false);
  expect(abertas.url.searchParams.get('filtro_pendencia')).toBe('abertas');
  fireEvent.change(filtro, { target: { value: 'nenhuma' } });
  const nenhuma = await leitura.paginas(4);
  expect(nenhuma.url.searchParams.has('cursor')).toBe(false);
  expect(nenhuma.url.searchParams.get('filtro_pendencia')).toBe('nenhuma');
  expect(antiga.sinal?.aborted).toBe(true);
  expect(abertas.sinal?.aborted).toBe(true);
  antiga.responder(pagina('Página tardia', 'cursor-vencido'));
  abertas.responder(pagina('Filtro tardio', 'cursor-abertas'));
  expect(vazio()).toBeNull();
  expect(linhas()).toHaveLength(0);

  nenhuma.responder(pagina(null, 'cursor-nenhuma'));
  await vi.waitFor(() => expect(vazio()).not.toBeNull());
  casos().getByRole('button', { name: 'Próxima' }).click();
  const segunda = await leitura.paginas(5);
  expect(segunda.url.searchParams.get('cursor')).toBe('cursor-nenhuma');
  expect(segunda.url.searchParams.get('filtro_pendencia')).toBe('nenhuma');
  expect(vazio()).toBeNull();
  segunda.responder(pagina('Pessoa do recorte atual'));
  await vi.waitFor(() => expect(linhas()[0]?.textContent).toContain('Pessoa do recorte atual'));
});

it('descarta o preview expirado mesmo se o TanStack ainda mantém o pedido em voo', async () => {
  const leitura = await abrir('#carteira');
  (await leitura.sessoes(1)).responder(sessaoDaEquipe());
  (await leitura.paginas(1)).responder(pagina('Preview com prazo'));
  await vi.waitFor(() => expect(linhas()).toHaveLength(1));
  irPara('#regras');
  irPara('#carteira');
  const atual = await leitura.paginas(2);
  expect(linhas()).toHaveLength(1);

  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_001);
  atual.responder(new Response(null, { status: 503 }));
  await vi.waitFor(() => expect(erroDaLista()).toBeDefined());
  expect(linhas()).toHaveLength(0);
  expect(vazio()).toBeNull();

  within(erroDaLista()?.parentElement as HTMLElement)
    .getByRole('button', { name: 'Tentar novamente' })
    .click();
  const retry = await leitura.paginas(3);
  expect(linhas()).toHaveLength(0);
  retry.responder(pagina(null));
  await vi.waitFor(() => expect(vazio()).not.toBeNull());
});

it.each(['carteira', 'home'] as const)(
  'reconfirma o recorte sem republicar o nome retido na volta para %s',
  async (destino) => {
    const emCasa = destino === 'home';
    const leitura = await abrir(emCasa ? undefined : '#carteira');
    const sessaoOriginal = () => sessaoDaEquipe(false, 'profissional');
    (await leitura.sessoes(1)).responder(sessaoOriginal());
    const nomeAnterior = 'Pessoa do recorte anterior';
    const nomeAtual = 'Pessoa do recorte vigente';
    const vista = () => document.getElementById(emCasa ? 'home-view' : 'lista-view');
    const paginasIniciais = emCasa ? 2 : 1;
    for (let n = 1; n <= paginasIniciais; n++)
      (await leitura.paginas(n)).responder(pagina(`[TESTE] ${nomeAnterior}`));
    await vi.waitFor(() => expect(vista()?.textContent).toContain(nomeAnterior));

    visibilidade(true);
    visibilidade(false);
    (await leitura.sessoes(2)).responder(sessaoOriginal());
    await leitura.paginas(paginasIniciais + 1);
    expect(vista()?.textContent).not.toContain(nomeAnterior);
    for (let n = 1; n <= paginasIniciais; n++)
      (await leitura.paginas(paginasIniciais + n)).responder(pagina(`[TESTE] ${nomeAtual}`));
    await vi.waitFor(() => expect(vista()?.textContent).toContain(nomeAtual));
    expect(vista()?.textContent).not.toContain(nomeAnterior);
  },
  10_000,
);
