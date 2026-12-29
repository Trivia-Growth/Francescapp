// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createRef, type ReactElement } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { criarErroPublicoSemCampos } from '../packages/contracts/src/erros.ts';
import type { FotoPerfil } from '../packages/contracts/src/foto-perfil.ts';
import { ClienteFFCM, ligarRenovacaoSessao } from './api.js';
import { resolverEntradaFamiliar } from './casca-react.js';
import { DialogoFotoPerfil, SessaoFotoPerfil } from './foto-perfil.js';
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
  sessionStorage.clear();
  ligarRenovacaoSessao(false);
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each(['editor', 'renovação', 'Equipe', 'Cadastro'] as const)(
  'revoga a URL e retira o avatar ao receber 401 definitivo de %s antes da rechecagem do cabeçalho',
  async (origem) => {
    vi.useFakeTimers();
    const { revogar } = urlsDoAvatar();
    ligarRenovacaoSessao(origem === 'renovação');
    sessionStorage.setItem('modo-acesso', 'google');
    sessionStorage.setItem('fluxo-google', 'AAAAAAAAAAAAAAAAAAAAAA');
    const envelope = (dados: unknown) => Response.json({ dados, request_id: id });
    const negada = () =>
      Response.json(criarErroPublicoSemCampos('nao_autenticado', id), { status: 401 });
    let leituras = 0;
    let sessaoConfirmadaNovamente = false;
    const buscar = vi.fn(async (url: URL) => {
      if (url.pathname === '/api/sessao') {
        return envelope({
          session_id: outroId,
          usuario: { id, perfil: 'administrador', ativo: true, versao: 1 },
          capacidades: [],
        });
      }
      if (url.pathname === '/api/auth/renovar') return negada();
      if (++leituras === 1 || sessaoConfirmadaNovamente) {
        expect(url.pathname).toBe('/api/perfil/foto');
        return envelope({ foto: fotoAzul, revisao: id });
      }
      const rotaEditor =
        origem === 'Equipe'
          ? `/api/admin/concessoes-equipe/${outroId}/foto`
          : origem === 'Cadastro'
            ? `/api/pacientes/${outroId}/foto-identificacao`
            : '/api/perfil/foto';
      expect(url.pathname).toBe(rotaEditor);
      if (origem === 'Equipe' && leituras === 2) {
        return Response.json(criarErroPublicoSemCampos('sem_permissao', id), { status: 403 });
      }
      return negada();
    });
    vi.stubGlobal('fetch', buscar);
    const api = new ClienteFFCM();
    await api.consultarSessao();
    const fotoConta = {
      identidade: `${id}:${outroId}`,
      servico: api.servicoFotoPerfil({ escopo: 'propria' }),
    };
    const { atualizar } = montar({ fotoConta }, 1440);
    await act(async () => {});
    const resumo = resumoConta();
    expect(resumo.querySelector('img')?.getAttribute('src')).toBe('blob:ficticio-1');

    if (origem === 'editor') {
      await act(async () =>
        fireEvent.click(screen.getByText('Minha foto', { selector: 'button' })),
      );
      expect(screen.getByRole('dialog', { name: 'Minha foto' })).toBeDefined();
    } else if (origem === 'renovação') {
      await act(() => vi.advanceTimersByTimeAsync(15_000));
    } else {
      const escopo = origem === 'Equipe' ? 'equipe' : 'paciente';
      await act(async () =>
        atualizar(
          {},
          <DialogoFotoPerfil
            titulo={`Foto em ${origem}`}
            aviso="Foto fictícia"
            servico={api.servicoFotoPerfil({ escopo, id: outroId })}
            aoFechar={() => {}}
          />,
        ),
      );
      expect(screen.getByRole('dialog', { name: `Foto em ${origem}` })).toBeDefined();
      if (origem === 'Equipe') {
        expect(resumo.querySelector('img')?.getAttribute('src')).toBe('blob:ficticio-1');
        expect(revogar).not.toHaveBeenCalled();
        await act(async () =>
          fireEvent.click(screen.getByRole('button', { name: 'Atualizar foto' })),
        );
      }
    }
    const chamadasAteRecusa = origem === 'Equipe' ? 4 : 3;
    expect(buscar).toHaveBeenCalledTimes(chamadasAteRecusa);
    expect(resumo.querySelector('img')).toBeNull();
    expect(revogar).toHaveBeenCalledWith('blob:ficticio-1');

    if (origem === 'editor') {
      for (const largura of [390, 1440]) {
        vi.stubGlobal('innerWidth', largura);
        await act(async () => window.dispatchEvent(new Event('resize')));
        if (largura === 390) expect(resumo.isConnected).toBe(false);
      }
      expect(resumoConta()).not.toBe(resumo);
      expect(resumoConta().querySelector('img')).toBeNull();
      expect(buscar).toHaveBeenCalledTimes(3);
    }

    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(buscar).toHaveBeenCalledTimes(chamadasAteRecusa);
    if (origem === 'editor') {
      sessaoConfirmadaNovamente = true;
      await act(() => api.consultarSessao());
      expect(buscar).toHaveBeenCalledTimes(chamadasAteRecusa + 2);
      expect(resumoConta().querySelector('img')?.getAttribute('src')).toBe('blob:ficticio-2');
    }
  },
);

