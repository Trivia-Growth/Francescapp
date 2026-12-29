// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { fireEvent, within } from '@testing-library/dom';
import { afterEach, expect, it, vi } from 'vitest';
import { criarErroPublico } from '../packages/contracts/src/comum.js';
import {
  areaContatoCoordenacao,
  modeloContatoCoordenacao,
} from '../packages/contracts/src/contato-coordenacao.js';
import { envelope, id } from './fixtures/comum.js';
import { sessaoAdministrador } from './fixtures/sessao.js';
import { montarCascaParaTeste } from './teste-casca.js';

const caso = {
  id: id(11, 1),
  nome: '[TESTE] Caso anterior',
  nome_preferencia: null,
  versao: 1,
};
const vinculoCaso = `/api/pacientes/${caso.id}/vinculo`;
const pendenciasCaso = `/api/pacientes/${caso.id}/pendencias`;
const sessao = { ...sessaoAdministrador, capacidades: [] };
const carteira = { itens: [caso], proximo_cursor: null };
const elemento = (nome: string) => document.getElementById(nome);
const pacientes = () => elemento('patients-view');
const navegacao = () => elemento('session-actions');
const login = () => elemento('login-view');

afterEach(() => {
  Reflect.deleteProperty(document, 'hidden');
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
  window.history.replaceState(null, '', '/');
});

