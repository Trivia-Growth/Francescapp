// @vitest-environment jsdom
import userEvent from '@testing-library/user-event';
import { createElement, createRef, useLayoutEffect, useState } from 'react';
import { act, fireEvent, render } from '@testing-library/react';
import { secaoInicialDaFicha, TelaFicha } from './ficha.js';
import type { Ficha } from './ficha-paciente.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aguardarConfirmacao } from './confirmacao-prova.js';
import {
  destinosPrimarios,
  hashFicha,
  identificarCaso,
  iniciais,
  lerRotaFicha,
  secaoAguardaGestao,
  type OpcoesFicha,
  type SecaoFicha,
} from './ficha-paciente.js';

const id = '10000000-0000-4000-8000-000000000001';
const paciente = { id, nome: 'Helena Souza Fictícia', nome_preferencia: 'Lena' };

let raiz: HTMLElement;

beforeEach(() => {
  document.body.innerHTML = '<section id="raiz"></section>';
  raiz = document.getElementById('raiz') as HTMLElement;
});

afterEach(() => {
  vi.restoreAllMocks();
});

function secao(nome: string, extra: Partial<SecaoFicha> = {}) {
  const desmontar = vi.fn();
  const pendenteRef: { atual: ((valor: boolean) => void) | null } = { atual: null };
  function TelaDeTeste() {
    useLayoutEffect(() => () => desmontar(), []);
    return createElement('span', null, `conteúdo de ${nome}`);
  }
  const definicao: SecaoFicha = {
    id: nome,
    rotulo: nome.toUpperCase(),
    compor: async (pendente) => {
      pendenteRef.atual = pendente;
      return createElement(TelaDeTeste);
    },
    ...extra,
  };
  return { definicao, desmontar, pendenteRef };
}

function abrir(
  secoes: SecaoFicha[],
  extra: Partial<OpcoesFicha & { raiz: HTMLElement; secaoInicial: string }> = {},
) {
  const confirmar = vi.fn(async () => true);
  const aoSelecionar = vi.fn();
  const aoVoltar = vi.fn();
  const {
    secaoInicial,
    raiz: destino,
    ...opcoes
  } = {
    raiz,
    paciente,
    secoes,
    confirmar,
    aoSelecionar,
    aoVoltar,
    ...extra,
  };
  const comando = createRef<Ficha>();
  const painel = render(createElement(TelaFicha, { ...opcoes, comando }), { container: destino });
  const controlador = comando.current;
  if (!controlador) throw new Error('Ficha indisponível no teste.');
  const inicial = secaoInicialDaFicha(opcoes.secoes, secaoInicial);
  if (inicial) void controlador.selecionar(inicial, { confirmar: false });
  const ficha: Ficha = {
    ...controlador,
    desmontar() {
      controlador.desmontar();
      painel.rerender(null);
    },
  };

  return { ficha, confirmar, aoSelecionar, aoVoltar, retirarMoldura: () => painel.rerender(null) };
}

const aba = (nome: string) => document.getElementById(`ficha-aba-${nome}`) as HTMLButtonElement;

it('elimina o tabIndex anterior ao clicar após navegar por seta', () => {
  abrir(['visao', 'diario', 'pendencias'].map((nome) => secao(nome).definicao));
  aba('visao').focus();
  aba('visao').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  expect(document.activeElement).toBe(aba('diario'));
  aba('pendencias').click();
  expect(document.querySelectorAll('[role="tab"][tabindex="0"]')).toHaveLength(1);
  expect(aba('pendencias').tabIndex).toBe(0);
});

it('desmontar a moldura invalida a pendência e encerra a seção', async () => {
  const dados = secao('dados');
  const { ficha, retirarMoldura } = abrir([dados.definicao]);
  await vi.waitFor(() => expect(raiz.textContent).toContain('conteúdo de dados'));
  dados.pendenteRef.atual?.(true);
  expect(ficha.pendencia()).not.toBeNull();
  retirarMoldura();
  expect(ficha.pendencia()).toBeNull();
  await vi.waitFor(() => expect(dados.desmontar).toHaveBeenCalledTimes(1));
});