// Miniaturas WebP sintéticas de 8 × 8 pixels, geradas a partir de duas cores sólidas.
const fotoAzul = 'UklGRjAAAABXRUJQVlA4ICQAAABQAQCdASoIAAgAAUAmJQBOgC6gAP7tBywJK1Zunzh3Z52RgAA=';
const fotoDourada =
  'UklGRjYAAABXRUJQVlA4ICoAAACwAQCdASoIAAgAAUAmJaACdLoABdQAAP7Iv//FodaHWho6/ma2Nnj8AAA=';

function urlsDoAvatar() {
  let total = 0;
  const criar = vi.fn((_blob: Blob) => `blob:ficticio-${++total}`);
  const revogar = vi.fn((_url: string) => {});
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = criar;
      static revokeObjectURL = revogar;
    },
  );
  return { criar, revogar };
}

function resumoConta() {
  return screen.getByLabelText('Conta', { selector: 'summary' });
}

it('[TESTE] preserva a recusa mais recente do avatar com confirmações sobrepostas', async () => {
  const { criar, revogar } = urlsDoAvatar();
  sessionStorage.setItem('modo-acesso', 'google');
  sessionStorage.setItem('fluxo-google', 'AAAAAAAAAAAAAAAAAAAAAA');
  const envelope = (dados: unknown) => Response.json({ dados, request_id: id });
  const sessao = () =>
    envelope({
      session_id: outroId,
      usuario: { id, perfil: 'administrador', ativo: true, versao: 1 },
      capacidades: [],
    });
  const negada = () =>
    Response.json(criarErroPublicoSemCampos('nao_autenticado', id), { status: 401 });
  const confirmacaoAtrasada = Promise.withResolvers<Response>();
  const confirmacaoRapida = Promise.withResolvers<Response>();
  const gravacaoAtrasada = Promise.withResolvers<Response>();
  const consultar = vi
    .fn(async () => sessao())
    .mockImplementationOnce(async () => sessao())
    .mockImplementationOnce(() => confirmacaoAtrasada.promise)
    .mockImplementationOnce(() => confirmacaoRapida.promise);
  const buscarAvatar = vi
    .fn(async () => envelope({ foto: fotoAzul, revisao: id }))
    .mockImplementationOnce(async () => envelope({ foto: fotoAzul, revisao: id }))
    .mockImplementationOnce(async () => negada());
  const buscar = vi.fn(async (url: URL, init: RequestInit) => {
    if (url.pathname === '/api/sessao') return consultar();
    if (url.pathname === `/api/admin/concessoes-equipe/${outroId}/foto`) return negada();
    expect(url.pathname).toBe('/api/perfil/foto');
    return init.method === 'GET' ? buscarAvatar() : gravacaoAtrasada.promise;
  });
  vi.stubGlobal('fetch', buscar);
  const api = new ClienteFFCM();
  await api.consultarSessao();
  const servico = api.servicoFotoPerfil({ escopo: 'propria' });
  montar({ fotoConta: { identidade: `${id}:${outroId}`, servico } }, 1440);
  await act(async () => {});
  expect(resumoConta().querySelector('img')?.getAttribute('src')).toBe('blob:ficticio-1');

  const sinal = new AbortController().signal;
  const gravacao = servico
    .gravar({ foto: fotoDourada, operacao_id: outroId, revisao_esperada: id }, sinal)
    .catch((erro: unknown) => erro);
  const equipe = api.servicoFotoPerfil({ escopo: 'equipe', id: outroId });
  await act(async () => {
    await expect(equipe.ler(sinal)).rejects.toMatchObject({ status: 401 });
  });
  expect(revogar).toHaveBeenCalledExactlyOnceWith('blob:ficticio-1');

  const atrasada = api.consultarSessao();
  const rapida = api.consultarSessao();
  await act(async () => {
    confirmacaoRapida.resolve(sessao());
    await rapida;
  });
  expect(buscarAvatar).toHaveBeenCalledTimes(2); // A releitura recebe a segunda recusa.
  await act(async () => {
    confirmacaoAtrasada.resolve(sessao());
    await atrasada;
  });
  expect(resumoConta().querySelector('svg')).not.toBeNull();
  expect(resumoConta().querySelector('img')).toBeNull();
  expect(criar).toHaveBeenCalledTimes(1);
  expect(buscarAvatar).toHaveBeenCalledTimes(2);
  expect(buscar.mock.calls.filter(([, init]) => init.method === 'GET')).toHaveLength(6);

  await act(() => api.consultarSessao());
  expect(buscarAvatar).toHaveBeenCalledTimes(3);
  expect(resumoConta().querySelector('img')?.getAttribute('src')).toBe('blob:ficticio-2');

  await act(async () => {
    gravacaoAtrasada.resolve(envelope({ foto: fotoDourada, revisao: outroId }));
    expect(await gravacao).toMatchObject({ status: 401 });
  });
  expect(buscarAvatar).toHaveBeenCalledTimes(3);
  expect(buscar.mock.calls.filter(([, init]) => init.method === 'GET')).toHaveLength(8);
});

