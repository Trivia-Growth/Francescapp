// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import type { ConfiguracaoSistema } from '../packages/contracts/src/configuracao-sistema.ts';
import { createElement, type ComponentProps } from 'react';
import { fireEvent, render } from '@testing-library/react';
import { TelaConfiguracaoSistema } from './configuracao-sistema.js';
import { FalhaApi } from './api.js';
import { pedirAjuste } from './foco-ajuste.js';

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
  let valorAtual = ajuste;
  const listar = vi.fn(async () => {
    if (listarFalha) throw new Error('rede');
    return [valorAtual];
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
    const formulario = raiz.querySelector('form');
    expect(formulario?.querySelector('button[type="submit"]')).toHaveProperty('disabled', true);
    formulario?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(gravar).toHaveBeenCalledOnce();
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
    formulario?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(gravar).toHaveBeenCalledOnce();
    expect(
      [...raiz.querySelectorAll('button')].some((botao) => botao.textContent === 'Ver valor atual'),
    ).toBe(true);
    listarFalha = false;
    valorAtual = { ...ajuste, valor: 'pasta-confirmada', versao: 8 };
    conferir.click();
    await vi.waitFor(() => expect(raiz.querySelector('input')?.value).toBe('pasta-confirmada'));
    expect(formulario?.querySelector('button[type="submit"]')).toHaveProperty('disabled', false);
    formulario?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() =>
      expect(gravar).toHaveBeenLastCalledWith({
        configuracao_chave: ajuste.chave,
        valor: 'pasta-confirmada',
        versao_esperada: 8,
      }),
    );
  } finally {
    desmontar();
    raiz.remove();
  }
});

it('recusa na releitura de conferência retira o catálogo e o rascunho', async () => {
  const raiz = document.createElement('div');
  const listar = vi
    .fn()
    .mockResolvedValueOnce([ajuste])
    .mockRejectedValueOnce(new FalhaApi('sem_permissao', 403));
  const gravar = vi.fn().mockRejectedValue(new Error('sem resposta'));
  const desmontar = montarConfiguracaoSistema(raiz, { listar, gravar });
  try {
    await vi.waitFor(() => expect(raiz.querySelector('input')?.value).toBe('pasta-ficticia'));
    const formulario = raiz.querySelector('form');
    if (!formulario) throw new Error('Formulário não montado');
    fireEvent.submit(formulario);
    await vi.waitFor(() => {
      const conferir = [...raiz.querySelectorAll('button')].find(
        (botao) => botao.textContent === 'Ver valor atual',
      );
      expect(conferir).toBeDefined();
      conferir?.click();
    });
    await vi.waitFor(() =>
      expect(raiz.textContent).toContain('Sua conta não pode consultar os ajustes.'),
    );
    expect(raiz.querySelector('form')).toBeNull();
    expect(gravar).toHaveBeenCalledOnce();
  } finally {
    desmontar();
  }
});

it('valida os limites numéricos junto ao campo antes de gravar', async () => {
  const raiz = document.createElement('div');
  document.body.append(raiz);
  const listar = vi.fn(
    async (): Promise<ConfiguracaoSistema[]> => [
      { ...ajuste, tipo: 'numero', valor: 5, minimo: 1, maximo: 10 },
    ],
  );
  const gravar = vi.fn();
  const desmontar = montarConfiguracaoSistema(raiz, { listar, gravar });
  try {
    await vi.waitFor(() => expect(raiz.querySelector('input')?.value).toBe('5'));
    const campo = raiz.querySelector('input');
    const formulario = raiz.querySelector('form');
    if (!campo || !formulario) throw new Error('Formulário não montado');
    for (const invalido of ['0', '11']) {
      fireEvent.input(campo, { target: { value: invalido } });
      fireEvent.submit(formulario);
      await vi.waitFor(() => {
        expect(campo.getAttribute('aria-invalid')).toBe('true');
        expect(document.activeElement).toBe(campo);
      });
    }
    expect(gravar).not.toHaveBeenCalled();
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
    // Até uma releitura feita em réplica antiga não pode apagar as duas versões confirmadas.
    releituras[1]?.([ajuste, outra]);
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
    fireEvent.input(raiz.querySelectorAll<HTMLInputElement>('input')[0] as HTMLInputElement, {
      target: { value: 'pasta-na-versao-atual' },
    });
    formA.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() =>
      expect(gravar).toHaveBeenLastCalledWith({
        configuracao_chave: ajuste.chave,
        valor: 'pasta-na-versao-atual',
        versao_esperada: 8,
      }),
    );
  } finally {
    desmontar();
    raiz.remove();
  }
});