it('limpa a pendência quando a seção React falha e permite abrir a seção novamente', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const anamnese: SecaoFicha = {
    id: 'anamnese',
    rotulo: 'Anamnese',
    compor: async (pendente) => {
      function SecaoComFalha() {
        const [falhou, definirFalhou] = useState(false);
        if (falhou) throw new Error('Falha fictícia na seção');
        return createElement(
          'button',
          {
            type: 'button',
            onClick: () => {
              pendente(true);
              definirFalhou(true);
            },
          },
          'Editar anamnese',
        );
      }
      return createElement(SecaoComFalha);
    },
  };
  const { ficha } = abrir([anamnese]);
  const botao = (texto: string) =>
    Array.from(raiz.querySelectorAll('button')).find((item) => item.textContent === texto);
  await vi.waitFor(() => expect(botao('Editar anamnese')).toBeDefined());
  const editar = botao('Editar anamnese');
  if (!editar) throw new Error('A seção inicial não foi aberta.');
  fireEvent.click(editar);
  expect(raiz.textContent).toContain('Tente abrir a área de novo.');
  expect(ficha.pendencia()).toBeNull();
  const tentar = botao('Tentar novamente');
  if (!tentar) throw new Error('A ação de recuperação não foi desenhada.');
  fireEvent.click(tentar);
  await vi.waitFor(() => expect(botao('Editar anamnese')).toBeDefined());
});

it('lê só rota com identificador e seção bem formados', () => {
  const item = 'a0000000-0000-4000-8000-000000000023';
  expect(lerRotaFicha(hashFicha(id, 'plano'))).toEqual({ id, secao: 'plano' });
  expect(lerRotaFicha(`#paciente/${id.toUpperCase()}/visao`)).toEqual({ id, secao: 'visao' });
  expect(lerRotaFicha(hashFicha(id, 'documentos', item))).toEqual({
    id,
    secao: 'documentos',
    item,
  });
  for (const hash of [
    '',
    '#paciente/abc/visao',
    `#paciente/${id}`,
    `#paciente/${id}/Visao`,
    `#paciente/${id}/visao/extra`,
    hashFicha(id, 'visao', item),
    hashFicha(id, 'diario', 'extra'),
    `#paciente/${id}/../x`,
    `#outro/${id}/visao`,
  ])
    expect(lerRotaFicha(hash)).toBeNull();
});

it('gera iniciais de nome simples, composto e vazio', () => {
  expect(iniciais('Helena Souza Fictícia')).toBe('HF');
  expect(iniciais('  lena ')).toBe('L');
  expect(iniciais('')).toBe('?');
  // Caderno v2 (ADM-11, CM-11): sinais no começo não viram inicial.
  expect(iniciais('[TESTE] Adriana Rocha · CM-2026-0097')).toBe('AR');
  expect(iniciais('[TESTE] Família')).toBe('F');
  expect(iniciais('(Escola) — Ana')).toBe('EA');
  expect(iniciais('[ ] ?')).toBe('?');
});

it('monta cabeçalho, abas ARIA e a seção inicial indicada', async () => {
  const um = secao('visao');
  const dois = secao('plano');
  const { aoSelecionar } = abrir([um.definicao, dois.definicao], { secaoInicial: 'plano' });
  expect(document.getElementById('ficha-title')?.textContent).toBe(paciente.nome);
  expect(raiz.textContent).toContain('Nome de preferência: Lena');
  expect(raiz.querySelector('[role="tablist"]')?.getAttribute('aria-label')).toBe(
    'Seções da ficha',
  );
  expect(aba('plano').getAttribute('aria-selected')).toBe('true');
  expect(aba('visao').getAttribute('aria-selected')).toBe('false');
  expect(aba('plano').tabIndex).toBe(0);
  expect(aba('visao').tabIndex).toBe(-1);
  const painel = document.getElementById('ficha-painel');
  expect(painel?.getAttribute('role')).toBe('tabpanel');
  expect(painel?.getAttribute('aria-labelledby')).toBe('ficha-aba-plano');
  await vi.waitFor(() => expect(painel?.textContent).toBe('conteúdo de plano'));
  expect(um.desmontar).not.toHaveBeenCalled();
  expect(aoSelecionar).toHaveBeenCalledWith('plano');
});

it('usa a primeira seção quando a inicial não existe', () => {
  abrir([secao('visao').definicao, secao('plano').definicao], { secaoInicial: 'inexistente' });
  expect(aba('visao').getAttribute('aria-selected')).toBe('true');
});

