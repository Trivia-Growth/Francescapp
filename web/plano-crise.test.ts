// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { TelaPlanoCrise } from './plano-crise';
import { createElement, type ComponentProps, Fragment } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { TelaHabilitacaoPlanoCrise } from './habilitacao-plano-crise';
import { FalhaApi } from './api';
import { Confirmacoes } from './confirmacao';

function montarPlanoCrise(
  raiz: HTMLElement,
  pacienteId: ComponentProps<typeof TelaPlanoCrise>['pacienteId'],
  servico: ComponentProps<typeof TelaPlanoCrise>['servico'],
  acessoPerdido: ComponentProps<typeof TelaPlanoCrise>['acessoPerdido'],
  alteracaoPendente: ComponentProps<typeof TelaPlanoCrise>['alteracaoPendente'] = () => {},
) {
  const painel = render(
    createElement(TelaPlanoCrise, { pacienteId, servico, acessoPerdido, alteracaoPendente }),
    { container: raiz },
  );
  return () => painel.rerender(null);
}

function montarHabilitacaoPlanoCrise(
  raiz: HTMLElement,
  servico: ComponentProps<typeof TelaHabilitacaoPlanoCrise>['servico'],
) {
  document.body.append(raiz);
  const { unmount } = render(
    createElement(
      Fragment,
      null,
      createElement(TelaHabilitacaoPlanoCrise, { servico }),
      createElement(Confirmacoes),
    ),
    { container: raiz },
  );
  return () => {
    unmount();
    raiz.remove();
  };
}

const paciente = '40000000-0000-4000-8000-000000000001';
const plano = {
  registro_id: '50000000-0000-4000-8000-000000000001',
  versao: 1,
  conteudo: {
    responsaveis: [
      { id: 'r1', nome: 'Responsável fictícia', papel: 'Mãe', contato: '(11) 90000-0000' },
    ],
    contatos: [{ id: 'c1', descricao: 'Crise fora do horário', telefone: '(11) 90000-0001' }],
    limites_servico: 'A coordenação organiza o cuidado e não atende emergência presencial.',
    data_revisao: '2027-03-01',
  },
  aprovacao: null,
};

it('mostra sempre os dois avisos exigidos e a falta de aprovação', async () => {
  const raiz = document.createElement('div');
  const servico = {
    consultar: vi.fn(async () => plano),
    salvar: vi.fn(),
    aprovar: vi.fn(),
  };
  montarPlanoCrise(raiz, paciente, servico, () => {});
  await vi.waitFor(() => expect(raiz.textContent).toContain('Plano de crise'));
  // Texto fixo do requisito: não depende do que foi digitado e não pode sumir da tela.
  expect(raiz.textContent).toContain('diário não garante resposta imediata');
  expect(raiz.textContent).toContain('não emite conduta clínica');
  expect(raiz.textContent).toContain('ainda sem aprovação do case manager habilitado');
});

it('aprovar usa a versão lida e explica a recusa de quem não tem habilitação', async () => {
  const raiz = document.createElement('div');
  // 403 de "sem habilitação" não pode derrubar a ficha como se a sessão tivesse caído.
  const aprovar = vi.fn().mockRejectedValue(new FalhaApi('sem_permissao', 403));
  const servico = { consultar: vi.fn(async () => plano), salvar: vi.fn(), aprovar };
  const acessoPerdido = vi.fn();
  montarPlanoCrise(raiz, paciente, servico, acessoPerdido);
  await vi.waitFor(() => expect(raiz.textContent).toContain('Aprovar esta versão'));
  const botao = [...raiz.querySelectorAll('button')].find(
    (item) => item.textContent === 'Aprovar esta versão',
  ) as HTMLButtonElement;
  botao.click();
  await vi.waitFor(() => expect(aprovar).toHaveBeenCalledWith(paciente, plano.registro_id, 1));
  await vi.waitFor(() =>
    expect(raiz.textContent).toContain(
      'Aprovação exige ser o case manager atual deste caso, ter acesso ativo e habilitação registrada. Confira com a administração.',
    ),
  );
  expect(acessoPerdido).not.toHaveBeenCalled();
});