it('atualiza o avatar por GET próprio ao salvar, trocar ou remover a foto da conta', async () => {
  const { criar, revogar } = urlsDoAvatar();
  const sessao = {
    session_id: outroId,
    usuario: { id, perfil: 'administrador', ativo: true, versao: 1 },
    capacidades: [],
  };
  const envelope = (dados: unknown) => Response.json({ dados, request_id: id });
  let propria: FotoPerfil = { foto: null, revisao: null };
  const buscar = vi.fn(async (url: URL, init: RequestInit) => {
    if (url.pathname === '/api/sessao') return envelope(sessao);
    expect(new Headers(init.headers).get('x-sessao')).toBe(sessao.session_id);
    if (init.method === 'GET') {
      expect(url.pathname).toBe('/api/perfil/foto');
      return envelope(propria);
    }
    const comando = JSON.parse(String(init.body));
    const foto = { foto: comando.foto, revisao: comando.operacao_id };
    if (url.pathname === '/api/perfil/foto' || url.pathname.endsWith(`/${id}/foto`)) propria = foto;
    return envelope(foto);
  });
  vi.stubGlobal('fetch', buscar);
  sessionStorage.setItem('modo-acesso', 'google');
  sessionStorage.setItem('fluxo-google', 'AAAAAAAAAAAAAAAAAAAAAA');
  const api = new ClienteFFCM();
  await api.consultarSessao();
  const servico = api.servicoFotoPerfil({ escopo: 'propria' });
  const equipe = api.servicoFotoPerfil({ escopo: 'equipe', id });
  const outraConta = api.servicoFotoPerfil({ escopo: 'equipe', id: outroId });
  const identidade = `${id}:${outroId}`;
  const { atualizar } = montar({ fotoConta: { identidade, servico } }, 1440);
  const sinal = new AbortController().signal;

  expect(resumoConta().querySelector('svg')).not.toBeNull();
  expect(resumoConta().querySelector('img')).toBeNull();
  expect(buscar).toHaveBeenCalledTimes(2);

  await act(() =>
    servico.gravar({ foto: fotoAzul, operacao_id: id, revisao_esperada: null }, sinal),
  );
  expect(resumoConta().querySelector('img')?.getAttribute('src')).toBe('blob:ficticio-1');

  const resumo = resumoConta();
  const imagem = resumo.querySelector('img');
  resumo.focus();
  // Aplicar a mesma sessão cria outro serviço no fluxo normal da casca.
  atualizar({ fotoConta: { identidade, servico: api.servicoFotoPerfil({ escopo: 'propria' }) } });
  expect(resumoConta()).toBe(resumo);
  expect(document.activeElement).toBe(resumo);
  expect(resumoConta().querySelector('img')).toBe(imagem);
  expect(buscar).toHaveBeenCalledTimes(4);

  await act(() =>
    outraConta.gravar({ foto: fotoDourada, operacao_id: id, revisao_esperada: null }, sinal),
  );
  expect(buscar).toHaveBeenCalledTimes(5);
  expect(resumoConta().querySelector('img')?.getAttribute('src')).toBe('blob:ficticio-1');
  expect(criar).toHaveBeenCalledTimes(1);

  await act(() =>
    equipe.gravar({ foto: fotoDourada, operacao_id: outroId, revisao_esperada: id }, sinal),
  );
  expect(resumoConta().querySelector('img')?.getAttribute('src')).toBe('blob:ficticio-2');
  expect(revogar).toHaveBeenCalledWith('blob:ficticio-1');

  await act(() =>
    servico.gravar({ foto: null, operacao_id: id, revisao_esperada: outroId }, sinal),
  );
  expect(resumoConta().querySelector('img')).toBeNull();
  expect(revogar).toHaveBeenCalledWith('blob:ficticio-2');
  expect(resumoConta().querySelector('svg')).not.toBeNull();
});