it('troca de seção desmontando a anterior e mantendo uma só montada', async () => {
  const um = secao('visao');
  const dois = secao('plano');
  const { aoSelecionar } = abrir([um.definicao, dois.definicao]);
  await vi.waitFor(() => expect(raiz.textContent).toContain('conteúdo de visao'));
  aba('plano').click();
  expect(um.desmontar).toHaveBeenCalledTimes(1);
  await vi.waitFor(() =>
    expect(document.getElementById('ficha-painel')?.textContent).toBe('conteúdo de plano'),
  );
  expect(document.querySelectorAll('[data-secao]')).toHaveLength(1);
  expect(aoSelecionar).toHaveBeenLastCalledWith('plano');
});

it('navega as abas por teclado sem ativar até confirmar', () => {
  const um = secao('visao');
  const dois = secao('plano');
  const tres = secao('anamnese');
  abrir([um.definicao, dois.definicao, tres.definicao]);
  aba('visao').focus();
  aba('visao').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  expect(document.activeElement).toBe(aba('plano'));
  expect(aba('visao').getAttribute('aria-selected')).toBe('true');
  expect(dois.desmontar).not.toHaveBeenCalled();
  aba('plano').dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
  expect(document.activeElement).toBe(aba('anamnese'));
  aba('anamnese').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  expect(document.activeElement).toBe(aba('visao'));
  aba('visao').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  expect(document.activeElement).toBe(aba('anamnese'));
  aba('anamnese').dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
  expect(document.activeElement).toBe(aba('visao'));
  aba('visao').focus();
  aba('visao').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  aba('plano').click();
  expect(aba('plano').getAttribute('aria-selected')).toBe('true');
});

it('indica seção sem fonte como em breve, sem dados nem ação de gravação', async () => {
  const um = secao('visao');
  abrir([um.definicao, { id: 'diario', rotulo: 'Diário' }]);
  await vi.waitFor(() => expect(raiz.textContent).toContain('conteúdo de visao'));
  expect(aba('diario').textContent).toContain('em breve');
  aba('diario').click();
  const painel = document.getElementById('ficha-painel') as HTMLElement;
  expect(painel.textContent).toContain('Diário: em breve');
  expect(painel.textContent).toContain('Nada foi registrado nem enviado aqui');
  expect(painel.querySelector('button, input, textarea, select, form')).toBeNull();
  expect(um.desmontar).toHaveBeenCalledTimes(1);
});

it('pede confirmação ao sair de seção com alteração pendente e respeita a recusa', async () => {
  const um = secao('anamnese', { descarte: 'Descartar anamnese?' });
  const dois = secao('plano');
  const { confirmar } = abrir([um.definicao, dois.definicao]);
  await vi.waitFor(() => expect(raiz.textContent).toContain('conteúdo de anamnese'));
  um.pendenteRef.atual?.(true);
  confirmar.mockResolvedValueOnce(false);
  aba('plano').click();
  await aguardarConfirmacao();
  expect(confirmar).toHaveBeenCalledWith('Descartar anamnese?');
  expect(aba('anamnese').getAttribute('aria-selected')).toBe('true');
  expect(um.desmontar).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(aba('anamnese'));
  aba('plano').click();
  await aguardarConfirmacao();
  expect(um.desmontar).toHaveBeenCalledTimes(1);
  expect(aba('plano').getAttribute('aria-selected')).toBe('true');
});

it('pede confirmação ao voltar com alteração pendente e só então avisa a saída', async () => {
  const um = secao('anamnese');
  const { confirmar, aoVoltar } = abrir([um.definicao]);
  document.getElementById('ficha-voltar')?.click();
  await aguardarConfirmacao();
  expect(confirmar).not.toHaveBeenCalled();
  expect(aoVoltar).toHaveBeenCalledTimes(1);
  um.pendenteRef.atual?.(true);
  confirmar.mockResolvedValueOnce(false);
  document.getElementById('ficha-voltar')?.click();
  await aguardarConfirmacao();
  expect(aoVoltar).toHaveBeenCalledTimes(1);
  document.getElementById('ficha-voltar')?.click();
  await aguardarConfirmacao();
  expect(aoVoltar).toHaveBeenCalledTimes(2);
});

