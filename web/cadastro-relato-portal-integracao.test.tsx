// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { originalRelatoPortalSchema } from '../packages/contracts/src/cadastro-relato-portal.js';
import type { z } from 'zod';
import { ClienteFFCM, FalhaApi } from './api.js';
import { PainelRelatoPortal } from './painel-pre-anamnese.js';
import { SecaoCadastroRelatoFamiliar } from './secao-dados-familiar.js';

const caso = '10000000-0000-4000-8000-000000000001';
const sessao = '20000000-0000-4000-8000-000000000001';
const autor = '30000000-0000-4000-8000-000000000001';
const relato = '40000000-0000-4000-8000-000000000001';
const comando = '50000000-0000-4000-8000-000000000001';
const inicial = { paciente_id: caso, estado: 'inicial' } as const;
const original = {
  id: relato,
  paciente_id: caso,
  autor_id: autor,
  origem: 'portal',
  versao: 1,
  recebido_em: '2026-12-14T12:00:00Z',
  texto: '[TESTE] Relato original.',
} as const;
const dados = { id: caso, nome: '[TESTE] Pessoa', nome_preferencia: null };
const envelope = (dados: unknown) => Response.json({ dados, request_id: caso });

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

it('só consulta o relato familiar quando a seção é aberta e respeita 404 da flag', async () => {
  const consultarCadastroRelatoPortal = vi
    .fn()
    .mockRejectedValue(new FalhaApi('nao_encontrado', 404));
  const aoPerderAcesso = vi.fn();
  const tela = render(
    <SecaoCadastroRelatoFamiliar
      dados={dados}
      escopoSessao={sessao}
      aoPerderAcesso={aoPerderAcesso}
      servico={{ consultarCadastroRelatoPortal, operarCadastroRelatoPortal: vi.fn() }}
    />,
  );
  expect(consultarCadastroRelatoPortal).not.toHaveBeenCalled();
  const detalhes = tela.container.querySelector('details');
  if (!detalhes) throw new Error('Seção ausente');
  detalhes.open = true;
  await screen.findByText('O cadastro e relato está indisponível neste momento.');
  expect(consultarCadastroRelatoPortal).toHaveBeenCalledOnce();
  expect(aoPerderAcesso).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'Conferi os dados e quero continuar' })).toBeNull();
});