// Item 35, defeito A2: o campo numérico do navegador descartava a vírgula e "7,5" era
// gravado como 75. O campo é texto, e decimal numa chave com faixa é recusado junto a ele.
it('decimal numa regra inteira é recusado junto ao campo, sem virar outro número', async () => {
  const raiz = document.createElement('div');
  document.body.append(raiz);
  const listar = vi.fn(
    async (): Promise<ConfiguracaoSistema[]> => [
      { ...ajuste, tipo: 'numero', valor: 7, minimo: 1, maximo: 90 },
    ],
  );
  const gravar = vi.fn();
  const desmontar = montarConfiguracaoSistema(raiz, { listar, gravar });
  try {
    await vi.waitFor(() => expect(raiz.querySelector('input')?.value).toBe('7'));
    const campo = raiz.querySelector('input');
    const formulario = raiz.querySelector('form');
    if (!campo || !formulario) throw new Error('Formulário não montado');
    expect(campo.type).not.toBe('number');
    for (const valor of ['7,5', '1.000', '1e1', '0x1F']) {
      fireEvent.input(campo, { target: { value: valor } });
      expect(campo.value).toBe(valor);
      fireEvent.submit(formulario);
      await vi.waitFor(() => {
        expect(raiz.textContent).toContain('Use um número inteiro, sem vírgula.');
        expect(document.activeElement).toBe(campo);
      });
    }
    expect(gravar).not.toHaveBeenCalled();
  } finally {
    desmontar();
    raiz.remove();
  }
});

// Caderno v2, ADM-04: chegando por "Ajustar regra", a Configuração abre com o foco no ajuste
// da regra de atenção, em vez do topo de mais de 90 ajustes.
it('abre com foco no ajuste pedido, uma vez só', async () => {
  const regra: ConfiguracaoSistema = {
    ...ajuste,
    chave: 'ffcm.atencao.dias_sem_registro',
    valor: 7,
    tipo: 'numero',
    rotulo: 'Dias sem registro para pedir atenção',
    versao: 3,
  };
  const listar = async () => [ajuste, regra];
  pedirAjuste('ffcm.atencao.dias_sem_registro');
  const raiz = document.createElement('div');
  document.body.append(raiz);
  const desmontar = montarConfiguracaoSistema(raiz, { listar, gravar: vi.fn() });
  try {
    await vi.waitFor(() =>
      expect(document.activeElement?.id).toBe('configuracao-ffcm-atencao-dias-sem-registro'),
    );
  } finally {
    desmontar();
    raiz.remove();
  }
  // Pedido consumido: a próxima abertura da Configuração começa do topo.
  const outra = document.createElement('div');
  document.body.append(outra);
  const desmontarOutra = montarConfiguracaoSistema(outra, { listar, gravar: vi.fn() });
  try {
    await vi.waitFor(() => expect(outra.querySelectorAll('input').length).toBeGreaterThan(1));
    expect(document.activeElement?.id).not.toBe('configuracao-ffcm-atencao-dias-sem-registro');
  } finally {
    desmontarOutra();
    outra.remove();
  }
});

