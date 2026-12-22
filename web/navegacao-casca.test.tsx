// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { resolverEntradaFamiliar } from './casca-react.js';
import {
  type BuscarGlobal,
  type ComandoGaveta,
  type EstadoNavegacao,
  NavegacaoCasca,
} from './navegacao-casca.js';

const id = '10000000-0000-4000-8000-000000000001';
const outroId = '10000000-0000-4000-8000-000000000002';

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  localStorage.clear();
  vi.unstubAllGlobals();
});

function montar(estado: Partial<EstadoNavegacao>, largura = 390, buscarGlobal?: BuscarGlobal) {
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
        ...estado,
        ...mudanca,
      }}
      comando={comando}
      aoNavegar={aoNavegar}
      aoSair={() => {}}
      aoCadastrar={() => {}}
      aoAbrirAgenda={() => {}}
      {...(buscarGlobal ? { buscarGlobal } : {})}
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
    expect(marca.getAttribute('src')).toMatch(/\/francescato-assinatura-branca\.png$/);
    expect(topo.id).toBe('titulo-casca');
    topo.focus();
    expect(document.activeElement).toBe(topo);

    atualizar({ destino: 'carteira' });
    expect(screen.getByRole('banner', { name: 'Casos' })).toBe(topo);
    expect(within(topo).getByRole('heading', { name: 'Casos' }).className).toBe('sr-only');
  },
);

it('abre pelo teclado, cancela a consulta anterior e navega para o documento exato', async () => {
  const buscarGlobal = vi.fn<BuscarGlobal>(async ({ q }) => ({
    itens:
      q === 'gabriel'
        ? [{ id, paciente_id: id, rotulo: 'Gabriel Fictício', tipo: 'caso', secao: 'visao' }]
        : [
            {
              id: outroId,
              paciente_id: id,
              rotulo: 'Plano fictício',
              tipo: 'documento',
              secao: 'documentos',
            },
          ],
    parcial: ['documento'],
    compromissosDisponiveis: false,
  }));
  const { aoNavegar } = montar({ administracao: false }, 1440, buscarGlobal);
  const busca = within(screen.getByRole('banner'));
  const campo = busca.getByRole('searchbox', { name: 'Buscar no Francescato' });
  fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
  expect(document.activeElement).toBe(campo);
  expect(busca.getByRole('link', { name: 'Como funciona' })).toBeDefined();
  expect(buscarGlobal).not.toHaveBeenCalled();

  fireEvent.change(campo, { target: { value: 'gabriel' } });
  const gabriel = await busca.findByRole('link', { name: 'Gabriel Fictício' });
  expect(gabriel.getAttribute('href')).toBe(`#paciente/${id}/visao`);
  expect(busca.getByRole('list', { name: 'Casos' })).toBeDefined();

  fireEvent.change(campo, { target: { value: 'plano' } });
  expect(busca.queryByRole('link', { name: 'Gabriel Fictício' })).toBeNull();
  expect(buscarGlobal.mock.calls[0]?.[1].aborted).toBe(true);
  const documento = await busca.findByRole('link', { name: 'Plano fictício' });
  expect(busca.getByRole('list', { name: 'Documentos' })).toBeDefined();
  expect(busca.getByText(/Busca parcial/)).toBeDefined();
  fireEvent.keyDown(campo, { key: 'ArrowDown' });
  expect(document.activeElement).toBe(documento);
  fireEvent.click(documento);
  expect(aoNavegar).toHaveBeenCalledWith(documento.getAttribute('href'));
  expect(documento.getAttribute('href')).toContain(outroId);
});