it.each([
  [401, 'nao_autenticado'],
  [403, 'sem_permissao'],
] as const)('descarta o rascunho e notifica o Portal após %s', async (status, codigo) => {
  const falha = new FalhaApi(codigo, status);
  const rascunho = {
    estado: 'rascunho',
    paciente_id: caso,
    revisao: { id: relato, versao: 1 },
    texto: '[TESTE] Rascunho da sessão anterior.',
  } as const;
  const consultarCadastroRelatoPortal = vi
    .fn()
    .mockResolvedValueOnce(rascunho)
    .mockResolvedValue(inicial);
  const operarCadastroRelatoPortal = vi.fn().mockRejectedValue(falha);
  const aoPerderAcesso = vi.fn();
  const tela = render(
    <SecaoCadastroRelatoFamiliar
      dados={dados}
      escopoSessao={sessao}
      aoPerderAcesso={aoPerderAcesso}
      servico={{ consultarCadastroRelatoPortal, operarCadastroRelatoPortal }}
    />,
  );
  const detalhes = tela.container.querySelector('details');
  if (!detalhes) throw new Error('Seção ausente');
  detalhes.open = true;
  const campo = await screen.findByRole('textbox', { name: 'Seu relato' });
  expect((campo as HTMLTextAreaElement).value).toBe(rascunho.texto);
  const edicao = '[TESTE] Texto ainda não salvo.';
  fireEvent.change(campo, { target: { value: edicao } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar rascunho' }));
  await vi.waitFor(() => expect(screen.queryByRole('textbox', { name: 'Seu relato' })).toBeNull());
  expect(aoPerderAcesso).toHaveBeenCalledExactlyOnceWith(falha);
  expect(operarCadastroRelatoPortal).toHaveBeenCalledOnce();
  expect(screen.queryByDisplayValue(edicao)).toBeNull();
  expect(screen.queryByDisplayValue(rascunho.texto)).toBeNull();
});

it('abre o original só pelo ID informado, apresenta a origem e limpa o resultado ao fechar', async () => {
  const ler = vi.fn(async () => original);
  const tela = render(<PainelRelatoPortal ler={ler} acessoPerdido={() => false} />);
  const detalhes = tela.container.querySelector('details');
  if (!detalhes) throw new Error('Painel ausente');
  expect(ler).not.toHaveBeenCalled();
  detalhes.open = true;
  const campo = screen.getByLabelText('Referência do relato');
  fireEvent.change(campo, { target: { value: relato } });
  fireEvent.click(screen.getByRole('button', { name: 'Abrir original' }));
  await screen.findByText(original.texto);
  expect(ler).toHaveBeenCalledWith(relato, expect.any(AbortSignal));
  expect(screen.getByText('Portal da Família')).toBeTruthy();
  expect(screen.getByText(autor)).toBeTruthy();
  expect(tela.container.querySelector('time')?.dateTime).toBe(original.recebido_em);
  expect(screen.queryByRole('button', { name: /incorporar/i })).toBeNull();
  detalhes.open = false;
  await vi.waitFor(() => expect(screen.queryByText(original.texto)).toBeNull());
});

it('cancela a leitura clínica ao trocar de caso e descarta a resposta antiga', async () => {
  const ler =
    vi.fn<
      (id: string, sinal: AbortSignal) => Promise<z.infer<typeof originalRelatoPortalSchema>>
    >();
  let responder!: (resultado: typeof original) => void;
  ler.mockImplementation(
    () =>
      new Promise((resolve) => {
        responder = resolve;
      }),
  );
  const tela = render(<PainelRelatoPortal key={caso} ler={ler} acessoPerdido={() => false} />);
  const detalhes = tela.container.querySelector('details');
  if (!detalhes) throw new Error('Painel ausente');
  detalhes.open = true;
  fireEvent.change(screen.getByLabelText('Referência do relato'), { target: { value: relato } });
  fireEvent.click(screen.getByRole('button', { name: 'Abrir original' }));
  const sinal = ler.mock.calls[0]?.[1];
  tela.rerender(<PainelRelatoPortal key="outro-caso" ler={ler} acessoPerdido={() => false} />);
  expect(sinal?.aborted).toBe(true);
  await act(async () => responder(original));
  expect(screen.queryByText(original.texto)).toBeNull();
});

it.each([
  [403, 'sem_permissao'],
  [404, 'nao_encontrado'],
] as const)(
  'mostra a mesma recusa clínica com %s e preserva a Anamnese',
  async (status, codigo) => {
    const acessoPerdido = vi.fn(() => true);
    const ler = vi
      .fn()
      .mockResolvedValueOnce(original)
      .mockRejectedValue(new FalhaApi(codigo, status));
    const tela = render(
      <>
        <PainelRelatoPortal ler={ler} acessoPerdido={acessoPerdido} />
        <section aria-label="Anamnese" />
      </>,
    );
    const anamnese = screen.getByRole('region', { name: 'Anamnese' });
    const detalhes = tela.container.querySelector('details');
    if (!detalhes) throw new Error('Painel ausente');
    detalhes.open = true;
    fireEvent.change(screen.getByLabelText('Referência do relato'), { target: { value: relato } });
    const abrir = screen.getByRole('button', { name: 'Abrir original' });
    fireEvent.click(abrir);
    await screen.findByText(original.texto);
    fireEvent.click(abrir);
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Não foi possível abrir o relato com esta referência.',
    );
    expect(screen.queryByText(original.texto)).toBeNull();
    expect(screen.queryByText(autor)).toBeNull();
    expect(acessoPerdido).not.toHaveBeenCalled();
    expect(detalhes.open).toBe(true);
    expect(screen.getByRole('region', { name: 'Anamnese' })).toBe(anamnese);
  },
);

it('envia a chave da tela pela mesma origem com x-sessao, sem query ou cache', async () => {
  sessionStorage.setItem('modo-acesso', 'familiar');
  sessionStorage.setItem('fluxo-familiar', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-familiar', sessao);
  const caminhoFamiliar = `/api/familiar/pacientes/${caso}/cadastro-relato`;
  const rota = vi.fn(async (url: URL, opcoes: RequestInit) => {
    if (url.pathname === '/api/familiar/sessao')
      return envelope({
        session_id: sessao,
        usuario: { id: autor, perfil: 'familia', ativo: true, versao: 1 },
        capacidades: [],
      });
    expect(url.origin).toBe(window.location.origin);
    expect(url.search).toBe('');
    expect(url.pathname).toBe(caminhoFamiliar);
    expect(new Headers(opcoes.headers).get('x-sessao')).toBe(sessao);
    expect(opcoes.cache).toBe('no-store');
    return envelope(inicial);
  });
  vi.stubGlobal('fetch', rota);
  const cliente = new ClienteFFCM();
  await cliente.consultarSessaoFamiliar();
  await cliente.consultarCadastroRelatoPortal(caso);
  const pedido = {
    acao: 'salvar',
    comando_id: comando,
    revisao: null,
    texto: '[TESTE] Rascunho',
  } as const;
  await cliente.operarCadastroRelatoPortal(caso, pedido);
  await cliente.operarCadastroRelatoPortal(caso, pedido);
  const chamadas = rota.mock.calls.filter(([url]) => url.pathname === caminhoFamiliar);
  expect(chamadas.map(([, opcoes]) => opcoes.method)).toEqual(['GET', 'POST', 'POST']);
  expect(chamadas.slice(1).map(([, opcoes]) => JSON.parse(String(opcoes.body)))).toEqual([
    pedido,
    pedido,
  ]);
  await expect(cliente.lerOriginalRelatoPortal(caso, relato)).rejects.toMatchObject({
    status: 503,
  });
  expect(rota).toHaveBeenCalledTimes(4);
});

// C3: nenhuma interface da 2A monta sem a sondagem confirmar a entrada ligada. A sondagem falha
// fechada e a sessão familiar dedicada a alcança, como a equipe.
it.each([
  [
    'entrada desligada (404)',
    () =>
      Response.json(
        { erro: { codigo: 'nao_encontrado', mensagem: 'x' }, request_id: caso },
        { status: 404 },
      ),
    false,
  ],
  [
    'Edge indisponível (503)',
    () =>
      Response.json(
        { erro: { codigo: 'servico_indisponivel', mensagem: 'x' }, request_id: caso },
        { status: 503 },
      ),
    false,
  ],
  ['resposta fora do contrato', () => envelope({ disponivel: false }), false],
  ['entrada ligada', () => envelope({ disponivel: true }), true],
] as const)('sonda a 2A pela família dedicada: %s', async (_rotulo, responder, esperado) => {
  sessionStorage.setItem('modo-acesso', 'familiar');
  sessionStorage.setItem('fluxo-familiar', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-familiar', sessao);
  const rota = vi.fn(async (url: URL, opcoes: RequestInit) => {
    if (url.pathname === '/api/familiar/sessao')
      return envelope({
        session_id: sessao,
        usuario: { id: autor, perfil: 'familia', ativo: true, versao: 1 },
        capacidades: [],
      });
    expect(url.pathname).toBe('/api/familiar/cadastro-relato/disponibilidade');
    expect(url.search).toBe('');
    expect(opcoes.method).toBe('GET');
    return responder();
  });
  vi.stubGlobal('fetch', rota);
  const cliente = new ClienteFFCM();
  await cliente.consultarSessaoFamiliar();
  await expect(cliente.disponibilidadeRelatoPortal()).resolves.toBe(esperado);
  expect(rota).toHaveBeenCalledTimes(2);
});

it('sonda a 2A sem rede como indisponível, sem lançar', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('[TESTE] sem rede')));
  await expect(new ClienteFFCM().disponibilidadeRelatoPortal()).resolves.toBe(false);
});
