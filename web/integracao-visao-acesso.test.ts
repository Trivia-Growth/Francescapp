// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { fireEvent, within } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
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

function preparar(rota: string, excecao: (url: URL) => Response | Promise<Response> | undefined) {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'interno');
  sessionStorage.setItem('fluxo-interno', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-interno', sessao);
  window.history.replaceState(null, '', rota);
  onTestFinished(() => window.dispatchEvent(new Event('pagehide')));
  const chamadas: URL[] = [];
  vi.stubGlobal('fetch', async (entrada: URL | string) => {
    const url = new URL(entrada, location.origin);
    const { pathname } = url;
    chamadas.push(url);
    const especifica = excecao(url);
    if (especifica) return especifica;
    if (pathname === '/api/sessao')
      return envelope({
        session_id: sessao,
        usuario: { id: ana, perfil: 'profissional', ativo: true, versao: 1 },
        capacidades: [],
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
    return new Response(null, { status: 503 });
  });
  return chamadas;
}

afterEach(() => {
  vi.unstubAllGlobals();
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
