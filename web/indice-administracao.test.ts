// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { agruparAreas, desenharIndiceAdministracao } from './indice-administracao';

/* O índice decide só onde cada área autorizada aparece (SC-VIS-023-A). O que está travado:
 * grupo sem área some, nenhuma área autorizada desaparece do índice, o comando contextual
 * (Convidar alguém) continua endereçável e destaca a origem, e trocar de área não refaz
 * a lista (refazer descartava o foco). */

const TODAS = [
  { id: 'plano-cuidado', rotulo: 'Plano de cuidado' },
  { id: 'acessos', rotulo: 'Acessos' },
  { id: 'configuracao', rotulo: 'Configuração' },
  { id: 'equipe', rotulo: 'Equipe' },
  { id: 'convidar-equipe', rotulo: 'Convidar alguém' },
  { id: 'financeiro-concessao', rotulo: 'Quem vê o financeiro' },
  { id: 'plano-de-crise', rotulo: 'Quem aprova plano de crise' },
  { id: 'financeiro', rotulo: 'Financeiro' },
  { id: 'auditoria', rotulo: 'Auditoria' },
];

function area(id: string) {
  const achada = TODAS.find((item) => item.id === id);
  if (!achada) throw new Error(`Área ${id} ausente.`);
  return achada;
}

afterEach(() => {
  document.body.replaceChildren();
});

function montar() {
  const grade = document.createElement('div');
  const nav = document.createElement('nav');
  const caminho = document.createElement('p');
  grade.append(nav);
  document.body.append(grade, caminho);
  return { nav, caminho };
}

describe('agruparAreas', () => {
  it('concentra as permissões no diretório e mantém o convite na Equipe', () => {
    expect(agruparAreas(TODAS)).toEqual([
      {
        grupo: 'Pessoas e acessos',
        areas: [{ id: 'acessos', rotulo: 'Contas e permissões' }],
      },
      {
        grupo: 'Modelos de cuidado',
        areas: [{ id: 'plano-cuidado', rotulo: 'Campos do plano de cuidado' }],
      },
      {
        grupo: 'Regras de funcionamento',
        areas: [{ id: 'configuracao', rotulo: 'Configuração do sistema' }],
      },
      { grupo: 'Operação financeira', areas: [{ id: 'financeiro', rotulo: 'Financeiro' }] },
      {
        grupo: 'Registros e privacidade',
        areas: [{ id: 'auditoria', rotulo: 'Histórico de ações' }],
      },
    ]);
  });

  it('só com Auditoria liberada, mostra apenas Registros e privacidade', () => {
    expect(agruparAreas([{ id: 'auditoria', rotulo: 'Auditoria' }])).toEqual([
      {
        grupo: 'Registros e privacidade',
        areas: [{ id: 'auditoria', rotulo: 'Histórico de ações' }],
      },
    ]);
  });

  it('convite sem Equipe liberada continua com linha própria; área nova não some', () => {
    const grupos = agruparAreas([
      { id: 'convidar-equipe', rotulo: 'Convidar alguém' },
      { id: 'area-futura', rotulo: 'Área futura' },
    ]);
    expect(grupos.flatMap(({ areas }) => areas.map(({ id }) => id))).toEqual([
      'convidar-equipe',
      'area-futura',
    ]);
  });
});

describe('desenharIndiceAdministracao', () => {
  it('marca a área exata, destaca a origem do convite e escreve o caminho', () => {
    const { nav, caminho } = montar();
    desenharIndiceAdministracao(nav, caminho, TODAS, area('convidar-equipe'));
    const equipe = nav.querySelector('a[href="#administracao/acessos"]');
    expect(equipe?.getAttribute('aria-current')).toBe('location');
    expect(nav.querySelectorAll('a[aria-current="page"]')).toHaveLength(0);
    expect(nav.querySelector('a[href="#administracao/convidar-equipe"]')).toBeNull();
    expect(caminho.textContent).toBe('AdministraçãoPessoas e acessosEquipe');
    expect(nav.querySelector('summary')?.textContent).toBe('Pessoas e acessosConvidar alguém');
  });

  it('um link por área autorizada e lista preservada ao trocar de área', () => {
    const { nav, caminho } = montar();
    desenharIndiceAdministracao(nav, caminho, TODAS, area('configuracao'));
    const link = nav.querySelector('a[href="#administracao/auditoria"]');
    expect(nav.querySelectorAll('a[data-area]')).toHaveLength(TODAS.length - 4);
    expect(nav.querySelector('a[aria-current="page"]')?.getAttribute('href')).toBe(
      '#administracao/configuracao',
    );
    desenharIndiceAdministracao(nav, caminho, TODAS, area('auditoria'));
    expect(nav.querySelector('a[href="#administracao/auditoria"]')).toBe(link);
    expect(link?.getAttribute('aria-current')).toBe('page');
    expect(caminho.textContent).toBe('AdministraçãoRegistros e privacidade');
    // Perder uma área refaz a lista sem o link retirado.
    desenharIndiceAdministracao(
      nav,
      caminho,
      TODAS.filter(({ id }) => id !== 'financeiro'),
      area('auditoria'),
    );
    expect(nav.querySelector('a[href="#administracao/financeiro"]')).toBeNull();
    expect(nav.textContent).not.toContain('Operação financeira');
  });

  it('no modo compacto Esc fecha o seletor e devolve o foco ao botão', () => {
    const { nav, caminho } = montar();
    desenharIndiceAdministracao(nav, caminho, TODAS, area('equipe'));
    expect(nav.dataset.modo).toBe('compacto');
    const seletor = nav.querySelector('details');
    const botao = nav.querySelector('summary');
    if (!seletor || !botao) throw new Error('Seletor ausente.');
    expect(seletor.open).toBe(false);
    seletor.open = true;
    nav.querySelector<HTMLAnchorElement>('a')?.focus();
    nav
      .querySelector('a')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(seletor.open).toBe(false);
    expect(document.activeElement).toBe(botao);
  });

  it('entrada geral com várias áreas chega com o seletor compacto aberto', () => {
    const { nav, caminho } = montar();
    desenharIndiceAdministracao(nav, caminho, TODAS, area('configuracao'), {
      abrirSeletor: true,
    });
    expect(nav.querySelector('details')?.open).toBe(true);
    desenharIndiceAdministracao(nav, caminho, TODAS, area('auditoria'));
    expect(nav.querySelector('details')?.open).toBe(false);
  });
});

