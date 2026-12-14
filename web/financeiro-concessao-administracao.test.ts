// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createElement, type ComponentProps, Fragment } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TelaFinanceiroConcessao } from './financeiro-concessao-administracao.js';
import type { ConcessaoFinanceira } from '../packages/contracts/src/index.ts';
import type { ServicoFinanceiro } from './servico-financeiro-http.ts';
import { FalhaApi } from './api.ts';
import { Confirmacoes } from './confirmacao.js';

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
});

function montarFinanceiroConcessaoAdministracao(
  raiz: HTMLElement,
  servico: ComponentProps<typeof TelaFinanceiroConcessao>['servico'],
) {
  document.body.append(raiz);
  return render(
    createElement(
      Fragment,
      null,
      createElement(TelaFinanceiroConcessao, { servico }),
      createElement(Confirmacoes),
    ),
    { container: raiz },
  ).unmount;
}

/** Dados fictícios. Nenhum e-mail real, e nenhum valor financeiro em lugar nenhum. */
const concessaoAdmin = 'a0000000-0000-4000-8000-000000000001';
const concessaoColega = 'b0000000-0000-4000-8000-000000000002';

const linhas = (): ConcessaoFinanceira[] => [
  {
    concessao_id: concessaoAdmin,
    usuario_id: 'c0000000-0000-4000-8000-000000000003',
    email: 'admin.ficticia@exemplo.test',
    perfil: 'administrador',
    estado: 'vinculada',
    habilitado: false,
    versao: 0,
  },
  {
    concessao_id: concessaoColega,
    usuario_id: 'd0000000-0000-4000-8000-000000000004',
    email: 'colega.ficticia@exemplo.test',
    perfil: 'profissional',
    estado: 'vinculada',
    habilitado: true,
    versao: 2,
  },
];

function servico(sobrepor: Partial<ServicoFinanceiro> = {}) {
  return {
    listarConcessoes: vi.fn().mockResolvedValue(linhas()),
    gravarConcessao: vi.fn(),
    converterConta: vi.fn(),
    consultarCatalogo: vi.fn(),
    consultarAudiencia: vi.fn(),
    listarValores: vi.fn(),
    registrarValor: vi.fn(),
    listarDespesas: vi.fn(),
    registrarDespesa: vi.fn(),
    enviarComprovante: vi.fn(),
    baixarComprovante: vi.fn(),
    consultarApuracao: vi.fn(),
    ...sobrepor,
  } satisfies ServicoFinanceiro & { listarConcessoes: ReturnType<typeof vi.fn> };
}

const caixaDe = (raiz: HTMLElement, concessao: string) =>
  raiz.querySelector<HTMLInputElement>(`#financeiro-concessao-${concessao}`);

it('lista a equipe sem revelar nenhum conteúdo financeiro', async () => {
  const raiz = document.createElement('div');
  const api = servico();
  montarFinanceiroConcessaoAdministracao(raiz, api);
  await vi.waitFor(() => expect(raiz.textContent).toContain('colega.ficticia@exemplo.test'));
  expect(raiz.textContent).toContain('Profissional');
  expect(raiz.textContent).toContain('Acesso ativo');
  // A tela concede audiência; não mostra valor, despesa nem apuração de ninguém.
  for (const proibido of ['R$', 'centavos', 'despesa', 'apuraç', 'comprovante'])
    expect(raiz.textContent?.toLowerCase()).not.toContain(proibido.toLowerCase());
  expect(api.listarValores).not.toHaveBeenCalled();
  expect(api.listarDespesas).not.toHaveBeenCalled();
  expect(api.consultarApuracao).not.toHaveBeenCalled();
  expect(raiz.textContent).toContain('1 profissional marcado');
});

it('cancela sem escrita e, após confirmar, aplica a revogação devolvida pelo servidor', async () => {
  const raiz = document.createElement('div');
  const colega = linhas()[1];
  if (!colega) throw new Error('Equipe fictícia incompleta.');
  const api = servico({
    gravarConcessao: vi.fn().mockResolvedValue({ ...colega, habilitado: false, versao: 3 }),
  });
  montarFinanceiroConcessaoAdministracao(raiz, api);
  const chave = (await screen.findByRole('switch', {
    name: /colega.ficticia/,
  })) as HTMLInputElement;
  fireEvent.click(chave);
  fireEvent.click(await screen.findByRole('button', { name: 'Cancelar' }));
  await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(chave.checked).toBe(true);
  expect(api.gravarConcessao).not.toHaveBeenCalled();

  fireEvent.click(chave);
  expect(chave.checked).toBe(true);
  fireEvent.click(await screen.findByRole('button', { name: 'Retirar acesso' }));
  await vi.waitFor(() =>
    expect(api.gravarConcessao).toHaveBeenCalledWith(
      { concessao_id: concessaoColega, habilitado: false, versao_esperada: 2 },
      expect.any(String),
    ),
  );
  await screen.findByText('Salvo');
  expect(chave.checked).toBe(false);
  expect(api.listarConcessoes).toHaveBeenCalledOnce();
});