function preparar(
  responder?: (
    caminho: string,
    consulta: number,
    init?: RequestInit,
  ) => Response | Promise<Response> | undefined,
) {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'google');
  sessionStorage.setItem('sessao-google', sessao.session_id);
  sessionStorage.setItem('fluxo-google', 'AAAAAAAAAAAAAAAAAAAAAA');
  vi.stubGlobal('innerWidth', 1440);
  vi.stubGlobal('matchMedia', (media: string) => ({
    media,
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  const consultas = new Map<string, number>();
  vi.stubGlobal('fetch', async (url: URL | string, init?: RequestInit) => {
    const caminho = new URL(url, location.origin).pathname;
    const numero = (consultas.get(caminho) ?? 0) + 1;
    consultas.set(caminho, numero);
    const resposta = responder?.(caminho, numero, init);
    if (resposta) return resposta;
    if (caminho === '/api/sessao') return Response.json(envelope(sessao));
    if (caminho === '/api/pacientes') return Response.json(envelope(carteira));
    if (caminho === '/api/financeiro/audiencia')
      return Response.json(envelope({ permitida: false }));
    if (caminho === vinculoCaso) return Response.json(envelope({ paciente_id: caso.id }));
    if (caminho === pendenciasCaso)
      return Response.json(
        envelope({
          paciente_id: caso.id,
          estado: 'em_dia',
          acordo: null,
          ultima_atualizacao_em: null,
          pendencias: [],
          perfil_escrita_acordo: false,
        }),
      );
    return new Response(null, { status: 404 });
  });

  return consultas;
}

function mudarVisibilidade(oculta: boolean): void {
  Object.defineProperty(document, 'hidden', { configurable: true, value: oculta });
  document.dispatchEvent(new Event('visibilitychange'));
}

function voltarParaAba(pausaMs = 0): void {
  mudarVisibilidade(true);
  const agora = Date.now;
  const relogio = vi.spyOn(Date, 'now').mockImplementation(() => agora() + pausaMs);
  try {
    mudarVisibilidade(false);
  } finally {
    relogio.mockRestore();
  }
}

async function abrirCarteira(): Promise<void> {
  await montarCascaParaTeste('#carteira');
  await vi.waitFor(() => expect(pacientes()?.textContent).toContain('Caso anterior'));
}

it('mantém a tela quando só a janela recebe foco', async () => {
  const consultas = preparar();
  await abrirCarteira();
  const linha = pacientes()?.querySelector(`[data-paciente-id="${caso.id}"]`);
  expect(linha).toBeTruthy();

  window.dispatchEvent(new Event('focus'));
  expect(pacientes()?.hidden).toBe(false);
  expect(pacientes()?.querySelector(`[data-paciente-id="${caso.id}"]`)).toBe(linha);
  expect(document.documentElement.hasAttribute('data-retomada')).toBe(false);
  expect(consultas.get('/api/sessao')).toBe(1);
}, 10_000);

it.each(['botão da ficha', 'histórico do navegador'] as const)(
  'volta da ficha a Casos pelo %s sem revalidar a sessão',
  async (origem) => {
    const consultas = preparar();
    await abrirCarteira();
    const barra = elemento('casca-barra');
    const linha = () =>
      pacientes()?.querySelector<HTMLButtonElement>(`button[data-paciente-id="${caso.id}"]`);
    expect(linha()).toBeTruthy();
    linha()?.focus();
    linha()?.click();
    await vi.waitFor(() => expect(elemento('ficha-view')?.hidden).toBe(false));
    const rotaFicha = window.location.hash;
    expect(rotaFicha).toContain(`#paciente/${caso.id}/`);

    if (origem === 'botão da ficha') elemento('ficha-voltar')?.click();
    else window.history.back();
    await vi.waitFor(() => expect(elemento('lista-view')?.hidden).toBe(false));
    await vi.waitFor(() => expect(linha()).toBeTruthy());
    expect(document.activeElement).toBe(linha());
    expect(window.location.hash).toBe('#carteira');
    expect(elemento('casca-barra')).toBe(barra);
    expect(document.documentElement.dataset.abertura).toBeUndefined();
    expect(document.documentElement.dataset.retomada).toBeUndefined();
    expect(login()?.hidden).toBe(true);
    expect(pacientes()?.hidden).toBe(false);
    expect(consultas.get('/api/sessao')).toBe(1);

    if (origem === 'histórico do navegador') {
      window.history.forward();
      await vi.waitFor(() => expect(elemento('ficha-view')?.hidden).toBe(false));
      expect(window.location.hash).toBe(rotaFicha);
      expect(consultas.get('/api/sessao')).toBe(1);
    }
  },
  10_000,
);

it('inicia um documento novo na rota Casos e espera uma sessão e um recorte válidos', async () => {
  const novaSessao = Promise.withResolvers<Response>();
  const novoRecorte = Promise.withResolvers<Response>();
  const consultas = preparar((caminho) => {
    if (caminho === '/api/sessao') return novaSessao.promise;
    if (caminho === '/api/pacientes') return novoRecorte.promise;
  });
  await montarCascaParaTeste('#carteira');
  await vi.waitFor(() => expect(consultas.get('/api/sessao')).toBe(1));
  expect(window.location.hash).toBe('#carteira');
  expect(document.documentElement.dataset.abertura).toMatch(/^sessao/);
  expect(document.documentElement.dataset.retomada).toBeUndefined();
  expect(login()?.hidden).toBe(true);
  expect(pacientes()?.hidden).toBe(true);
  expect(pacientes()?.textContent).not.toContain('Caso anterior');

  novaSessao.resolve(Response.json(envelope(sessao)));
  await vi.waitFor(() => expect(consultas.get('/api/pacientes')).toBe(1));
  expect(pacientes()?.textContent).not.toContain('Caso anterior');
  novoRecorte.resolve(Response.json(envelope(carteira)));
  await vi.waitFor(() => expect(pacientes()?.textContent).toContain('Caso anterior'));
  expect(pacientes()?.hidden).toBe(false);
  expect(window.location.hash).toBe('#carteira');
  expect(document.documentElement.dataset.abertura).toBeUndefined();
});

it('após 31 s, reexibe a ficha e restaura o foco somente com sessão e vínculo confirmados', async () => {
  const respostaSessao = Promise.withResolvers<Response>();
  const respostaVinculo = Promise.withResolvers<Response>();
  let retomando = false;
  const consultas = preparar((caminho) => {
    if (!retomando) return;
    if (caminho === '/api/sessao') return respostaSessao.promise;
    if (caminho === vinculoCaso) return respostaVinculo.promise;
  });
  await abrirCarteira();
  const abrir = pacientes()?.querySelector<HTMLButtonElement>(
    `button[data-paciente-id="${caso.id}"]`,
  );
  expect(abrir).toBeTruthy();
  abrir?.click();
  await vi.waitFor(() => expect(elemento('ficha-view')?.hidden).toBe(false));
  const rota = window.location.hash;
  const vinculosAntes = consultas.get(vinculoCaso) ?? 0;
  const voltarDaFicha = elemento('ficha-voltar');
  voltarDaFicha?.focus();
  expect(document.activeElement).toBe(voltarDaFicha);

  retomando = true;
  voltarParaAba(31_000);
  await vi.waitFor(() => expect(consultas.get('/api/sessao')).toBe(2));
  expect(document.documentElement.dataset.abertura).toBeUndefined();
  expect(document.documentElement.hasAttribute('data-retomada')).toBe(true);
  expect(elemento('revalidacao-status')?.textContent).toBe('Confirmando acesso…');
  expect(login()?.hidden).toBe(true);
  expect(pacientes()?.hidden).toBe(true);
  expect(navegacao()).toBeNull();
  expect(window.location.hash).toBe(rota);

  respostaSessao.resolve(Response.json(envelope(sessao)));
  await vi.waitFor(() => expect(consultas.get(vinculoCaso)).toBe(vinculosAntes + 1));
  expect(pacientes()?.hidden).toBe(true);
  expect(window.location.hash).toBe(rota);
  respostaVinculo.resolve(Response.json(envelope({ paciente_id: caso.id })));
  await vi.waitFor(() => expect(pacientes()?.hidden).toBe(false));
  expect(elemento('revalidacao-status')?.hidden).toBe(true);
  expect(navegacao()).not.toBeNull();
  expect(window.location.hash).toBe(rota);
  expect(document.activeElement).toBe(voltarDaFicha);

  const revogar = Promise.withResolvers<Response>();
  // Uma nova espera de sessão dá tempo de trocar apenas a resposta de vínculo.
  const outraConsulta = Promise.withResolvers<Response>();
  const fetchAnterior = globalThis.fetch;
  vi.stubGlobal('fetch', async (url: URL | string, init?: RequestInit) => {
    const caminho = new URL(url, location.origin).pathname;
    if (caminho === '/api/sessao') return outraConsulta.promise;
    if (caminho === vinculoCaso) return revogar.promise;
    return fetchAnterior(url, init);
  });
  voltarParaAba();
  expect(pacientes()?.hidden).toBe(true);
  outraConsulta.resolve(Response.json(envelope(sessao)));
  revogar.resolve(Response.json(criarErroPublico('sem_permissao', caso.id), { status: 403 }));
  await vi.waitFor(() => expect(window.location.hash).toBe('#carteira'));
  expect(elemento('ficha-view')?.textContent).not.toContain('Caso anterior');
  expect(login()?.hidden).toBe(true);
});

it('Voltar de uma ficha com autorização inconclusiva consulta a Carteira sem mostrar o caso retido', async () => {
  const novaCarteira = Promise.withResolvers<Response>();
  const consultas = preparar((caminho, consulta) => {
    if (caminho === '/api/pacientes' && consulta > 1) return novaCarteira.promise;
    if (caminho === pendenciasCaso && consulta > 1) return new Response(null, { status: 503 });
  });
  await abrirCarteira();
  pacientes()?.querySelector<HTMLButtonElement>(`button[data-paciente-id="${caso.id}"]`)?.click();
  await vi.waitFor(() => expect(elemento('ficha-view')?.hidden).toBe(false));
  elemento('ficha-aba-pendencias')?.click();
  await vi.waitFor(() => expect(consultas.get(pendenciasCaso)).toBe(1));

  voltarParaAba();
  const voltar = document.querySelector<HTMLButtonElement>(
    '#revalidacao-status + div button:last-child',
  );
  await vi.waitFor(() => expect(voltar?.parentElement?.hidden).toBe(false));
  expect(pacientes()?.hidden).toBe(true);
  voltar?.click();
  await vi.waitFor(() => expect(consultas.get('/api/pacientes')).toBe(2));
  expect(login()?.hidden).toBe(true);
  expect(pacientes()?.textContent).not.toContain('Caso anterior');
  novaCarteira.resolve(Response.json(envelope({ itens: [], proximo_cursor: null })));
  await vi.waitFor(() => expect(elemento('list-empty')?.hidden).toBe(false));
  expect(pacientes()?.textContent).not.toContain('Caso anterior');
});

it('cancela um diálogo de decisão fora da área protegida quando a aba é ocultada', async () => {
  const resposta = Promise.withResolvers<Response>();
  preparar((caminho, consulta) =>
    caminho === '/api/sessao' && consulta > 1 ? resposta.promise : undefined,
  );
  await abrirCarteira();
  const { confirmar } = await import('./confirmacao.js');
  const decisao = confirmar({
    titulo: '[TESTE] Confirmar operação sobre o caso?',
    acao: 'Confirmar',
  });
  const dialogo = await within(document.body).findByRole('dialog', { name: /Confirmar operação/ });
  expect(pacientes()?.contains(dialogo)).toBe(false);
  voltarParaAba();
  expect(dialogo.isConnected).toBe(false);
  await expect(decisao).resolves.toBe(false);
  resposta.resolve(new Response(null, { status: 401 }));
  await vi.waitFor(() => expect(login()?.hidden).toBe(false));
});

it('retira o diálogo de gestão de casos antes de aguardar uma sessão nova', async () => {
  const novaSessao = Promise.withResolvers<Response>();
  preparar((caminho, consulta) => {
    if (caminho === '/api/sessao') {
      if (consulta > 1) return novaSessao.promise;
      return Response.json(
        envelope({
          ...sessao,
          usuario: { ...sessao.usuario, perfil: 'profissional', funcao: 'case_manager' },
        }),
      );
    }
    if (caminho === '/api/meus-casos')
      return Response.json(
        envelope({
          motivos_disponiveis: true,
          revisao_disponivel: true,
          casos: [
            { paciente_id: caso.id, paciente_nome: caso.nome, papel: 'titular', motivos: [] },
          ],
        }),
      );
  });
  await montarCascaParaTeste();
  const home = elemento('home-view');
  expect(home).not.toBeNull();
  fireEvent.click(
    await within(home as HTMLElement).findByRole('button', { name: 'Dar acesso a alguém' }),
  );
  const dialogo = await within(document.body).findByRole('dialog', { name: 'Dar acesso a alguém' });
  expect(pacientes()?.contains(dialogo)).toBe(false);

  voltarParaAba();
  expect(dialogo.isConnected).toBe(false);
  expect(pacientes()?.hidden).toBe(true);
  novaSessao.resolve(new Response(null, { status: 401 }));
  await vi.waitFor(() => expect(login()?.hidden).toBe(false));
  expect(within(document.body).queryByRole('dialog', { name: 'Dar acesso a alguém' })).toBeNull();
});

it('bloqueia o portal de Contato de coordenação enquanto confirma o acesso', async () => {
  const resposta = Promise.withResolvers<Response>();
  preparar((caminho, consulta) => {
    if (caminho === '/api/sessao' && consulta > 1) return resposta.promise;
    if (caminho === `/api/pacientes/${caso.id}/diario`) return Response.json(envelope([]));
  });
  await abrirCarteira();
  window.history.pushState(null, '', `#paciente/${caso.id}/diario`);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  const corpo = within(document.body);
  fireEvent.click(
    await corpo.findByRole('button', { name: 'Registrar contato' }, { timeout: 4_000 }),
  );
  const contato = await corpo.findByRole('dialog', { name: 'Contato de coordenação' });
  expect(pacientes()?.contains(contato)).toBe(false);

  voltarParaAba();
  expect(pacientes()?.hidden).toBe(true);
  expect(contato.isConnected).toBe(false);
  expect(corpo.queryByRole('dialog', { name: 'Contato de coordenação' })).toBeNull();
  resposta.resolve(new Response(null, { status: 401 }));
  await vi.waitFor(() => expect(login()?.hidden).toBe(false));
  expect(corpo.queryByRole('dialog', { name: 'Contato de coordenação' })).toBeNull();
});

it.each(['envio inconclusivo', 'envio confirmado', 'vínculo revogado'] as const)(
  'concilia o Contato do Registro rápido depois de revalidar o vínculo (%s)',
  async (cenario) => {
    const novaSessao = Promise.withResolvers<Response>();
    const novoVinculo = Promise.withResolvers<Response>();
    const resposta = Promise.withResolvers<Response>();
    const perfil = { ...sessao, usuario: { ...sessao.usuario, perfil: 'profissional' } };
    const recibo = () =>
      Response.json(envelope({ diario_registro_id: id(20, 2), tarefa_id: null }));
    const envios: {
      sinal?: AbortSignal | null;
      chave: string | null;
      corpo: BodyInit | null | undefined;
    }[] = [];
    const consultas = preparar((caminho, consulta, init) => {
      if (caminho === '/api/sessao')
        return consulta === 1 ? Response.json(envelope(perfil)) : novaSessao.promise;
      if (caminho === '/api/diario/disponibilidade')
        return Response.json(
          envelope({
            disponivel: true,
            areas: [areaContatoCoordenacao],
            modelos: [
              {
                tipo: modeloContatoCoordenacao,
                area: areaContatoCoordenacao,
                orientacao: 'Coordenação',
              },
            ],
          }),
        );
      if (caminho === vinculoCaso) return novoVinculo.promise;
      if (caminho === `/api/contatos-coordenacao/${caso.id}`) {
        envios.push({
          sinal: init?.signal ?? null,
          chave: new Headers(init?.headers).get('x-chave-idempotencia'),
          corpo: init?.body,
        });
        return consulta === 1 ? resposta.promise : recibo();
      }
    });
    await montarCascaParaTeste();
    const corpo = within(document.body);
    fireEvent.click(
      await corpo.findByRole('button', { name: 'Registrar atendimento' }, { timeout: 6_000 }),
    );
    const editor = within(await corpo.findByRole('dialog', { name: 'Registro rápido' }));
    const seletorPessoa = await editor.findByRole('combobox', { name: 'Pessoa acompanhada' });
    await vi.waitFor(() => expect(seletorPessoa).toHaveProperty('disabled', false));
    fireEvent.click(seletorPessoa);
    fireEvent.click(await editor.findByRole('option', { name: caso.nome }));
    fireEvent.click(await editor.findByRole('combobox', { name: 'Modelo de atendimento' }));
    fireEvent.click(await editor.findByRole('option', { name: modeloContatoCoordenacao }));
    const dialogo = await corpo.findByRole('dialog', { name: 'Contato de coordenação' });
    const contato = within(dialogo);
    const form = dialogo.querySelector('form');
    if (!form) throw new Error('Formulário indisponível');
    fireEvent.change(contato.getByLabelText('Com quem'), { target: { value: '[TESTE] Escola' } });
    fireEvent.change(contato.getByLabelText('Meio'), { target: { value: 'ligacao' } });
    const resumo = contato.getByLabelText('Resumo');
    fireEvent.change(resumo, { target: { value: '[TESTE] Cartões da rotina' } });
    fireEvent.click(contato.getByRole('button', { name: 'Registrar contato' }));
    await vi.waitFor(() => expect(envios).toHaveLength(1));
    expect(envios[0]?.chave).toBeTruthy();

    voltarParaAba();
    expect(form.isConnected).toBe(false);
    expect(envios[0]?.sinal?.aborted).toBe(false);
    novaSessao.resolve(Response.json(envelope(perfil)));
    await vi.waitFor(() => expect(consultas.get(vinculoCaso)).toBe(1));
    expect(pacientes()?.hidden).toBe(true);
    expect(corpo.queryByRole('dialog', { name: 'Contato de coordenação' })).toBeNull();
    if (cenario === 'envio inconclusivo') {
      resposta.resolve(
        Response.json(criarErroPublico('servico_indisponivel', caso.id), { status: 503 }),
      );
    } else if (cenario === 'envio confirmado') {
      resposta.resolve(recibo());
      await vi.waitFor(() => expect(resumo).toHaveProperty('value', ''));
      expect(corpo.queryByText('Contato registrado para a equipe.')).toBeNull();
    }
    novoVinculo.resolve(
      cenario === 'vínculo revogado'
        ? Response.json(criarErroPublico('sem_permissao', caso.id), { status: 403 })
        : Response.json(envelope({ paciente_id: caso.id })),
    );
    await vi.waitFor(() => expect(pacientes()?.hidden).toBe(false));
    expect(envios).toHaveLength(1);

    if (cenario === 'vínculo revogado') {
      await vi.waitFor(() => expect(envios[0]?.sinal?.aborted).toBe(true));
      resposta.resolve(recibo());
      expect(form.isConnected).toBe(false);
      expect(corpo.queryByRole('dialog', { name: 'Contato de coordenação' })).toBeNull();
      expect(elemento('workspace-feedback')?.textContent).toContain('não tem mais acesso');
      return;
    }
    if (cenario === 'envio confirmado') {
      await corpo.findByText('Contato registrado para a equipe.');
      expect(form.isConnected).toBe(false);
      expect(envios).toHaveLength(1);
      return;
    }
    expect(form.isConnected).toBe(true);
    fireEvent.click(await corpo.findByRole('button', { name: 'Confirmar envio' }));
    await vi.waitFor(() => expect(envios).toHaveLength(2));
    expect(envios[1]?.chave).toBe(envios[0]?.chave);
    expect(envios[1]?.corpo).toBe(envios[0]?.corpo);
    await corpo.findByText('Contato registrado para a equipe.');
  },
  10_000,
);

it.each([
  ['sessão revogada', () => new Response(null, { status: 401 })],
  [
    'conta trocada',
    () => Response.json(envelope({ ...sessao, usuario: { ...sessao.usuario, id: id(12, 2) } })),
  ],
] as const)('limpa a tela e a sessão local após %s', async (_motivo, negarSessao) => {
  const resposta = Promise.withResolvers<Response>();
  preparar((caminho, consulta) =>
    caminho === '/api/sessao' && consulta > 1 ? resposta.promise : undefined,
  );
  await abrirCarteira();

  voltarParaAba();
  expect(pacientes()?.hidden).toBe(true);
  expect(login()?.hidden).toBe(true);
  resposta.resolve(negarSessao());

  await vi.waitFor(() => expect(login()?.hidden).toBe(false));
  expect(pacientes()?.hidden).toBe(true);
  expect(pacientes()?.textContent).not.toContain('Caso anterior');
  expect(sessionStorage.getItem('sessao-google')).toBeNull();
});

it('limpa a tela no início do logout e só volta à entrada após confirmação', async () => {
  const saida = Promise.withResolvers<Response>();
  const consultas = preparar((caminho) =>
    caminho === '/api/sessao/sair' ? saida.promise : undefined,
  );
  await abrirCarteira();
  const botao = document.querySelector<HTMLButtonElement>('#logout');
  expect(botao).toBeTruthy();
  botao?.click();
  await vi.waitFor(() => expect(consultas.get('/api/sessao/sair')).toBe(1));
  expect(pacientes()?.hidden).toBe(true);
  expect(pacientes()?.textContent).not.toContain('Caso anterior');
  expect(login()?.hidden).toBe(true);

  voltarParaAba();
  expect(consultas.get('/api/sessao')).toBe(1);
  saida.resolve(Response.json(envelope({ encerrada_localmente: true, pendencia_externa: false })));
  await vi.waitFor(() => expect(login()?.hidden).toBe(false));
  expect(sessionStorage.getItem('sessao-google')).toBeNull();
});