it('busca por efeito sem acento, conserva a edição oculta e abre o atalho sem perder o valor salvo', async () => {
  const raiz = document.createElement('div');
  document.body.append(raiz);
  const itens = [
    { ...ajuste, descricao: 'Define a localização dos arquivos.' },
    ...Array.from({ length: 7 }, (_, indice) => ({
      ...ajuste,
      chave: `ffcm.agenda.turno_${indice}`,
      rotulo: `Agenda ${indice}`,
    })),
  ];
  const gravar = vi.fn();
  const desmontar = montarConfiguracaoSistema(raiz, { listar: async () => itens, gravar });
  try {
    await vi.waitFor(() => expect(raiz.querySelector('input[type="search"]')).not.toBeNull());
    const busca = raiz.querySelector('input[type="search"]');
    const campo = raiz.querySelector<HTMLInputElement>('form input');
    const lista = raiz.querySelector<HTMLUListElement>('ul.configuracao-ajustes');
    if (!busca || !campo || !lista) throw new Error('Catálogo ausente');
    expect(lista.hidden).toBe(true);
    fireEvent.change(busca, { target: { value: 'localizacao' } });
    expect(lista.querySelectorAll('li:not([hidden])')).toHaveLength(1);
    const detalhes = campo.closest('details');
    if (!detalhes) throw new Error('Resumo ausente');
    detalhes.open = true;
    fireEvent.input(campo, { target: { value: 'nova-pasta' } });
    expect(detalhes.querySelector('.configuracao-vigente')?.textContent).toContain(ajuste.valor);
    fireEvent.change(busca, { target: { value: 'inexistente' } });
    expect(raiz.textContent).toContain('Nenhum ajuste corresponde');
    pedirAjuste(ajuste.chave);
    await vi.waitFor(() => expect(document.activeElement).toBe(campo));
    expect(campo.value).toBe('nova-pasta');
    expect(gravar).not.toHaveBeenCalled();
  } finally {
    desmontar();
    raiz.remove();
  }
});

it('explica os limites do roteiro e aponta a linha física antes de gravar', async () => {
  const raiz = document.createElement('div');
  document.body.append(raiz);
  const gravar = vi.fn();
  const desmontar = montarConfiguracaoSistema(raiz, {
    listar: async () => [
      {
        ...ajuste,
        chave: 'ffcm.anamnese.roteiro',
        valor: ['Rotina :: Transporte'],
        tipo: 'lista',
      },
    ],
    gravar,
  });
  try {
    await vi.waitFor(() =>
      expect(raiz.querySelector<HTMLTextAreaElement>('textarea[name="valor"]')?.value).toBe(
        'Rotina :: Transporte',
      ),
    );
    raiz
      .querySelector('.editor-roteiro details summary')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const roteiro = raiz.querySelector<HTMLTextAreaElement>('textarea[name="valor"]');
    const formulario = raiz.querySelector('form');
    if (!roteiro || !formulario) throw new Error('Editor ausente.');
    for (const [valor, mensagem] of [
      ['Avaliação de autonomia :: Atividade', 'seção reservada à matriz'],
      [Array.from({ length: 51 }, (_, i) => `Seção :: Pergunta ${i}`).join('\n'), 'até 50 linhas'],
      [`Rotina :: Transporte\n\nRotina :: ${'a'.repeat(205)}`, 'Linha 3 ultrapassa 200 caracteres'],
    ] as const) {
      fireEvent.input(roteiro, { target: { value: valor } });
      fireEvent.submit(formulario);
      expect(roteiro.getAttribute('aria-invalid')).toBe('true');
      expect(document.activeElement).toBe(roteiro);
      const descritores = roteiro.getAttribute('aria-describedby')?.split(' ') ?? [];
      expect(descritores.map((id) => document.getElementById(id)?.textContent).join(' ')).toContain(
        mensagem,
      );
    }
    expect(gravar).not.toHaveBeenCalled();
  } finally {
    desmontar();
    raiz.remove();
  }
});