it('não deixa resíduo do paciente anterior nem herda pendência dele', async () => {
  const anterior = secao('visao');
  const { ficha } = abrir([anterior.definicao]);
  await vi.waitFor(() => expect(raiz.textContent).toContain('conteúdo de visao'));
  const pendenteAntiga = anterior.pendenteRef.atual;
  pendenteAntiga?.(true);
  expect(ficha.pendencia()).not.toBeNull();
  ficha.desmontar();
  expect(raiz.textContent).toBe('');
  expect(anterior.desmontar).toHaveBeenCalledTimes(1);
  const novo = secao('visao');
  const { ficha: seguinte } = abrir([novo.definicao], {
    paciente: {
      id: '10000000-0000-4000-8000-000000000002',
      nome: 'Outra Pessoa',
      nome_preferencia: null,
    },
  });
  pendenteAntiga?.(true);
  expect(seguinte.pendencia()).toBeNull();
  expect(raiz.textContent).not.toContain('Helena');
  expect(raiz.textContent).not.toContain('Nome de preferência');
});

it('limpa a seção atual e a remonta quando pedido', async () => {
  const um = secao('visao');
  const { ficha } = abrir([um.definicao]);
  await vi.waitFor(() => expect(raiz.textContent).toContain('conteúdo de visao'));
  ficha.limparSecao();
  expect(ficha.secaoVazia()).toBe(true);
  expect(document.getElementById('ficha-painel')?.textContent).toBe('');
  expect(um.desmontar).toHaveBeenCalledTimes(1);
  ficha.remontarSecao();
  expect(ficha.secaoVazia()).toBe(false);
  await vi.waitFor(() =>
    expect(document.getElementById('ficha-painel')?.textContent).toBe('conteúdo de visao'),
  );
});

it('mostra erro genérico quando a seção não consegue montar', async () => {
  abrir([
    {
      id: 'visao',
      rotulo: 'Visão',
      compor: async () => {
        throw new Error('detalhe interno');
      },
    },
  ]);
  const painel = document.getElementById('ficha-painel') as HTMLElement;
  await vi.waitFor(() =>
    expect(painel.querySelector('[role=alert]')?.textContent).toContain(
      'Não foi possível abrir esta seção.',
    ),
  );
  expect(painel.querySelector('button')?.textContent).toBe('Tentar novamente');
  expect(painel.textContent).not.toContain('detalhe interno');
});

it('sem lista de primárias a equipe navega só pela faixa de abas, sem "Mais"', () => {
  abrir([secao('visao').definicao, secao('plano').definicao, secao('anamnese').definicao]);
  expect(document.querySelector('#ficha-mais-secoes')).toBeNull();
  expect(aba('visao').getAttribute('role')).toBe('tab');
  expect(aba('anamnese').getAttribute('role')).toBe('tab');
});

it('organiza Mais em grupos exclusivos e abre somente a configuração permitida', async () => {
  const usuario = userEvent.setup();
  const ids = ['visao', 'diario', 'tarefas', 'rede', 'relatorio-mensal', 'equipe', 'gestao-caso'];
  abrir(
    ids.map((id) => secao(id).definicao),
    { primarias: ['visao', 'diario', 'tarefas'] },
  );
  const mais = document.querySelector('#ficha-mais-secoes') as HTMLDetailsElement;
  const resumo = mais.querySelector('summary') as HTMLElement;
  const botao = (rotulo: string) =>
    [...mais.querySelectorAll('button')].find(
      (item) => item.textContent === rotulo,
    ) as HTMLButtonElement;

  await usuario.click(resumo);
  expect(mais.querySelector('button')?.textContent).toBe('Configuração do caso');
  expect(document.querySelector('.ficha-equipe-subnav')).toBeNull();
  await usuario.click(botao('Saúde e contexto'));
  expect(aba('rede').parentElement?.hidden).toBe(false);
  await usuario.click(botao('Documentos e relatórios'));
  expect(aba('rede').parentElement?.hidden).toBe(true);
  expect(aba('relatorio-mensal').parentElement?.hidden).toBe(false);
  await usuario.keyboard('{Escape}');
  expect(mais.open).toBe(false);
  expect(document.activeElement).toBe(resumo);

  await usuario.click(resumo);
  document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  expect(mais.open).toBe(false);

  await usuario.click(resumo);
  await usuario.click(botao('Configuração do caso'));
  expect(aba('equipe').getAttribute('aria-current')).toBe('true');
  expect(document.getElementById('ficha-aba-cadastro')).toBeNull();
  expect(mais.open).toBe(false);
  expect(resumo.hasAttribute('data-ativo')).toBe(true);
  expect(document.activeElement).toBe(document.getElementById('ficha-painel'));
  await usuario.click(aba('gestao-caso'));
  expect(aba('gestao-caso').getAttribute('aria-current')).toBe('true');

  // O diálogo de descarte usa o foco original ao cancelar.
  await usuario.click(resumo);
  const dialogo = document.body.appendChild(document.createElement('div'));
  dialogo.setAttribute('role', 'dialog');
  dialogo.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  expect(mais.open).toBe(true);
  dialogo.remove();
  await usuario.click(botao('Configuração do caso'));
  expect(aba('gestao-caso').getAttribute('aria-current')).toBe('true');
  expect(mais.open).toBe(false);

  await usuario.click(resumo);
  botao('Saúde e contexto').focus();
  document.getElementById('ficha-painel')?.focus();
  expect(mais.open).toBe(false);
});

