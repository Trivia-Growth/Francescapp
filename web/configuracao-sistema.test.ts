// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import type { ConfiguracaoSistema } from '../packages/contracts/src/configuracao-sistema.ts';
import { createElement, type ComponentProps } from 'react';
import { fireEvent, render } from '@testing-library/react';
import { TelaConfiguracaoSistema } from './configuracao-sistema.js';

function montarConfiguracaoSistema(
  raiz: HTMLElement,
  servico: ComponentProps<typeof TelaConfiguracaoSistema>['servico'],
  opcoes: { nomeDoUsuario?: ComponentProps<typeof TelaConfiguracaoSistema>['nomeDoUsuario'] } = {},
) {
  return render(
    createElement(TelaConfiguracaoSistema, { servico, nomeDoUsuario: opcoes.nomeDoUsuario }),
    { container: raiz },
  ).unmount;
}

it('permite limpar texto livre como raiz Drive sem inventar obrigatoriedade global', async () => {
  let item: ConfiguracaoSistema = {
    chave: 'ffcm.documentos.drive_pasta_raiz',
    valor: 'pasta-ficticia',
    tipo: 'texto',
    rotulo: 'Pasta raiz do Drive',
    descricao: 'Em branco, envio fica indisponível.',
    exposicao: 'administracao',
    versao: 1,
    opcoes: null,
    atualizado_por_usuario_id: null,
    atualizado_em: '2026-11-18T12:00:00Z',
  };
  const gravar = vi.fn(async (entrada: { valor: ConfiguracaoSistema['valor'] }) => {
    item = { ...item, valor: entrada.valor, versao: 2 };
    return item;
  });
  const raiz = document.createElement('div');
  const desmontar = montarConfiguracaoSistema(raiz, {
    listar: async () => [item],
    gravar,
  });
  try {
    await vi.waitFor(() => expect(raiz.querySelector('input')?.value).toBe('pasta-ficticia'));
    const controle = raiz.querySelector('input');
    if (!controle) throw new Error('Controle não montado');
    controle.value = '   ';
    raiz
      .querySelector('form')
      ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() =>
      expect(gravar).toHaveBeenCalledExactlyOnceWith({
        configuracao_chave: 'ffcm.documentos.drive_pasta_raiz',
        valor: '',
        versao_esperada: 1,
      }),
    );
    await vi.waitFor(() => expect(raiz.querySelector('input')?.value).toBe(''));
  } finally {
    desmontar();
  }
});

/* Autorização (25/11/2026, migração para React). A tela não tinha nenhuma prova das duas
 * pontas: ela edita VALOR de chaves já definidas por migration, e mudar um valor aqui não
 * dá nem tira permissão de ninguém. Quem recusa é o servidor, e a tela precisa dizer isso
 * sem afirmar sucesso e sem expor o que não veio. */

const ajuste: ConfiguracaoSistema = {
  chave: 'ffcm.documentos.drive_pasta_raiz',
  valor: 'pasta-ficticia',
  tipo: 'texto',
  rotulo: 'Pasta raiz do Drive',
  descricao: null,
  exposicao: 'administracao',
  versao: 7,
  opcoes: null,
  atualizado_por_usuario_id: null,
  atualizado_em: '2026-11-18T12:00:00Z',
};

it('positivo: quem administra grava o valor sob a versão lida e a lista é relida', async () => {
  const raiz = document.createElement('div');
  const gravar = vi.fn(async () => ({ ...ajuste, valor: 'outra-pasta-ficticia', versao: 8 }));
  const listar = vi.fn(async () => [ajuste]);
  const desmontar = montarConfiguracaoSistema(raiz, { listar, gravar });
  try {
    await vi.waitFor(() => expect(raiz.querySelector('input')?.value).toBe('pasta-ficticia'));
    const controle = raiz.querySelector('input');
    if (!controle) throw new Error('Controle não montado');
    controle.value = 'outra-pasta-ficticia';
    raiz
      .querySelector('form')
      ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() =>
      expect(gravar).toHaveBeenCalledExactlyOnceWith({
        configuracao_chave: 'ffcm.documentos.drive_pasta_raiz',
        valor: 'outra-pasta-ficticia',
        versao_esperada: 7,
      }),
    );
    await vi.waitFor(() => expect(listar).toHaveBeenCalledTimes(2));
  } finally {
    desmontar();
  }
});

