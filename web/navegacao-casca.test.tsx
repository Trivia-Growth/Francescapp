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
        avisos: null,
        atalhosCaso: ['documentos'],
        ...estado,
        ...mudanca,
      }}
      comando={comando}
      aoNavegar={aoNavegar}
      aoSair={() => {}}
      aoCadastrar={() => {}}
      aoAbrirAgenda={() => {}}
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

it('a busca do cabeçalho filtra destinos autorizados e ignora nomes de pessoas', () => {
  const { atualizar, aoNavegar } = montar({ administracao: false }, 1440);
  const busca = within(screen.getByRole('banner'));
  const campo = busca.getByRole('searchbox', { name: 'Buscar destinos' }) as HTMLInputElement;
  fireEvent.focus(campo);
  expect(campo.getAttribute('aria-describedby')).toBe('casca-busca-escopo');
  expect(busca.getByText('Destinos disponíveis para seu perfil.')).toBeDefined();
  expect(busca.getByRole('link', { name: 'Consultar documentos' })).toBeDefined();
  expect(busca.queryByRole('link', { name: 'Administração' })).toBeNull();
  expect(busca.queryByRole('link', { name: 'Meu turno' })).toBeNull();

  atualizar({ pessoa: 'Pessoa fictícia', caso: { id, secao: 'diario', secoes: ['diario'] } });
  const noCaso = busca.getByRole('searchbox', { name: 'Buscar destinos' });
  fireEvent.change(noCaso, { target: { value: 'pessoa fictícia' } });
  expect(busca.getByRole('status').textContent).toBe('Nenhum destino encontrado.');
  fireEvent.change(noCaso, { target: { value: 'DIARIO' } });
  fireEvent.click(busca.getByRole('link', { name: 'Diário' }));
  expect(aoNavegar).toHaveBeenCalledWith(`#paciente/${id}/diario`);

  fireEvent.change(noCaso, { target: { value: 'diario' } });
  atualizar({ caso: null, pessoa: '' });
  expect(busca.queryByRole('link', { name: 'Diário' })).toBeNull();
  expect((busca.getByRole('searchbox') as HTMLInputElement).value).toBe('');
});

it('oferece seletores em busca e menu só para os destinos liberados', () => {
  const { atualizar, aoNavegar } = montar(
    { atalhosCaso: ['documentos', 'anexar-documento', 'meu-turno', 'registrar-evolucao'] },
    1440,
  );
  const nav = within(screen.getByRole('navigation', { name: 'Navegação principal' }));
  expect(nav.getByRole('link', { name: 'Registrar evolução' }).getAttribute('href')).toBe(
    '#carteira/registrar-evolucao',
  );
  expect(nav.queryByRole('link', { name: 'Execução e relatórios' })).toBeNull();
  const busca = within(screen.getByRole('banner'));
  const campo = busca.getByRole('searchbox', { name: 'Buscar destinos' });
  fireEvent.change(campo, { target: { value: 'anexar' } });
  fireEvent.click(busca.getByRole('link', { name: 'Anexar documento' }));
  expect(aoNavegar).toHaveBeenCalledWith('#carteira/anexar-documento');
  atualizar({ familia: true });
  expect(nav.queryByRole('link', { name: 'Registrar evolução' })).toBeNull();
  expect(nav.queryByRole('link', { name: 'Meu turno' })).toBeNull();
  expect(busca.queryByRole('searchbox', { name: 'Buscar destinos' })).toBeNull();
});