it('separa seções primárias de "Mais seções" e permite acesso a todas as permitidas', async () => {
  const visao = secao('visao');
  const plano = secao('plano');
  const anamnese = secao('anamnese');
  const rede = secao('rede');
  const { aoSelecionar } = abrir(
    [visao.definicao, plano.definicao, anamnese.definicao, rede.definicao],
    {
      primarias: ['visao', 'plano'],
    },
  );
  const tablist = document.querySelector('[role="tablist"]') as HTMLElement;
  expect(tablist.contains(aba('visao'))).toBe(true);
  expect(tablist.contains(aba('plano'))).toBe(true);
  expect(tablist.contains(aba('anamnese'))).toBe(false);
  expect(tablist.contains(aba('rede'))).toBe(false);
  const mais = document.querySelector('#ficha-mais-secoes') as HTMLDetailsElement;
  expect(mais).not.toBeNull();
  expect(mais.contains(aba('anamnese'))).toBe(true);
  expect(mais.contains(aba('rede'))).toBe(true);
  // Toda seção autorizada continua acessível, esteja na faixa primária ou em "Mais seções".
  aba('rede').click();
  await vi.waitFor(() =>
    expect(document.getElementById('ficha-painel')?.textContent).toBe('conteúdo de rede'),
  );
  expect(aoSelecionar).toHaveBeenLastCalledWith('rede');
});

it('abre o painel da equipe por link direto com o índice recolhido e a seção marcada', () => {
  const visao = secao('visao');
  const plano = secao('plano');
  const rede = secao('rede');
  const { ficha } = abrir([visao.definicao, plano.definicao, rede.definicao], {
    primarias: ['visao', 'plano'],
    secaoInicial: 'rede',
  });
  const mais = document.querySelector('#ficha-mais-secoes') as HTMLDetailsElement;
  expect(mais.open).toBe(false);
  expect(mais.querySelector('summary')?.hasAttribute('data-ativo')).toBe(true);
  expect(aba('rede').getAttribute('aria-current')).toBe('true');
  ficha.selecionar('visao');
  expect(mais.open).toBe(false);
  expect(mais.querySelector('summary')?.hasAttribute('data-ativo')).toBe(false);
  expect(aba('rede').getAttribute('aria-current')).toBe('false');
});

it('restringe a navegação por seta às abas primárias; as demais seguem a ordem de Tab', () => {
  const visao = secao('visao');
  const plano = secao('plano');
  const rede = secao('rede');
  abrir([visao.definicao, plano.definicao, rede.definicao], { primarias: ['visao', 'plano'] });
  aba('visao').focus();
  aba('visao').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  expect(document.activeElement).toBe(aba('plano'));
  aba('plano').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  // Só duas primárias: o ciclo volta para "visao" e nunca alcança "rede" pela seta.
  expect(document.activeElement).toBe(aba('visao'));
});

it('não rola até o controle recolhido ao abrir diretamente uma seção da equipe', () => {
  const rolar = vi.fn(function (this: HTMLElement) {
    const mais = this.closest('#ficha-mais-secoes') as HTMLDetailsElement | null;
    if (mais) estadoAoRolar.push(mais.open);
  });
  const estadoAoRolar: boolean[] = [];
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
    configurable: true,
    value: rolar,
  });
  try {
    abrir([secao('visao').definicao, secao('rede').definicao], {
      primarias: ['visao'],
      secaoInicial: 'rede',
    });
    expect(estadoAoRolar).toEqual([]);
  } finally {
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  }
});

