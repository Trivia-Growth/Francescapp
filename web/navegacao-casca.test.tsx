// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { resolverEntradaFamiliar } from './casca-react.js';
import { type ComandoGaveta, type EstadoNavegacao, NavegacaoCasca } from './navegacao-casca.js';

const id = '10000000-0000-4000-8000-000000000001';
const outroId = '10000000-0000-4000-8000-000000000002';

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  localStorage.clear();
  vi.unstubAllGlobals();
});

function montar(estado: Partial<EstadoNavegacao>, largura = 390) {
  vi.stubGlobal('innerWidth', largura);
  const barra = document.body.appendChild(document.createElement('div'));
  const lateral = document.body.appendChild(document.createElement('div'));
  const aoNavegar = vi.fn<(hash: string) => void>();
  const comando = createRef<ComandoGaveta>();
  const renderizar = (mudanca: Partial<EstadoNavegacao>) => (
    <NavegacaoCasca
      barra={barra}
      lateral={lateral}
      estado={{
        visivel: true,
        destino: 'carteira',
        home: true,
        administracao: true,
        perfil: 'Profissional',
        pessoa: '',
        area: '',
        busca: null,
        avisos: null,
        ...estado,
        ...mudanca,
      }}
      comando={comando}
      aoNavegar={aoNavegar}
      aoSair={() => {}}
      aoBuscar={() => {}}
    />
  );
  const vista = render(renderizar({}));
  return {
    aoNavegar,
    atualizar: (mudanca: Partial<EstadoNavegacao>) => vista.rerender(renderizar(mudanca)),
  };
}

it.each([390, 1440])(
  'mantém a marca e o destino focável do cabeçalho editorial a %s px',
  (largura) => {
    const { atualizar } = montar({ destino: 'home' }, largura);
    const topo = screen.getByRole('banner', { name: 'Seu dia' });
    expect(within(topo).getByRole('heading', { name: 'Seu dia' }).className).toBe('sr-only');
    const marca = (largura === 390 ? within(topo) : screen).getByRole('img', {
      name: 'Francescato Family Case Management',
    });
    expect(marca.getAttribute('src')).toBe('/convite-familiar/assets/francescato-assinatura.jpg');
    expect(topo.id).toBe('titulo-casca');
    topo.focus();
    expect(document.activeElement).toBe(topo);

    atualizar({ destino: 'carteira' });
    expect(screen.getByRole('banner', { name: 'Pessoas acompanhadas' })).toBe(topo);
    expect(within(topo).getByRole('heading', { name: 'Pessoas acompanhadas' }).className).toBe(
      'sr-only',
    );
  },
);

it('mantém a busca da Carteira fora da casca mesmo quando chega um texto em desktop', () => {
  montar({ busca: 'Nome fictício' }, 1440);
  expect(within(screen.getByRole('banner')).queryByRole('searchbox')).toBeNull();
});

it('oferece Mais na barra e o atalho no topo para a mesma gaveta', () => {
  montar({ destino: 'administracao' });
  const topo = within(screen.getByRole('banner')).getByRole('button', { name: 'Abrir menu' });
  const mais = within(screen.getByRole('navigation', { name: 'Área de trabalho' })).getByRole(
    'button',
    { name: 'Mais' },
  );
  expect(mais.hasAttribute('data-ativo')).toBe(true);
  expect(mais.getAttribute('aria-haspopup')).toBe('dialog');
  expect(mais.getAttribute('aria-expanded')).toBe('false');
  expect(mais.getAttribute('aria-controls')).toBe(topo.getAttribute('aria-controls'));
  fireEvent.click(mais);
  const gaveta = screen.getByRole('dialog', { name: 'Mais' });
  expect(gaveta.id).toBe(mais.getAttribute('aria-controls'));
  expect(mais.getAttribute('aria-expanded')).toBe('true');
  expect(topo.getAttribute('aria-expanded')).toBe('true');
  expect(document.querySelectorAll('#patients-sidebar')).toHaveLength(1);
});

