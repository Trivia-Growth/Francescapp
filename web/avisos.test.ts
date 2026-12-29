// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { TelaAvisos, type ServicoAvisos } from './avisos.js';
import type { ListaAvisos } from '../packages/contracts/src/aviso.js';
import {
  consumirAberturaPeloAviso,
  esquecerAberturaPeloAviso,
  marcarAberturaPeloClique,
} from './ficha-paciente.js';
import { criarServicoAvisosHttp } from './servico-avisos-http.js';

const paciente = '47000000-0000-4000-8000-000000000001';
const destinatario = '10000000-0000-4000-8000-000000000002';

const aviso = (parcial: Partial<ListaAvisos['itens'][number]> = {}) => ({
  tipo: 'passagem_sem_ciencia' as const,
  paciente_id: paciente,
  chave_origem: 'passagem:fictícia',
  instante: '2026-11-19T10:00:00.000Z',
  destinatario_usuario_id: destinatario,
  por_substituicao: false,
  lido: false,
  motivo: null,
  ...parcial,
});

afterEach(cleanup);

function montar(servico: Partial<ServicoAvisos>) {
  const completo: ServicoAvisos = {
    listar: servico.listar ?? (() => Promise.reject(new Error())),
    marcarLido: servico.marcarLido ?? (() => Promise.reject(new Error())),
  };
  const { container: raiz } = render(createElement(TelaAvisos, { servico: completo }));
  const sino = raiz.querySelector<HTMLButtonElement>('#avisos-sino');
  if (!sino) throw new Error('Sino de avisos indisponível.');
  return {
    raiz,
    abrirAvisos() {
      if (sino.getAttribute('aria-expanded') === 'true') sino.click();
      sino.click();
    },
  };
}

const indicador = () => document.getElementById('avisos-indicador') as HTMLElement;
const situacao = () => document.getElementById('avisos-situacao') as HTMLElement;

it('percorre os quatro estados sem confundir vazio com falha', async () => {
  let resolver!: (valor: ListaAvisos) => void;
  const listar = vi.fn(
    () =>
      new Promise<ListaAvisos>((ok) => {
        resolver = ok;
      }),
  );
  const { raiz, abrirAvisos } = montar({ listar });

  // Inicial: nada consultado ainda, nenhum indicador inventado.
  expect(situacao().textContent).toBe('');
  expect(indicador().hidden).toBe(true);

  abrirAvisos();
  expect(situacao().textContent).toContain('Carregando');
  expect(indicador().hidden).toBe(true);

  resolver({
    itens: [aviso(), aviso({ tipo: 'relato_em_atencao', chave_origem: 'relato:1' })],
    nao_lidos: 2,
  });
  await vi.waitFor(() => expect(situacao().textContent).toBe('2 aviso(s) na lista.'));
  expect(indicador().hidden).toBe(false);
  expect(indicador().textContent).toBe('2');
  expect(raiz.querySelectorAll('#avisos-lista > li')).toHaveLength(2);

  // Vazio só depois de consulta real bem-sucedida, e sem indicador de quantidade.
  listar.mockImplementation(() => Promise.resolve({ itens: [], nao_lidos: 0 }));
  abrirAvisos();
  await vi.waitFor(() => expect(situacao().textContent).toContain('Nenhum aviso'));
  expect(indicador().hidden).toBe(true);

  // Falha: nem lista vazia apresentada como ausência, nem contagem da consulta anterior.
  listar.mockImplementation(() => Promise.resolve({ itens: [aviso()], nao_lidos: 1 }));
  abrirAvisos();
  await vi.waitFor(() => expect(indicador().textContent).toBe('1'));
  listar.mockImplementation(() => Promise.reject(new Error('rede')));
  abrirAvisos();
  await vi.waitFor(() => expect(situacao().textContent).toContain('Não foi possível carregar'));
  expect(situacao().textContent).not.toContain('Nenhum aviso');
  expect(indicador().hidden).toBe(true);
  expect(indicador().textContent).toBe('');
  expect(document.querySelectorAll('#avisos-lista > li')).toHaveLength(0);
});