it('só oferece roteiro e biblioteca com a configuração autorizada', () => {
  const { nav, caminho } = montar();
  desenharIndiceAdministracao(nav, caminho, TODAS, area('equipe'));
  expect(nav.textContent).toContain('Roteiro de anamnese');
  expect(nav.textContent).toContain('Modelos de plano');
  desenharIndiceAdministracao(
    nav,
    caminho,
    TODAS.filter(({ id }) => id !== 'configuracao'),
    area('equipe'),
  );
  expect(nav.querySelector('a[href="#administracao/configuracao"]')).toBeNull();
});

it('troca de tarefa pela central sem juntar cadastros nem recriar os atalhos no retorno', () => {
  const { nav, caminho } = montar();
  const grade = document.createElement('div');
  grade.append(nav, caminho);
  document.body.append(grade);
  desenharIndiceAdministracao(nav, caminho, TODAS, area('acessos'));
  const central = grade.querySelector('nav[aria-label="Pessoas e acessos"]');
  expect([...(central?.querySelectorAll('a') ?? [])].map((a) => a.hash)).toEqual([
    '#administracao/acessos',
    '#administracao/equipe',
    '#administracao/financeiro-concessao',
    '#administracao/plano-de-crise',
  ]);
  expect(central?.querySelector('[aria-current="page"]')?.getAttribute('href')).toBe(
    '#administracao/acessos',
  );
  const equipe = central?.querySelector('a[href="#administracao/equipe"]');
  desenharIndiceAdministracao(nav, caminho, TODAS, area('convidar-equipe'));
  expect(equipe?.getAttribute('aria-current')).toBe('location');
  desenharIndiceAdministracao(nav, caminho, TODAS, area('plano-de-crise'));
  expect(central?.querySelectorAll('[aria-current]')).toHaveLength(1);
  expect(central?.querySelector('[aria-current="page"]')?.getAttribute('href')).toBe(
    '#administracao/plano-de-crise',
  );
  expect(nav.querySelector('a[aria-current="location"]')?.getAttribute('href')).toBe(
    '#administracao/acessos',
  );
  desenharIndiceAdministracao(nav, caminho, TODAS, area('auditoria'));
  expect(grade.querySelector('.central-pessoas-acessos')).toBeNull();
});

it('remove atalhos ao perder autorização e mantém rotas permitidas sem diretório', () => {
  const { nav, caminho } = montar();
  const grade = document.createElement('div');
  grade.append(nav, caminho);
  desenharIndiceAdministracao(nav, caminho, TODAS, area('acessos'));
  desenharIndiceAdministracao(nav, caminho, [area('acessos'), area('equipe')], area('acessos'));
  expect(grade.querySelectorAll('.central-pessoas-acessos a')).toHaveLength(2);
  expect(grade.querySelector('a[href="#administracao/financeiro-concessao"]')).toBeNull();
  expect(grade.querySelector('a[href="#administracao/plano-de-crise"]')).toBeNull();
  const semDiretorio = TODAS.filter(({ id }) => id !== 'acessos');
  desenharIndiceAdministracao(nav, caminho, semDiretorio, area('equipe'));
  expect(grade.querySelector('.central-pessoas-acessos')).toBeNull();
  expect(nav.querySelector('a[aria-current="page"]')?.getAttribute('href')).toBe(
    '#administracao/equipe',
  );
  expect(nav.querySelector('a[href="#administracao/plano-de-crise"]')).toBeTruthy();
  desenharIndiceAdministracao(nav, caminho, [area('financeiro')], area('financeiro'));
  expect(grade.querySelector('.central-pessoas-acessos')).toBeNull();
  expect(grade.querySelector('a[href="#administracao/acessos"]')).toBeNull();
});