it('traz a aba atual para a área visível da faixa de abas ao abrir e ao trocar de seção', () => {
  const rolar = vi.fn();
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
    configurable: true,
    value: rolar,
  });
  try {
    const { ficha } = abrir([secao('visao').definicao, secao('cadastro').definicao], {
      secaoInicial: 'cadastro',
    });
    expect(rolar).not.toHaveBeenCalled();
    rolar.mockClear();
    ficha.selecionar('visao');
    expect(rolar.mock.contexts.at(-1)).toBe(document.getElementById('ficha-aba-visao'));
    expect(rolar).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
  } finally {
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  }
});

it('devolve o foco a Mais se a aba focada for recolhida ao reduzir a largura', async () => {
  let largura = 450;
  const observadores: Array<() => void> = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(atualizar: () => void) {
        observadores.push(atualizar);
      }
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => largura);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.parentElement?.classList.contains('ficha-equipe-medidas')) {
      const indice = [...this.parentElement.children].indexOf(this);
      return new DOMRect(indice * 100, 0, 100, 44);
    }
    return new DOMRect();
  });
  try {
    const { ficha, aoSelecionar } = abrir(
      ['visao', 'diario', 'tarefas', 'rede'].map((id) => secao(id).definicao),
      { primarias: ['visao', 'diario', 'tarefas'], secaoInicial: 'tarefas' },
    );
    aba('tarefas').focus();
    expect(document.activeElement).toBe(aba('tarefas'));
    largura = 310;
    expect(raiz.querySelector('.ficha-equipe-navegacao')?.clientWidth).toBe(310);
    expect(
      raiz.querySelector('.ficha-equipe-medidas > :nth-child(3)')?.getBoundingClientRect().right,
    ).toBe(300);
    expect(observadores).not.toHaveLength(0);
    await act(async () => {
      for (const redimensionar of observadores) redimensionar();
    });

    const mais = document.querySelector('#ficha-mais-secoes');
    expect(mais?.contains(aba('tarefas'))).toBe(true);
    expect(document.activeElement?.tagName).toBe('SUMMARY');
    expect(document.activeElement?.closest('details')?.id).toBe('ficha-mais-secoes');
    expect(mais?.hasAttribute('open')).toBe(false);
    expect(ficha.secaoAtual()).toBe('tarefas');
    expect(aoSelecionar).toHaveBeenCalledExactlyOnceWith('tarefas');
  } finally {
    vi.unstubAllGlobals();
  }
});

it('mantém entrada por Tab nas abas primárias com seção secundária ativa', () => {
  abrir([secao('visao').definicao, secao('plano').definicao, secao('rede').definicao], {
    primarias: ['visao', 'plano'],
    secaoInicial: 'rede',
  });
  expect(aba('visao').tabIndex).toBe(0);
  expect(aba('visao').getAttribute('aria-selected')).toBe('false');
  expect(aba('plano').tabIndex).toBe(-1);
  aba('visao').focus();
  aba('visao').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  expect(document.activeElement).toBe(aba('plano'));
});

it.each([
  { secoes: ['visao', 'diario', 'documentos'], agenda: true },
  { secoes: ['visao', 'diario'], agenda: false },
  { secoes: ['visao'], agenda: true },
])(
  'o cabeçalho só oferece comandos com destino utilizável ($secoes)',
  async ({ secoes, agenda }) => {
    const usuario = userEvent.setup();
    const aoAbrirDestino = vi.fn();
    abrir(
      secoes.map((id) => secao(id).definicao),
      {
        acoesEquipe: agenda
          ? ['registrar-evolucao', 'anexar-documento', 'agendar-compromisso']
          : ['registrar-evolucao', 'anexar-documento'],
        aoAbrirDestino,
      },
    );
    const esperados = [
      ...(secoes.includes('diario') ? [['Registrar evolução', 'registrar-evolucao']] : []),
      ...(secoes.includes('documentos') ? [['Anexar documento', 'anexar-documento']] : []),
      ...(agenda ? [['Verificar disponibilidade para agendar', 'agendar-compromisso']] : []),
    ];
    const botoes = [
      ...raiz.querySelectorAll<HTMLButtonElement>('.ficha-equipe-acoes-amplas button'),
    ];
    expect(botoes.map((botao) => botao.textContent)).toEqual(esperados.map(([rotulo]) => rotulo));
    for (const botao of botoes) await usuario.click(botao);
    expect(aoAbrirDestino.mock.calls).toEqual(esperados.map(([, acao]) => [acao]));
  },
);