it('recalcula a entrada administrativa com o perfil e mantém um único destino lateral ativo', () => {
  const { atualizar } = montar(
    {
      destino: 'administracao',
      areaAdministrativa: 'equipe',
      entradaAdministracao: '#administracao/configuracao',
      equipe: true,
    },
    1440,
  );
  const nav = screen.getByRole('navigation', { name: 'Navegação principal' });
  expect(nav.querySelector('[aria-current="page"]')?.textContent).toBe('Equipe');
  expect(nav.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
  atualizar({
    equipe: false,
    areaAdministrativa: 'financeiro',
    entradaAdministracao: '#administracao/financeiro',
  });
  expect(within(nav).queryByRole('link', { name: 'Equipe' })).toBeNull();
  expect(within(nav).getByRole('link', { name: 'Administração' }).getAttribute('href')).toBe(
    '#administracao/financeiro',
  );
  expect(nav.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
});

it('abre e fecha a busca no celular e descarta a consulta na mudança de rota ou audiência', () => {
  const { atualizar } = montar({ destino: 'home', administracao: false });
  const busca = within(screen.getByRole('banner'));
  const abrir = busca.getByRole('button', { name: 'Buscar destinos' });
  fireEvent.click(abrir);
  const campo = busca.getByRole('searchbox', { name: 'Buscar destinos' });
  expect(document.activeElement).toBe(campo);
  fireEvent.change(campo, { target: { value: 'como' } });
  fireEvent.keyDown(campo, { key: 'Escape' });
  expect(document.activeElement).toBe(abrir);
  expect(busca.queryByRole('searchbox')).toBeNull();

  fireEvent.click(abrir);
  expect((busca.getByRole('searchbox') as HTMLInputElement).value).toBe('');
  fireEvent.change(busca.getByRole('searchbox'), { target: { value: 'como' } });
  atualizar({ rota: '#carteira', destino: 'carteira' });
  expect(busca.queryByRole('link', { name: 'Como funciona' })).toBeNull();
  atualizar({ familia: true, perfil: 'Familiar' });
  expect(busca.queryByRole('button', { name: 'Buscar destinos' })).toBeNull();
});

it.each([390, 1440])(
  'conserva Pessoas acompanhadas como área global da Ficha a %s px',
  (largura) => {
    const rota = `#paciente/${id}/diario`;
    const { atualizar } = montar(
      {
        rota,
        administracao: false,
        pessoa: 'Pessoa fictícia',
        caso: { id, secao: 'diario', secoes: ['diario'] },
      },
      largura,
    );
    const nav = screen.getByRole('navigation', {
      name: largura === 390 ? 'Área de trabalho' : 'Navegação principal',
    });
    const carteira = within(nav).getByRole('link', { name: 'Pessoas acompanhadas' });
    expect(carteira.getAttribute('aria-current')).toBe('page');
    expect(nav.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    const mais = within(nav).queryByRole('button', { name: 'Mais' });
    if (mais) {
      expect(mais.hasAttribute('data-ativo')).toBe(false);
      fireEvent.click(mais);
    }
    const local = mais ? screen.getByRole('dialog', { name: 'Mais' }) : nav;
    expect(within(local).getByRole('link', { name: 'Diário' }).getAttribute('aria-current')).toBe(
      'location',
    );
    atualizar({ rota: '#carteira/documentos', pessoa: '', caso: null });
    expect(carteira.hasAttribute('aria-current')).toBe(false);
    expect(
      within(local)
        .getByRole('link', { name: 'Consultar documentos' })
        .getAttribute('aria-current'),
    ).toBe('page');
  },
);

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

it('a conta do Financeiro tem lateral própria, sem caso, prontuário nem Seu dia', () => {
  window.history.replaceState(null, '', '#administracao/financeiro/despesas');
  const { aoNavegar } = montar(
    {
      financeiro: true,
      home: false,
      destino: 'administracao',
      atalhosCaso: [],
      perfil: 'Financeiro',
      entradaAdministracao: '#administracao/financeiro',
    },
    1440,
  );
  const lateral = screen.getByRole('list', { name: 'Financeiro' });
  expect(
    within(lateral)
      .getAllByRole('link')
      .map((link) => link.textContent),
  ).toEqual([
    'Cobranças do mês',
    'Extrato da família',
    'Valor por turno',
    'Despesas do caso',
    'Apuração',
  ]);
  expect(
    within(lateral).getByRole('link', { name: 'Despesas do caso' }).getAttribute('aria-current'),
  ).toBe('page');
  for (const nome of ['Seu dia', 'Pessoas acompanhadas', 'Administração', 'Ver pendências'])
    expect(screen.queryByRole('link', { name: nome })).toBeNull();
  fireEvent.click(within(lateral).getByRole('link', { name: 'Apuração' }), { button: 0 });
  expect(aoNavegar).toHaveBeenCalledWith('#administracao/financeiro/apuracao');
  window.history.replaceState(null, '', '#');
});