it('mostra a origem do aviso e nunca o seu teor, e separa lido de ciência', async () => {
  const lista: ListaAvisos = {
    itens: [
      aviso({
        tipo: 'pendencia_operacional',
        chave_origem: 'pendencia:revisao_proxima:revisao:2026-11-16',
        motivo: 'Revisão acordada para 16/11/2026, ainda não registrada.',
      }),
      aviso({ tipo: 'relato_em_atencao', chave_origem: 'relato:1', por_substituicao: true }),
      aviso({ tipo: 'sinal_atencao_operacional', chave_origem: 'sinal:x', lido: true }),
    ],
    nao_lidos: 2,
  };
  const marcarLido = vi.fn(() =>
    Promise.resolve({
      itens: lista.itens.map((item) => ({ ...item, lido: true })),
      nao_lidos: 0,
    }),
  );
  const { raiz, abrirAvisos } = montar({ listar: () => Promise.resolve(lista), marcarLido });
  abrirAvisos();
  await vi.waitFor(() => expect(raiz.querySelectorAll('#avisos-lista > li')).toHaveLength(3));

  // O texto descreve a origem; nada do conteúdo do caso aparece.
  const textos = [...raiz.querySelectorAll('#avisos-lista > li')].map(
    (item) => item.textContent ?? '',
  );
  expect(textos[0]).toContain('Pendência de acompanhamento em aberto');
  expect(textos[1]).toContain('Registro marcado como necessitando atenção');
  expect(textos[1]).toContain('recebido por substituição');
  expect(textos.join(' ')).not.toContain('ciphertext');

  // Lido permanece na lista, identificado, e sem botão de marcar de novo.
  const jaLido = raiz.querySelector('[data-tipo="sinal_atencao_operacional"]') as HTMLElement;
  expect(jaLido.dataset.lido).toBe('true');
  expect(jaLido.querySelector('button')).toBeNull();

  // Marcar como lido é ato local: o rótulo diz que não registra ciência nem encerra nada.
  const botao = raiz.querySelector('#avisos-lista button') as HTMLButtonElement;
  expect(botao.title).toContain('Não registra ciência');
  botao.click();
  await vi.waitFor(() => expect(indicador().hidden).toBe(true));
  expect(marcarLido).toHaveBeenCalledWith({
    paciente_id: paciente,
    tipo: 'pendencia_operacional',
    chave_origem: 'pendencia:revisao_proxima:revisao:2026-11-16',
  });
  // Permanência: o aviso lido continua na lista.
  expect(raiz.querySelectorAll('#avisos-lista > li')).toHaveLength(3);
  expect(situacao().textContent).toBe('3 aviso(s) na lista.');
});