it('aborta a leitura da conta anterior e descarta uma resposta tardia mesmo quando ela ignora o aborto', async () => {
  const { criar, revogar } = urlsDoAvatar();
  const atraso = Promise.withResolvers<FotoPerfil>();
  const antigo = vi.fn((_sinal: AbortSignal) => atraso.promise);
  const gravar = vi.fn();
  const aoAlterarFotoPropria = () => () => {};
  const { atualizar } = montar(
    { fotoConta: { identidade: id, servico: { ler: antigo, gravar, aoAlterarFotoPropria } } },
    1440,
  );
  const ler = vi.fn(async () => ({ foto: fotoDourada, revisao: outroId }));
  atualizar({ fotoConta: { identidade: outroId, servico: { ler, gravar, aoAlterarFotoPropria } } });
  await waitFor(() =>
    expect(resumoConta().querySelector('img')?.getAttribute('src')).toBe('blob:ficticio-1'),
  );
  expect(antigo.mock.calls[0]?.[0].aborted).toBe(true);
  await act(() => atraso.resolve({ foto: fotoAzul, revisao: id }));
  expect(criar).toHaveBeenCalledTimes(1);
  expect(resumoConta().querySelector('img')?.getAttribute('src')).toBe('blob:ficticio-1');

  atualizar({
    fotoConta: {
      identidade: `${id}:nova-sessao`,
      servico: { ler, gravar, aoAlterarFotoPropria },
    },
  });
  expect(resumoConta().querySelector('img')).toBeNull();
  expect(revogar).toHaveBeenCalledWith('blob:ficticio-1');
  await waitFor(() =>
    expect(resumoConta().querySelector('img')?.getAttribute('src')).toBe('blob:ficticio-2'),
  );

  atualizar({ visivel: false });
  expect(screen.queryByLabelText('Conta', { selector: 'summary' })).toBeNull();
  expect(revogar).toHaveBeenCalledWith('blob:ficticio-2');
});