it('negativo: recusa do servidor na gravação não afirma sucesso', async () => {
  const raiz = document.createElement('div');
  const gravar = vi.fn().mockRejectedValue(
    Object.assign(new Error('recusado'), {
      codigo: 'sem_permissao',
    }),
  );
  const listar = vi.fn(async () => [ajuste]);
  const desmontar = montarConfiguracaoSistema(raiz, { listar, gravar });
  try {
    await vi.waitFor(() => expect(raiz.querySelector('input')?.value).toBe('pasta-ficticia'));
    const controle = raiz.querySelector('input');
    if (!controle) throw new Error('Controle não montado');
    controle.value = 'outra-pasta-ficticia';
    raiz
      .querySelector('form')
      ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() =>
      expect(raiz.textContent).toContain('Sua conta não pode alterar esta configuração.'),
    );
    expect(raiz.textContent).not.toContain('Salvo.');
    // A recusa não vira releitura: a lista continua sendo a mesma que foi autorizada.
    expect(listar).toHaveBeenCalledOnce();
  } finally {
    desmontar();
  }
});

it('negativo: leitura recusada não expõe ajuste nenhum e oferece recuperação', async () => {
  const raiz = document.createElement('div');
  const gravar = vi.fn();
  const listar = vi.fn().mockRejectedValue(new Error('sem acesso'));
  const desmontar = montarConfiguracaoSistema(raiz, { listar, gravar });
  try {
    await vi.waitFor(() =>
      expect(raiz.textContent).toContain('Não foi possível carregar os ajustes.'),
    );
    expect(raiz.querySelector('form')).toBeNull();
    expect(raiz.textContent).not.toContain('pasta-ficticia');
    expect(
      [...raiz.querySelectorAll('button')].some((item) => item.textContent === 'Recarregar'),
    ).toBe(true);
    expect(gravar).not.toHaveBeenCalled();
  } finally {
    desmontar();
  }
});

/* Redesign 3.3 (SC-VIS-024-B). Salvar uma chave relê o catálogo e concilia sem apagar o
 * rascunho de outra chave; a chave com rascunho mantém a versão lida, para que o envio
 * seguinte ainda seja conferido pelo servidor. O rótulo visível é único por controle. */
it('salvar uma chave preserva o rascunho de outra e mantém a versão lida dela', async () => {
  const outra: ConfiguracaoSistema = {
    ...ajuste,
    chave: 'ffcm.agenda.horario_atendimento',
    rotulo: 'Horário de atendimento',
    valor: 'Segunda a sexta',
    versao: 3,
  };
  let servidor = [ajuste, outra];
  const gravar = vi.fn(async (entrada: { configuracao_chave: string; valor: unknown }) => {
    // Outra pessoa muda a segunda chave no mesmo intervalo.
    servidor = [
      { ...ajuste, valor: String(entrada.valor), versao: 8 },
      { ...outra, valor: 'Valor de outra pessoa', versao: 4 },
    ];
    return servidor[0] as ConfiguracaoSistema;
  });
  const raiz = document.createElement('div');
  document.body.append(raiz);
  const desmontar = montarConfiguracaoSistema(raiz, { listar: async () => servidor, gravar });
  try {
    await vi.waitFor(() => expect(raiz.querySelectorAll('form')).toHaveLength(2));
    const [primeiro, segundo] = [...raiz.querySelectorAll<HTMLInputElement>('input')];
    if (!primeiro || !segundo) throw new Error('Controles não montados');
    expect(
      raiz.querySelectorAll('label[for="configuracao-ffcm-agenda-horario-atendimento"]'),
    ).toHaveLength(1);
    // Rascunho na segunda chave, digitado pela pessoa.
    fireEvent.input(segundo, { target: { value: 'Rascunho em edição' } });
    primeiro.value = 'pasta-nova';
    raiz
      .querySelector('form')
      ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(raiz.textContent).toContain('“Pasta raiz do Drive” salvo.'));
    await vi.waitFor(() =>
      expect(raiz.textContent).toContain('Este ajuste mudou no servidor enquanto você editava'),
    );
    const segundoDepois = raiz.querySelector<HTMLInputElement>(
      '#configuracao-ffcm-agenda-horario-atendimento',
    );
    expect(segundoDepois).toBe(segundo);
    expect(segundoDepois?.value).toBe('Rascunho em edição');
    // O envio do rascunho usa a versão lida (3), e não a do servidor (4).
    const formularios = raiz.querySelectorAll('form');
    formularios[1]?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() =>
      expect(gravar).toHaveBeenLastCalledWith({
        configuracao_chave: 'ffcm.agenda.horario_atendimento',
        valor: 'Rascunho em edição',
        versao_esperada: 3,
      }),
    );
  } finally {
    desmontar();
    raiz.remove();
  }
});