it('mostra o acesso inerente ao perfil e reverte uma tentativa recusada pelo servidor', async () => {
  const raiz = document.createElement('div');
  const api = servico({
    gravarConcessao: vi.fn().mockRejectedValue(new FalhaApi('conflito', 409)),
  });
  montarFinanceiroConcessaoAdministracao(raiz, api);
  await screen.findByText('Acesso já incluído na função.');
  expect(caixaDe(raiz, concessaoAdmin)).toBeNull();
  const chave = (await screen.findByRole('switch', {
    name: /colega.ficticia/,
  })) as HTMLInputElement;
  fireEvent.click(chave);
  fireEvent.click(await screen.findByRole('button', { name: 'Retirar acesso' }));
  await screen.findByText('A permissão mudou. Recarregue e confira o acesso da pessoa.');
  expect(chave.checked).toBe(true);
  expect(screen.queryByText('Salvo')).toBeNull();
  expect(api.gravarConcessao).toHaveBeenCalledTimes(1);
});

it('a negativa de quem não é Administrador aparece sem lista nenhuma', async () => {
  const raiz = document.createElement('div');
  const api = servico({
    listarConcessoes: vi.fn().mockRejectedValue(new FalhaApi('sem_permissao', 403)),
  });
  montarFinanceiroConcessaoAdministracao(raiz, api);
  await vi.waitFor(() =>
    expect(raiz.textContent).toContain('Sua conta não pode ver quem vê o financeiro'),
  );
  expect(raiz.querySelectorAll('form')).toHaveLength(0);
});

/* Fatia 7: conversão de conta profissional marcada em conta do Financeiro. */
const botaoDe = (raiz: HTMLElement, texto: string) => {
  const alvo = [...raiz.querySelectorAll('button')].find((item) => item.textContent === texto);
  if (!alvo) throw new Error(`Botão ausente: ${texto}`);
  return alvo;
};

it('converte a conta marcada só depois da confirmação, com a versão mostrada', async () => {
  const raiz = document.createElement('div');
  const converterConta = vi.fn().mockResolvedValue({});
  const api = servico({ converterConta });
  montarFinanceiroConcessaoAdministracao(raiz, api);
  await vi.waitFor(() => botaoDe(raiz, 'Converter em conta do Financeiro'));
  // Administrador não recebe a oferta: só a linha da profissional marcada.
  expect(raiz.querySelectorAll('button').length).toBeGreaterThan(0);
  expect(
    [...raiz.querySelectorAll('button')].filter(
      (item) => item.textContent === 'Converter em conta do Financeiro',
    ),
  ).toHaveLength(1);
  botaoDe(raiz, 'Converter em conta do Financeiro').click();
  await screen.findByText(/precisará entrar de novo/);
  expect(converterConta).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole('button', { name: 'Confirmar conversão' }));
  await vi.waitFor(() => expect(converterConta).toHaveBeenCalledTimes(1));
  expect(converterConta.mock.calls[0]?.slice(0, 2)).toEqual([concessaoColega, 2]);
  await vi.waitFor(() => expect(api.listarConcessoes).toHaveBeenCalledTimes(2));
});

it('recusa da conversão explica vínculo de caso e não recarrega como sucesso', async () => {
  const raiz = document.createElement('div');
  const converterConta = vi.fn().mockRejectedValue(new FalhaApi('conflito', 409));
  const api = servico({ converterConta });
  montarFinanceiroConcessaoAdministracao(raiz, api);
  await vi.waitFor(() => botaoDe(raiz, 'Converter em conta do Financeiro'));
  botaoDe(raiz, 'Converter em conta do Financeiro').click();
  fireEvent.click(await screen.findByRole('button', { name: 'Confirmar conversão' }));
  await vi.waitFor(() => expect(raiz.textContent).toContain('ainda está vinculada a algum caso'));
  expect(api.listarConcessoes).toHaveBeenCalledTimes(1);
});

it('a conta do Financeiro aparece como tal, sem marca a alternar', async () => {
  const raiz = document.createElement('div');
  const listarConcessoes = vi.fn().mockResolvedValue([
    {
      concessao_id: concessaoColega,
      usuario_id: 'd0000000-0000-4000-8000-000000000004',
      email: 'bia.ficticia@exemplo.test',
      perfil: 'financeiro',
      estado: 'vinculada',
      habilitado: false,
      versao: 3,
    },
  ]);
  montarFinanceiroConcessaoAdministracao(raiz, servico({ listarConcessoes }));
  await vi.waitFor(() =>
    expect(raiz.textContent).toContain('Conta do Financeiro: vê o financeiro'),
  );
  expect(caixaDe(raiz, concessaoColega)).toBeNull();
  expect(raiz.textContent).toContain('1 conta do Financeiro');
});

it('M1b: nome cadastrado em cima e e-mail embaixo; sem nome, só o e-mail, nunca um nome inventado', async () => {
  const raiz = document.createElement('div');
  const [admin, colega] = linhas();
  const api = servico({
    listarConcessoes: vi.fn().mockResolvedValue([
      { ...admin, nome: 'Admin Fictícia [TESTE]' },
      { ...colega, nome: null },
    ]),
  });
  montarFinanceiroConcessaoAdministracao(raiz, api);
  await vi.waitFor(() => expect(raiz.textContent).toContain('Admin Fictícia [TESTE]'));
  const texto = raiz.textContent ?? '';
  expect(texto.indexOf('Admin Fictícia [TESTE]')).toBeLessThan(
    texto.indexOf('admin.ficticia@exemplo.test'),
  );
  expect(texto).toContain('colega.ficticia@exemplo.test');
  // Do e-mail `colega.ficticia@…` não se deriva "Colega Ficticia".
  expect(texto.toLowerCase()).not.toContain('colega ficticia');
});