it('plano aprovado avisa que editar exige nova aprovação', async () => {
  const raiz = document.createElement('div');
  const aprovado = {
    ...plano,
    aprovacao: {
      aprovador_usuario_id: '10000000-0000-4000-8000-000000000002',
      aprovado_em: '2026-11-11T12:00:00+00:00',
    },
  };
  const servico = {
    consultar: vi.fn(async () => aprovado),
    salvar: vi.fn(),
    aprovar: vi.fn(),
  };
  montarPlanoCrise(raiz, paciente, servico, () => {});
  await vi.waitFor(() => expect(raiz.textContent).toContain('aprovada em'));
  expect(raiz.textContent).toContain('precisará de aprovação de novo');
  const aprovar = [...raiz.querySelectorAll('button')].find(
    (item) => item.textContent === 'Aprovar esta versão',
  ) as HTMLButtonElement;
  expect(aprovar.hidden).toBe(true);
});

it('habilitação permite administrador e profissional ativos sem prometer alçada global', async () => {
  const raiz = document.createElement('div');
  const itens = [
    {
      concessao_id: '30000000-0000-4000-8000-000000000001',
      usuario_id: '10000000-0000-4000-8000-000000000001',
      email: 'coordenacao.ficticia@example.test',
      perfil: 'administrador' as const,
      estado: 'vinculada' as const,
      habilitado: false,
      versao: 0,
    },
    {
      concessao_id: '30000000-0000-4000-8000-000000000002',
      usuario_id: '10000000-0000-4000-8000-000000000002',
      email: 'equipe.ficticia@example.test',
      perfil: 'profissional' as const,
      estado: 'vinculada' as const,
      habilitado: false,
      versao: 0,
    },
  ];
  const pessoa = itens[1];
  if (!pessoa) throw new Error('Profissional fictício ausente.');
  const gravar = vi.fn<ComponentProps<typeof TelaHabilitacaoPlanoCrise>['servico']['gravar']>(
    async (entrada) => ({
      ...pessoa,
      concessao_id: entrada.concessao_id,
      habilitado: entrada.habilitado,
      versao: entrada.versao_esperada + 1,
    }),
  );
  const desmontar = montarHabilitacaoPlanoCrise(raiz, { listar: vi.fn(async () => itens), gravar });
  try {
    const tela = within(raiz);
    const administradora = (await tela.findByRole('switch', {
      name: /coordenacao.ficticia@example.test/,
    })) as HTMLInputElement;
    const profissional = tela.getByRole('switch', {
      name: /equipe.ficticia@example.test/,
    }) as HTMLInputElement;
    expect(administradora.disabled).toBe(false);
    expect(profissional.disabled).toBe(false);
    expect(raiz.textContent).toContain('dos casos em que é case manager');

    fireEvent.click(profissional);
    const dialogo = await screen.findByRole('dialog');
    expect(dialogo.textContent).toContain('Vale para os casos em que a pessoa é case manager.');
    expect(gravar).not.toHaveBeenCalled();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Permitir aprovação' }));
    await tela.findByText('Salvo');
    expect(profissional.checked).toBe(true);
    expect(gravar).toHaveBeenCalledExactlyOnceWith(
      { concessao_id: pessoa.concessao_id, habilitado: true, versao_esperada: 0 },
      expect.any(String),
    );

    fireEvent.click(profissional);
    const retirada = await screen.findByRole('dialog', { name: /Retirar de .* a permissão/ });
    expect(gravar).toHaveBeenCalledOnce();
    fireEvent.click(within(retirada).getByRole('button', { name: 'Retirar permissão' }));
    await vi.waitFor(() => expect(profissional.checked).toBe(false));
    expect(gravar).toHaveBeenCalledTimes(2);
    expect(gravar).toHaveBeenNthCalledWith(
      2,
      { concessao_id: pessoa.concessao_id, habilitado: false, versao_esperada: 1 },
      expect.any(String),
    );
  } finally {
    desmontar();
  }
});