it('uma Ficha de leitura mantém Plano e Diário no índice sem anunciar escrita', () => {
  abrir(['visao', 'diario', 'plano', 'documentos'].map((id) => secao(id).definicao));
  expect(raiz.querySelector('.ficha-equipe-acoes')).toBeNull();
  expect(aba('diario')).toBeTruthy();
  expect(aba('plano')).toBeTruthy();
  expect(aba('documentos')).toBeTruthy();
});

// Item 34, problema 8: abas fixas por perfil vêm só do que a audiência entrega. A Administradora
// ganha Tarefas, logo depois de Pendências, assim que recebe a seção (atribuição por conta, #300).
it.each([
  {
    perfil: 'profissional',
    secoes: [
      'visao',
      'diario',
      'plano',
      'pendencias',
      'tarefas',
      'documentos',
      'linha-tempo',
      'meu-turno',
      'rede',
      'anamnese',
    ],
    abas: [
      'visao',
      'anamnese',
      'diario',
      'plano',
      'pendencias',
      'tarefas',
      'documentos',
      'linha-tempo',
      'meu-turno',
    ],
  },
  {
    perfil: 'quem não recebe a Anamnese (sem a aba, mesmo com Visão)',
    secoes: ['visao', 'diario', 'plano', 'documentos', 'rede'],
    abas: ['visao', 'diario', 'plano', 'documentos'],
  },
  {
    perfil: 'administrador com Tarefas',
    secoes: [
      'visao',
      'linha-tempo',
      'diario',
      'plano',
      'tarefas',
      'execucao-cuidado',
      'cadastro',
      'pendencias',
      'documentos',
    ],
    abas: ['visao', 'diario', 'plano', 'pendencias', 'tarefas', 'documentos', 'linha-tempo'],
  },
  {
    perfil: 'administrador sem Tarefas',
    secoes: ['visao', 'diario', 'plano', 'pendencias', 'documentos', 'linha-tempo', 'cadastro'],
    abas: ['visao', 'diario', 'plano', 'pendencias', 'documentos', 'linha-tempo'],
  },
  { perfil: 'família', secoes: ['dados', 'diario', 'documentos'], abas: [] },
])('abas fixas da ficha para $perfil', ({ secoes, abas }) => {
  expect(destinosPrimarios(secoes.map((id) => ({ id })))).toEqual(abas);
});

// Caderno v2, CM-04: recarregar em #paciente/<id>/equipe como CM anunciava "Você não tem
// acesso a esta seção." antes de a gestão do caso ser confirmada, e não voltava à Equipe.
describe('seção de gestão pedida pelo endereço', () => {
  it.each(['equipe', 'gestao-caso', 'relatorio-mensal', 'exportacao', 'acesso-familia'])(
    '%s espera a confirmação da gestão antes de recusar',
    (secao) => {
      expect(secaoAguardaGestao(secao, undefined)).toBe(true);
      expect(secaoAguardaGestao(secao, false)).toBe(false);
      expect(secaoAguardaGestao(secao, true)).toBe(false);
    },
  );
  it('seção que não é de gestão recusa na hora', () => {
    expect(secaoAguardaGestao('cadastro', undefined)).toBe(false);
  });
});

it('separa apenas o código externo no fim e mantém o nome de exibição', () => {
  expect(identificarCaso('Ana · Ana Maria · CM-2026-0021')).toEqual({
    nome: 'Ana · Ana Maria',
    codigo: 'CM-2026-0021',
  });
  expect(identificarCaso('Ana · [Teste] Ana Maria · CM-2026-0021')).toEqual({
    nome: 'Ana · Ana Maria',
    codigo: 'CM-2026-0021',
  });
  expect(identificarCaso('Nome [teste] interno').nome).toBe('Nome [teste] interno');
  expect(identificarCaso('Ana · CM-XX · Ferreira').nome).toBe('Ana · CM-XX · Ferreira');
});