it('mantém o ícone após erro de imagem ou recusa na rechecagem e libera a URL', async () => {
  vi.useFakeTimers();
  const { revogar } = urlsDoAvatar();
  const ler = vi.fn(
    async (_sinal: AbortSignal): Promise<FotoPerfil> => ({ foto: fotoAzul, revisao: id }),
  );
  const servico = { ler, gravar: vi.fn(), aoAlterarFotoPropria: () => () => {} };
  montar({ fotoConta: { identidade: id, servico } }, 1440);
  await act(async () => {});
  fireEvent.error(within(resumoConta()).getByAltText(''));
  expect(resumoConta().querySelector('img')).toBeNull();
  expect(resumoConta().querySelector('svg')).not.toBeNull();
  expect(revogar).toHaveBeenCalledWith('blob:ficticio-1');

  await act(() => vi.advanceTimersByTimeAsync(60_000));
  expect(resumoConta().querySelector('img')).not.toBeNull();

  const rechecagem = Promise.withResolvers<FotoPerfil>();
  ler.mockReturnValueOnce(rechecagem.promise);
  await act(() => vi.advanceTimersByTimeAsync(60_000));
  expect(ler).toHaveBeenCalledTimes(3);
  expect(revogar).toHaveBeenCalledWith('blob:ficticio-2');
  expect(resumoConta().querySelector('img')).toBeNull();
  await act(() => rechecagem.reject(new Error('Acesso revogado')));
  expect(resumoConta().querySelector('img')).toBeNull();
});

it('não consulta foto na entrada anônima nem na navegação da família', () => {
  const ler = vi.fn();
  const fotoConta = {
    identidade: id,
    servico: { ler, gravar: vi.fn(), aoAlterarFotoPropria: () => () => {} },
  };
  const { atualizar } = montar({ visivel: false, fotoConta }, 1440);
  expect(screen.queryByLabelText('Conta', { selector: 'summary' })).toBeNull();
  atualizar({ visivel: true, familia: true });
  expect(resumoConta().querySelector('img')).toBeNull();
  expect(ler).not.toHaveBeenCalled();
});

it('não revalida na aba oculta e só relê quando a casca volta com sessão confirmada', async () => {
  vi.useFakeTimers();
  const { revogar } = urlsDoAvatar();
  const oculto = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  const ler = vi.fn(async () => ({ foto: fotoAzul, revisao: id }));
  const fotoConta = {
    identidade: id,
    servico: { ler, gravar: vi.fn(), aoAlterarFotoPropria: () => () => {} },
  };
  const { atualizar } = montar({ fotoConta }, 1440);
  await act(async () => {});
  expect(resumoConta().querySelector('img')).not.toBeNull();

  oculto.mockReturnValue(true);
  await act(() => vi.advanceTimersByTimeAsync(60_000));
  expect(ler).toHaveBeenCalledTimes(1);
  expect(revogar).toHaveBeenCalledWith('blob:ficticio-1');
  atualizar({ visivel: false });

  oculto.mockReturnValue(false);
  await act(() => vi.advanceTimersByTimeAsync(60_000));
  expect(ler).toHaveBeenCalledTimes(1);
  atualizar({ visivel: true });
  await act(async () => {});
  expect(ler).toHaveBeenCalledTimes(2);
  expect(resumoConta().querySelector('img')?.getAttribute('src')).toBe('blob:ficticio-2');
});