it('mostra a dica da busca global só abaixo de dois caracteres', async () => {
  const dica = 'Digite pelo menos dois caracteres.';
  const buscarGlobal = vi.fn<BuscarGlobal>(async () => ({
    itens: [{ id, paciente_id: id, rotulo: 'Aurora', tipo: 'caso', secao: 'visao' }],
    parcial: [],
    compromissosDisponiveis: false,
  }));
  montar({ administracao: false }, 1440, buscarGlobal);
  const busca = within(screen.getByRole('banner'));
  const campo = busca.getByRole('searchbox', { name: 'Buscar no Francescato' });
  fireEvent.focus(campo);
  expect(busca.getByText(dica)).toBeDefined();

  fireEvent.change(campo, { target: { value: 'a' } });
  expect(busca.getByRole('searchbox', { description: dica })).toBe(campo);
  expect(buscarGlobal).not.toHaveBeenCalled();

  fireEvent.change(campo, { target: { value: 'au' } });
  expect(busca.queryByText(dica)).toBeNull();
  expect(campo.getAttribute('aria-describedby')).toBeNull();
  await busca.findByRole('link', { name: 'Aurora' });
  expect(busca.queryByText(dica)).toBeNull();
  expect(
    busca.getByRole('searchbox', { description: /Use as setas para percorrer os resultados/ }),
  ).toBe(campo);
  expect(campo.getAttribute('aria-controls')).toBe(
    busca.getByRole('region', { name: 'Resultados da busca' }).id,
  );

  fireEvent.change(campo, { target: { value: 'a' } });
  expect(busca.getByText(dica)).toBeDefined();
  expect(busca.getByRole('searchbox', { description: dica })).toBe(campo);
});

it.each([false, true])('preserva ID do compromisso no destino (família = %s)', async (familia) => {
  const buscarGlobal = vi.fn<BuscarGlobal>(async () => ({
    itens: [
      {
        tipo: 'compromisso',
        paciente_id: id,
        id: outroId,
        rotulo: 'Consulta fictícia',
        dia: '2026-12-02',
      },
    ],
    parcial: [],
    compromissosDisponiveis: true,
  }));
  montar(
    { administracao: false, familia, perfil: familia ? 'Familiar' : 'Profissional' },
    1440,
    buscarGlobal,
  );
  const busca = within(screen.getByRole('banner'));
  fireEvent.change(busca.getByRole('searchbox'), { target: { value: 'consulta' } });
  const resultado = await busca.findByRole('link', { name: 'Consulta fictícia' });
  expect(resultado.getAttribute('href')).toBe(
    familia
      ? `#paciente/${id}/agenda-familiar/${outroId}`
      : `#agenda/compromisso/${outroId}/2026-12-02`,
  );
});

it('anuncia a falha da busca, preserva os destinos e devolve o foco ao tentar novamente', async () => {
  const buscarGlobal = vi.fn<BuscarGlobal>(async () => {
    throw new Error('indisponível');
  });
  montar({ administracao: false }, 1440, buscarGlobal);
  const busca = within(screen.getByRole('banner'));
  const campo = busca.getByRole('searchbox');
  fireEvent.change(campo, { target: { value: 'como' } });
  expect(await busca.findByText('Não foi possível concluir a busca.')).toBeDefined();
  expect(busca.getByRole('link', { name: 'Como funciona' })).toBeDefined();
  const tentar = busca.getByRole('button', { name: 'Tentar novamente' });
  tentar.focus();
  fireEvent.click(tentar);
  expect(document.activeElement).toBe(campo);
  expect(await busca.findByText('Não foi possível concluir a busca.')).toBeDefined();
  expect(buscarGlobal).toHaveBeenCalledTimes(2);
});