it('prepara a escolha por idade e mantém a simulação fora da gravação', async () => {
  const item: ConfiguracaoSistema = {
    ...ajuste,
    chave: 'ffcm.anamnese.roteiro',
    tipo: 'lista',
    valor: ['Rotina :: Transporte', 'Rotina :: Refeições'],
  };
  const gravar = vi.fn(async (entrada: { valor: ConfiguracaoSistema['valor'] }) => ({
    ...item,
    valor: entrada.valor,
    versao: item.versao + 1,
  }));
  const tela = render(
    createElement(TelaConfiguracaoSistema, { servico: { listar: async () => [item], gravar } }),
  );
  try {
    const mudar = (rotulo: string, value: string) =>
      fireEvent.change(tela.getByLabelText(rotulo), { target: { value } });
    await tela.findByDisplayValue('Transporte');
    mudar('Pergunta', 'Refeições');
    fireEvent.click(tela.getByText('Preparar alteração'));
    tela.getByText(/Verifique se está repetida/);
    mudar('Pergunta', 'Como chega?');
    mudar('Aplicável a', 'adulto');
    mudar('Tipo de resposta', 'unica');
    mudar('Opção 1', 'A pé');
    mudar('Opção 2', 'De carro');
    tela.getByRole('radio', { name: 'A pé' });
    fireEvent.click(tela.getByText('Preparar alteração'));
    const modelo = tela.getByDisplayValue('Roteiro em uso');
    fireEvent.change(modelo, { target: { value: 'proposta' } });
    tela.getByRole('checkbox', { name: 'Higiene' });
    mudar('Obrigatoriedade', 'sim');
    fireEvent.click(tela.getByText('Atualizar prévia'));
    const arquivo = tela.getByText('Baixar proposta para revisão').getAttribute('href') ?? '';
    expect(
      JSON.parse(decodeURIComponent(arquivo.split(',')[1] ?? '')).perguntas[0].obrigatoria,
    ).toBe(true);
    const form = modelo.closest('form');
    if (!form) throw new Error('Sem formulário');
    fireEvent.submit(form);
    expect(gravar).not.toHaveBeenCalled();
    fireEvent.change(modelo, { target: { value: 'vigente' } });
    fireEvent.click(tela.getByRole('button', { name: 'Salvar' }));
    await vi.waitFor(() =>
      expect(gravar).toHaveBeenCalledExactlyOnceWith({
        configuracao_chave: item.chave,
        valor: [
          'adulto | Rotina :: Como chega? :: @unica :: A pé | De carro',
          'Rotina :: Refeições',
        ],
        versao_esperada: item.versao,
      }),
    );
  } finally {
    tela.unmount();
  }
});

const espelhoGoogle: ConfiguracaoSistema = {
  ...ajuste,
  chave: 'ffcm.agenda_google.espelho_ativo',
  rotulo: 'Espelho no Google Agenda',
  tipo: 'booleano',
  valor: false,
};
const estadoDesconectado = {
  conectada: false,
  pendentes: 0,
  mais_antiga_em: null,
  resultados: {},
  despacho: null,
  despacho_em: null,
};

it('mostra a conta desconectada com espelho desligado e mantém a conexão indisponível', async () => {
  const raiz = document.createElement('div');
  const conectar = vi.fn();
  const gravar = vi.fn();
  const desmontar = montarConfiguracaoSistema(raiz, {
    listar: async () => [espelhoGoogle],
    gravar,
    agendaInstitucional: { consultar: async () => estadoDesconectado, conectar },
  });
  try {
    await vi.waitFor(() =>
      expect(raiz.textContent).toContain('Conta institucional ainda desconectada.'),
    );
    expect(raiz.textContent).not.toContain('Conectar agenda@');
    expect(conectar).not.toHaveBeenCalled();
    expect(gravar).not.toHaveBeenCalled();
  } finally {
    desmontar();
  }
});

it('sair dos ajustes aborta o pedido e ignora o consentimento que chegou após a desmontagem', async () => {
  const raiz = document.createElement('div');
  const resposta = Promise.withResolvers<string>();
  const conectar = vi.fn((_sinal?: AbortSignal) => resposta.promise);
  const desmontar = montarConfiguracaoSistema(raiz, {
    listar: async () => [{ ...espelhoGoogle, valor: true }],
    gravar: vi.fn(),
    agendaInstitucional: { consultar: async () => estadoDesconectado, conectar },
  });
  const botao = () =>
    [...raiz.querySelectorAll('button')].find((item) => item.textContent === 'Conectar agenda@');
  try {
    await vi.waitFor(() => expect(botao()?.disabled).toBe(false));
    expect(conectar).not.toHaveBeenCalled();
    botao()?.click();
    expect(conectar).toHaveBeenCalledOnce();
  } finally {
    desmontar();
  }
  const navegar = vi.fn();
  try {
    vi.stubGlobal('window', { location: { assign: navegar } });
    resposta.resolve('https://accounts.google.com/o/oauth2/v2/auth');
    await resposta.promise;
    expect(conectar.mock.calls[0]?.[0]?.aborted).toBe(true);
    expect(navegar).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});