it('não envia nada para fora do aplicativo nem registra token de dispositivo', () => {
  // Decisão 0.3: só o sino dentro do aplicativo. Qualquer chamada externa é achado.
  const fontes = ['web/avisos.tsx', 'web/servico-avisos-http.ts'].map((caminho) =>
    readFileSync(caminho, 'utf8'),
  );
  for (const fonte of fontes) {
    expect(fonte).not.toMatch(/Notification|serviceWorker|pushManager|getToken|messaging/);
    expect(fonte).not.toMatch(/https?:\/\//);
  }
  // O único destino de rede é a própria API, em caminho relativo e mesma origem.
  expect(fontes[1]).toContain("credentials: 'same-origin'");
  expect(fontes[1]).toContain("redirect: 'error'");
});

it.each([
  ['tarefas', 'Ver tarefas'],
  ['visao', 'Abrir caso'],
] as const)('abre %s no aviso do novo vínculo', async (destino_vinculo, rotulo) => {
  const { raiz, abrirAvisos } = montar({
    listar: async () => ({
      itens: [
        aviso({ tipo: 'vinculo_profissional', chave_origem: 'vinculo:ficticio', destino_vinculo }),
      ],
      nao_lidos: 1,
    }),
  });

  abrirAvisos();

  await vi.waitFor(() => {
    const link = raiz.querySelector('[data-tipo="vinculo_profissional"] a');
    expect(link?.textContent).toBe(rotulo);
    expect(link?.getAttribute('href')).toBe(`#paciente/${paciente}/${destino_vinculo}`);
  });
  // Só o clique no aviso marca a abertura direta por ID (uso único).
  expect(consumirAberturaPeloAviso(paciente)).toBe(false);
  raiz.querySelector<HTMLAnchorElement>('[data-tipo="vinculo_profissional"] a')?.click();
  expect(consumirAberturaPeloAviso(paciente)).toBe(true);
  expect(consumirAberturaPeloAviso(paciente)).toBe(false);
});

it('clique com tecla modificadora não deixa a marca de abertura pendente; a troca de sessão a zera', () => {
  const paciente = '00000000-0000-4000-8000-0000000000aa';
  const base = { button: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false };
  for (const evento of [
    { ...base, ctrlKey: true },
    { ...base, metaKey: true },
    { ...base, shiftKey: true },
    { ...base, button: 1 },
  ]) {
    marcarAberturaPeloClique(evento, paciente);
    expect(consumirAberturaPeloAviso(paciente)).toBe(false);
  }
  marcarAberturaPeloClique(base, paciente);
  esquecerAberturaPeloAviso();
  expect(consumirAberturaPeloAviso(paciente)).toBe(false);
});

it('o aviso do cadastro alterado pela família leva à Gestão do caso', async () => {
  const { raiz, abrirAvisos } = montar({
    listar: async () => ({
      itens: [aviso({ tipo: 'cadastro_familia', chave_origem: 'cadastro_familia:ficticio' })],
      nao_lidos: 1,
    }),
  });
  abrirAvisos();
  await vi.waitFor(() => {
    const item = raiz.querySelector('[data-tipo="cadastro_familia"]');
    expect(item?.textContent).toContain('A família atualizou um dado do cadastro');
    expect(item?.querySelector('a')?.getAttribute('href')).toBe(
      `#paciente/${paciente}/gestao-caso`,
    );
  });
});

it('o leitor v3 consulta e marca avisos com o servidor legado', async () => {
  const sessao = '20000000-0000-4000-8000-000000000002';
  const antigo = aviso();
  const fetchLegado = vi.fn(async (url: URL, init: RequestInit) => {
    // Versão 3 (2C-1): também entende o aviso de alteração do cadastro pela família.
    expect(new Headers(init.headers).get('x-avisos-versao')).toBe('3');
    const leitura = url.pathname === '/api/avisos/leitura';
    if (leitura) expect(new Headers(init.headers).get('x-chave-idempotencia')).toBeTruthy();
    return Response.json({
      request_id: crypto.randomUUID(),
      dados: { itens: [{ ...antigo, lido: leitura }], nao_lidos: leitura ? 0 : 1 },
    });
  });
  vi.stubGlobal('fetch', fetchLegado);
  sessionStorage.setItem('modo-acesso', 'interno');
  sessionStorage.setItem('fluxo-interno', 'a'.repeat(22));
  try {
    const servico = criarServicoAvisosHttp(() => ({
      usuario_id: destinatario,
      session_id: sessao,
    }));
    await expect(servico.listar()).resolves.toEqual({ itens: [antigo], nao_lidos: 1 });
    await expect(
      servico.marcarLido({
        paciente_id: antigo.paciente_id,
        tipo: antigo.tipo,
        chave_origem: antigo.chave_origem,
      }),
    ).resolves.toEqual({ itens: [{ ...antigo, lido: true }], nao_lidos: 0 });
    expect(fetchLegado).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
    sessionStorage.removeItem('modo-acesso');
    sessionStorage.removeItem('fluxo-interno');
  }
});

it.each([
  ['relato:47000000-0000-4000-8000-000000000002', '/47000000-0000-4000-8000-000000000002'],
  ['relato:sem-identificador/fora-do-caso', ''],
])('abre o Diário e só leva o identificador válido de %s', async (chave_origem, sufixo) => {
  const { raiz, abrirAvisos } = montar({
    listar: async () => ({
      itens: [aviso({ tipo: 'relato_em_atencao', chave_origem })],
      nao_lidos: 1,
    }),
  });
  abrirAvisos();
  await vi.waitFor(() => {
    expect(raiz.querySelector('[data-tipo="relato_em_atencao"] a')?.getAttribute('href')).toBe(
      `#paciente/${paciente}/diario${sufixo}`,
    );
  });
});