it('cada item da lateral leva a um destino próprio, sem atalhos "Escolher caso para…"', () => {
  const { atualizar } = montar({ cadastro: true, equipe: true, agenda: 'abrir' }, 1440);
  const nav = screen.getByRole('navigation', { name: 'Navegação principal' });
  const destinos = [...nav.querySelectorAll<HTMLAnchorElement>('a[href]')].map((link) =>
    link.getAttribute('href'),
  );
  expect(new Set(destinos).size).toBe(destinos.length);
  expect(destinos.filter((hash) => hash?.startsWith('#carteira/'))).toEqual([]);
  for (const rotulo of ['Ver pendências', 'Consultar documentos', 'Abrir Diário', 'Meu turno'])
    expect(within(nav).queryByRole('link', { name: rotulo })).toBeNull();

  // Item 34, problema 8: na Ficha da equipe, as seções do caso vivem só nas abas da Ficha;
  // a lateral não ganha "Neste caso" nem "Gestão do caso".
  atualizar({
    pessoa: 'Pessoa fictícia',
    caso: { id, secao: 'visao', secoes: ['visao', 'diario', 'cadastro', 'exportacao', 'equipe'] },
  });
  expect(screen.queryByRole('list', { name: 'Neste caso' })).toBeNull();
  expect(screen.queryByRole('list', { name: 'Gestão do caso' })).toBeNull();
  expect(nav.querySelector('a[href^="#paciente/"]')).toBeNull();
  // A busca do topo continua achando as seções do caso aberto.
  const busca = within(screen.getByRole('banner'));
  fireEvent.change(busca.getByRole('searchbox', { name: 'Buscar destinos' }), {
    target: { value: 'cadastro' },
  });
  expect(busca.getByRole('link', { name: 'Cadastro' }).getAttribute('href')).toBe(
    `#paciente/${id}/cadastro`,
  );
  const ids = [...document.querySelectorAll('[id^="nav-"]')].map((item) => item.id);
  expect(new Set(ids).size).toBe(ids.length);
});

// Um nome só por audiência: a família lê "Relatório do mês" na lateral, como na ficha; a equipe,
// "Relatório à família" (pela busca, já que a lateral não repete as seções do caso).
it('a família vê o relatório como "Relatório do mês" na lateral', () => {
  montar(
    {
      familia: true,
      perfil: 'Familiar',
      entradaFamiliar: 'escolher',
      pessoa: 'Pessoa fictícia',
      caso: { id, secoes: ['dados', 'diario', 'relatorio-mensal'], secao: 'diario' },
    },
    1440,
  );
  const nav = within(screen.getByRole('navigation', { name: 'Navegação principal' }));
  expect(nav.getByRole('link', { name: 'Relatório do mês' }).getAttribute('href')).toBe(
    `#paciente/${id}/relatorio-mensal`,
  );
  expect(nav.queryByRole('link', { name: /^Relatório (mensal|à família)$/ })).toBeNull();
});

it.each([390, 1440])(
  'o perfil financeiro recebe só destinos sem conteúdo clínico a %s px',
  (largura) => {
    const buscarGlobal = vi.fn<BuscarGlobal>();
    montar(
      {
        destino: 'administracao',
        areaAdministrativa: 'financeiro',
        financeiro: true,
        cadastro: true,
        equipe: true,
        perfil: 'Financeiro',
        pessoa: 'Pessoa fictícia',
        caso: { id, secao: 'diario', secoes: ['diario', 'meu-turno', 'cadastro'] },
      },
      largura,
      buscarGlobal,
    );
    // No celular, Valor por turno fica em "Mais" (FR-126: a barra leva seis destinos).
    if (largura === 390) fireEvent.click(screen.getByRole('button', { name: 'Mais' }));
    const links = [...document.querySelectorAll<HTMLElement>('.casca-destino')].map((item) =>
      item.getAttribute('aria-label'),
    );
    expect(links).toContain('Valor por turno');
    // Nem com um caso no estado a lateral oferece seção do caso, Gestão do caso ou atalho clínico.
    for (const clinico of ['Seu dia', 'Casos', 'Diário', 'Meu turno', 'Novo caso', 'Cadastro'])
      expect(links).not.toContain(clinico);
    const valores = document.querySelector('#nav-financeiro-valores');
    expect(valores?.getAttribute('href')).toBe('#administracao/financeiro/valores');
    expect(valores?.getAttribute('aria-current')).toBe('page');
    if (largura === 390) fireEvent.click(screen.getByRole('button', { name: 'Fechar menu' }));
    const banner = within(screen.getByRole('banner'));
    if (largura === 390) fireEvent.click(banner.getByRole('button', { name: 'Buscar destinos' }));
    const campo = banner.getByRole('searchbox', { name: 'Buscar destinos' });
    fireEvent.change(campo, { target: { value: 'pessoa' } });
    expect(buscarGlobal).not.toHaveBeenCalled();
  },
);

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