it('leitura indisponível não se apresenta como catálogo vazio', async () => {
  const raiz = document.createElement('div');
  const desmontar = montarConfiguracaoSistema(raiz, {
    listar: async () => {
      throw new Error('rede');
    },
    gravar: vi.fn(),
  });
  try {
    await vi.waitFor(() => expect(raiz.textContent).toContain('Não foi possível carregar'));
    expect(raiz.textContent).not.toContain('Nenhum ajuste disponível para esta conta.');
  } finally {
    desmontar();
  }
});

it('resultado desconhecido oferece conferir; falha ao conferir preserva o rascunho e avisa', async () => {
  const raiz = document.createElement('div');
  document.body.append(raiz);
  let listarFalha = false;
  const listar = vi.fn(async () => {
    if (listarFalha) throw new Error('rede');
    return [ajuste];
  });
  const gravar = vi.fn(async () => {
    throw new Error('sem resposta');
  });
  const desmontar = montarConfiguracaoSistema(raiz, { listar, gravar });
  try {
    await vi.waitFor(() => expect(raiz.querySelector('input')?.value).toBe('pasta-ficticia'));
    const controle = raiz.querySelector('input');
    if (!controle) throw new Error('Controle não montado');
    fireEvent.input(controle, { target: { value: 'pasta-em-edicao' } });
    raiz
      .querySelector('form')
      ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() =>
      expect(raiz.textContent).toContain('Não foi possível confirmar se o ajuste foi salvo.'),
    );
    listarFalha = true;
    const conferir = [...raiz.querySelectorAll('button')].find(
      (botao) => botao.textContent === 'Ver valor atual',
    );
    if (!conferir) throw new Error('Ver valor atual ausente');
    conferir.click();
    await vi.waitFor(() =>
      expect(raiz.textContent).toContain('Não foi possível consultar o valor atual.'),
    );
    expect(raiz.querySelector('input')?.value).toBe('pasta-em-edicao');
    expect(
      [...raiz.querySelectorAll('button')].some((botao) => botao.textContent === 'Ver valor atual'),
    ).toBe(true);
  } finally {
    desmontar();
    raiz.remove();
  }
});

it('releitura antiga que chega por último não regride a versão gravada de outra chave', async () => {
  const outra: ConfiguracaoSistema = {
    ...ajuste,
    chave: 'ffcm.agenda.horario_atendimento',
    rotulo: 'Horário de atendimento',
    valor: 'Segunda a sexta',
    versao: 3,
  };
  const releituras: ((itens: ConfiguracaoSistema[]) => void)[] = [];
  let primeira = true;
  const listar = vi.fn(async () => {
    if (primeira) {
      primeira = false;
      return [ajuste, outra];
    }
    return new Promise<ConfiguracaoSistema[]>((resolver) => releituras.push(resolver));
  });
  const gravar = vi.fn(async (entrada: { configuracao_chave: string; valor: unknown }) =>
    entrada.configuracao_chave === ajuste.chave
      ? { ...ajuste, valor: String(entrada.valor), versao: 8 }
      : { ...outra, valor: String(entrada.valor), versao: 4 },
  );
  const raiz = document.createElement('div');
  document.body.append(raiz);
  const desmontar = montarConfiguracaoSistema(raiz, { listar, gravar });
  try {
    await vi.waitFor(() => expect(raiz.querySelectorAll('form')).toHaveLength(2));
    const [formA, formB] = [...raiz.querySelectorAll('form')];
    const [campoA, campoB] = [...raiz.querySelectorAll<HTMLInputElement>('input')];
    if (!formA || !formB || !campoA || !campoB) throw new Error('Ajustes não montados');
    fireEvent.input(campoA, { target: { value: 'pasta-nova' } });
    fireEvent.input(campoB, { target: { value: 'Todos os dias' } });
    formA.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    formB.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(releituras).toHaveLength(2));
    // A releitura mais nova chega primeiro, com as duas gravações.
    releituras[1]?.([
      { ...ajuste, valor: 'pasta-nova', versao: 8 },
      { ...outra, valor: 'Todos os dias', versao: 4 },
    ]);
    await vi.waitFor(() => expect(raiz.textContent).toContain('“Horário de atendimento” salvo.'));
    // A antiga, anterior à gravação de B, chega por último e é descartada.
    releituras[0]?.([{ ...ajuste, valor: 'pasta-nova', versao: 8 }, outra]);
    await new Promise((resolver) => setTimeout(resolver, 20));
    fireEvent.input(raiz.querySelectorAll<HTMLInputElement>('input')[1] as HTMLInputElement, {
      target: { value: 'Outro texto' },
    });
    raiz
      .querySelectorAll('form')[1]
      ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() =>
      expect(gravar).toHaveBeenLastCalledWith({
        configuracao_chave: outra.chave,
        valor: 'Outro texto',
        versao_esperada: 4,
      }),
    );
  } finally {
    desmontar();
    raiz.remove();
  }
});