function montar(estado: Partial<EstadoNavegacao>, largura = 390, buscarGlobal?: BuscarGlobal) {
  vi.stubGlobal('innerWidth', largura);
  const barra = document.body.appendChild(document.createElement('div'));
  const lateral = document.body.appendChild(document.createElement('div'));
  const aoNavegar = vi.fn<(hash: string) => void>();
  const comando = createRef<ComandoGaveta>();
  const renderizar = (mudanca: Partial<EstadoNavegacao>, editor?: ReactElement) => {
    const atual: EstadoNavegacao = {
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
    };
    return (
      <SessaoFotoPerfil value={atual.visivel ? atual.fotoConta?.identidade : undefined}>
        {editor}
        <NavegacaoCasca
          barra={barra}
          lateral={lateral}
          estado={atual}
          comando={comando}
          aoNavegar={aoNavegar}
          aoSair={() => {}}
          aoCadastrar={() => {}}
          aoAbrirAgenda={() => {}}
          {...(buscarGlobal ? { buscarGlobal } : {})}
        />
      </SessaoFotoPerfil>
    );
  };
  const vista = render(renderizar({}));
  return {
    aoNavegar,
    atualizar: (mudanca: Partial<EstadoNavegacao>, editor?: ReactElement) =>
      vista.rerender(renderizar(mudanca, editor)),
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

  atualizar({
    pessoa: 'Pessoa fictícia',
    caso: {
      id,
      secao: 'visao',
      secoes: ['visao', 'anamnese', 'diario', 'cadastro', 'exportacao', 'equipe', 'preferencias'],
    },
  });
  const nesteCaso = within(within(nav).getByRole('list', { name: 'Neste caso' }));
  expect(nesteCaso.getByRole('link', { name: 'Visão do caso' }).getAttribute('aria-current')).toBe(
    'location',
  );
  expect(nesteCaso.getByRole('link', { name: 'Anamnese' }).getAttribute('href')).toBe(
    `#paciente/${id}/anamnese`,
  );
  const ajustes = within(within(nav).getByRole('list', { name: 'Pessoas e ajustes' }));
  expect(ajustes.getByRole('link', { name: 'Preferências do caso' })).toBeTruthy();
  expect(ajustes.queryByRole('link', { name: 'Acesso da família' })).toBeNull();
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
  // A seção atual é um local dentro da área global Casos.
  const local = mais ? screen.getByRole('dialog', { name: 'Mais' }) : nav;
  expect(within(local).getByRole('link', { name: 'Diário' }).getAttribute('aria-current')).toBe(
    'location',
  );
  atualizar({ rota: '#carteira', pessoa: '', caso: null });
  expect(within(local).queryByRole('link', { name: 'Diário' })).toBeNull();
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

it('oferece os recortes da coordenação e mostra só um destino ativo', () => {
  const { aoNavegar, atualizar } = montar(
    { coordenacao: true, administracao: false, rota: '#carteira/revisoes' },
    1366,
  );
  const nav = screen.getByRole('navigation', { name: 'Navegação principal' });
  const abrir = (name: string) => within(nav).getByRole('link', { name });
  expect(abrir('Revisões vencidas').getAttribute('aria-current')).toBe('page');
  expect(nav.querySelectorAll('[aria-current]')).toHaveLength(1);
  fireEvent.click(abrir('Pendências abertas'), { button: 0 });
  expect(aoNavegar).toHaveBeenCalledWith('#carteira/pendencias');
  atualizar({ familia: true });
  expect(within(nav).queryByText('Revisões vencidas')).toBeNull();
  atualizar({ financeiro: true });
  expect(within(nav).queryByText('Pendências abertas')).toBeNull();
});

it('localiza a Anamnese só enquanto a ficha autorizada oferece a seção', () => {
  const { atualizar } = montar(
    { pessoa: 'Pessoa fictícia', caso: { id, secao: 'visao', secoes: ['visao', 'anamnese'] } },
    1440,
  );
  const busca = within(screen.getByRole('banner'));
  fireEvent.change(busca.getByRole('searchbox', { name: 'Buscar destinos' }), {
    target: { value: 'anam' },
  });
  expect(busca.getByRole('link', { name: 'Anamnese' }).getAttribute('href')).toBe(
    `#paciente/${id}/anamnese`,
  );
  atualizar({ pessoa: '', caso: null });
  expect(busca.queryByRole('link', { name: 'Anamnese' })).toBeNull();
});

it('fecha o rascunho de ajuste ao trocar de caso sem mudar a seção', () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-29T12:00:00Z'));
  const { atualizar } = montar(
    { contaAnotacoes: 'teste-apresentacao', caso: { id, secao: 'visao', secoes: ['visao'] } },
    1440,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Anotar ajuste' }));
  fireEvent.change(screen.getByRole('textbox', { name: /O que precisa/ }), {
    target: { value: 'Rever botão' },
  });
  atualizar({ caso: { id: outroId, secao: 'visao', secoes: ['visao'] } });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(JSON.stringify(localStorage)).not.toContain(id);
  fireEvent.click(screen.getByRole('button', { name: 'Anotar ajuste' }));
  expect(
    (screen.getByRole('textbox', { name: /O que precisa/ }) as HTMLTextAreaElement).value,
  ).toBe('');
});