it('distingue ausência, vínculo único confirmado e escolha, inclusive com uma página parcial', () => {
  expect(resolverEntradaFamiliar({ itens: [], proximo_cursor: null })).toBe('sem-vinculo');
  expect(resolverEntradaFamiliar({ itens: [{ id }], proximo_cursor: null })).toEqual({ id });
  expect(resolverEntradaFamiliar({ itens: [{ id }], proximo_cursor: 'cursor' })).toBe('escolher');
  expect(resolverEntradaFamiliar({ itens: [{ id }, { id: outroId }], proximo_cursor: null })).toBe(
    'escolher',
  );
});

it('só apresenta atalhos familiares liberados para o caso validado e retira os links ao perder o contexto', () => {
  const { atualizar, aoNavegar } = montar({
    familia: true,
    perfil: 'Familiar',
    entradaFamiliar: 'sem-vinculo',
  });
  const barra = within(screen.getByRole('navigation', { name: 'Área de trabalho' }));
  expect(barra.getByRole('link', { name: 'Meu acompanhamento' }).getAttribute('href')).toBe(
    '#carteira',
  );
  expect(barra.queryByRole('link', { name: 'Seu dia' })).toBeNull();
  expect(barra.queryByRole('link', { name: 'Diário' })).toBeNull();

  atualizar({ entradaFamiliar: { id } });
  expect(barra.getByRole('link', { name: 'Meu acompanhamento' }).getAttribute('href')).toBe(
    `#paciente/${id}/dados`,
  );
  expect(barra.queryByRole('link', { name: 'Diário' })).toBeNull();

  atualizar({
    entradaFamiliar: 'escolher',
    pessoa: 'Pessoa fictícia',
    caso: { id: outroId, secoes: ['diario', 'plano', 'meu-turno'], secao: 'diario' },
  });
  const diario = barra.getByRole('link', { name: 'Diário' });
  expect(diario.getAttribute('aria-current')).toBe('page');
  expect(diario.getAttribute('href')).toBe(`#paciente/${outroId}/diario`);
  expect(barra.queryByRole('link', { name: 'Documentos' })).toBeNull();
  fireEvent.click(diario);
  expect(aoNavegar).toHaveBeenCalledWith(`#paciente/${outroId}/diario`);

  fireEvent.click(barra.getByRole('button', { name: 'Mais' }));
  const mais = within(screen.getByRole('dialog', { name: 'Mais' }));
  expect(mais.getByRole('link', { name: 'Plano de cuidado' }).getAttribute('href')).toBe(
    `#paciente/${outroId}/plano`,
  );
  expect(mais.getByRole('link', { name: 'Escolher pessoa' }).getAttribute('href')).toBe(
    '#carteira',
  );
  expect(mais.queryByRole('link', { name: 'Administração' })).toBeNull();
  expect(mais.queryByRole('link', { name: 'Meu turno' })).toBeNull();

  atualizar({ entradaFamiliar: 'escolher', caso: null, pessoa: '' });
  expect(mais.queryByRole('link', { name: 'Plano de cuidado' })).toBeNull();
  expect(document.getElementById('nav-diario')).toBeNull();
});

it('não oferece Administração ou Equipe a profissional fora da audiência e mantém legenda dispensável no trilho', () => {
  montar({ administracao: false, equipe: false }, 1440);
  const controle = screen.getByRole('button', { name: 'Compactar navegação' });
  expect(screen.queryByRole('link', { name: 'Administração' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Equipe' })).toBeNull();

  controle.focus();
  fireEvent.click(controle);
  expect(document.activeElement).toBe(controle);
  expect(controle.getAttribute('aria-expanded')).toBe('false');
  const link = screen.getByRole('link', { name: 'Pessoas acompanhadas' });
  link.focus();
  expect(link.querySelector('.casca-rotulo-trilho')).not.toBeNull();
  fireEvent.keyDown(link, { key: 'Escape' });
  expect(link.querySelector('.casca-rotulo-trilho')).toBeNull();
  expect(document.activeElement).toBe(link);
});
