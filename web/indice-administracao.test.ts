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
  it('agrupa por tarefa, omite grupos vazios e recolhe o convite dentro de Equipe', () => {
    expect(agruparAreas(TODAS)).toEqual([
      {
        grupo: 'Pessoas e acessos',
        areas: [
          { id: 'equipe', rotulo: 'Equipe' },
          { id: 'acessos', rotulo: 'Pessoas e contas' },
        ],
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
    const equipe = nav.querySelector('a[href="#administracao/equipe"]');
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
    expect(nav.querySelectorAll('a[data-area]')).toHaveLength(TODAS.length - 1);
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