it('Financeiro aparece no menu só para quem tem a área e a rota é a existente', () => {
  const { atualizar } = montar(
    {
      destino: 'administracao',
      areaAdministrativa: 'financeiro',
      entradaAdministracao: '#administracao',
      financeiroNoMenu: true,
    },
    1440,
  );
  const nav = screen.getByRole('navigation', { name: 'Navegação principal' });
  const link = within(nav).getByRole('link', { name: 'Financeiro' });
  expect(link.getAttribute('href')).toBe('#administracao/financeiro');
  expect(link.getAttribute('aria-current')).toBe('page');
  expect(nav.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
  atualizar({ financeiroNoMenu: false });
  expect(within(nav).queryByRole('link', { name: 'Financeiro' })).toBeNull();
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
  expect(busca.getByRole('button', { name: 'Buscar destinos' })).toBeDefined();
});

it.each([390, 1440])('conserva Casos como área global da Ficha a %s px', (largura) => {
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
  const carteira = within(nav).getByRole('link', { name: 'Casos' });
  expect(carteira.getAttribute('aria-current')).toBe('page');
  expect(nav.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
  const mais = within(nav).queryByRole('button', { name: 'Mais' });
  if (mais) {
    expect(mais.hasAttribute('data-ativo')).toBe(false);
    fireEvent.click(mais);
  }
  // A seção do caso fica nas abas da Ficha, não na lateral nem na gaveta (item 34, problema 8).
  const local = mais ? screen.getByRole('dialog', { name: 'Mais' }) : nav;
  expect(within(local).queryByRole('link', { name: 'Diário' })).toBeNull();
  atualizar({ rota: '#carteira', pessoa: '', caso: null });
  expect(carteira.getAttribute('aria-current')).toBe('page');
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
  expect(mais.getByRole('link', { name: 'Escolher pessoa acompanhada' }).getAttribute('href')).toBe(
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
  const link = screen.getByRole('link', { name: 'Casos' });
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
    'Fechar o mês',
    'Cobranças do mês',
    'Extrato da família',
    'Valor por turno',
    'Despesas do caso',
    'Apuração',
    'Notas fiscais',
  ]);
  expect(
    within(lateral).getByRole('link', { name: 'Despesas do caso' }).getAttribute('aria-current'),
  ).toBe('page');
  for (const nome of ['Seu dia', 'Casos', 'Administração', 'Ver pendências'])
    expect(screen.queryByRole('link', { name: nome })).toBeNull();
  fireEvent.click(within(lateral).getByRole('link', { name: 'Apuração' }), { button: 0 });
  expect(aoNavegar).toHaveBeenCalledWith('#administracao/financeiro/apuracao');
  window.history.replaceState(null, '', '#');
});

it('no celular, a barra do Financeiro leva seis destinos e "Mais" acende em Valor por turno', () => {
  // FR-126: com "Fechar o mês", sete destinos mais "Mais" quebravam os rótulos a 390 px.
  window.history.replaceState(null, '', '#administracao/financeiro/valores');
  montar({
    financeiro: true,
    home: false,
    destino: 'administracao',
    atalhosCaso: [],
    perfil: 'Financeiro',
    entradaAdministracao: '#administracao/financeiro',
  });
  const barra = within(screen.getByRole('navigation', { name: 'Área de trabalho' }));
  expect(barra.getAllByRole('link').map((link) => link.textContent)).toEqual([
    'Fechar',
    'Mês',
    'Família',
    'Gastos',
    'Apurar',
    'Notas',
  ]);
  expect(barra.getByRole('button', { name: 'Mais' }).hasAttribute('data-ativo')).toBe(true);
  window.history.replaceState(null, '', '#');
});
