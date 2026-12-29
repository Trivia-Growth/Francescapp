// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { criarErroPublico } from '../packages/contracts/src/comum.js';
import { caminhosProgressoObjetivos } from '../packages/contracts/src/progresso-objetivos.js';
import { caminhosRevisaoPlano } from '../packages/contracts/src/revisao-plano.js';
import { caminhoTour } from '../packages/contracts/src/tour.js';
import { montarCascaParaTeste } from './teste-casca.js';

const id = '10000000-0000-4000-8000-000000000001';
const sessao = '20000000-0000-4000-8000-000000000001';
const caso = `/api/pacientes/${id}`;
const progresso = caminhosProgressoObjetivos.equipe.replace(':paciente_id', id);
const revisao = caminhosRevisaoPlano.plano.replace(':paciente_id', id);
const envelope = (dados: unknown) => Response.json({ dados, request_id: id });
const recusa = () => Response.json(criarErroPublico('sem_permissao', id), { status: 403 });
const planoVazio = { itens: [], proximo_cursor: null };

const sinalSemPendencias = {
  paciente_id: id,
  estado: 'em_dia',
  acordo: null,
  ultima_atualizacao_em: null,
  pendencias: [],
  perfil_escrita_acordo: false,
};
const motivo = 'Revisão fictícia que perdeu audiência';
const sinalComPendencia = {
  ...sinalSemPendencias,
  estado: 'atencao_operacional',
  pendencias: [
    {
      tipo: 'revisao_proxima',
      chave_origem: 'revisao:2026-12-01',
      motivo,
      desde: '2026-11-17',
      estado: 'aberta',
      atribuido_usuario_id: null,
      tratada_em: null,
    },
  ],
};

afterEach(() => {
  Reflect.deleteProperty(document, 'hidden');
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function abrirFicha(
  responder: (rota: string, init: RequestInit) => Response | Promise<Response> | undefined,
) {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessao);
  vi.stubGlobal('fetch', async (url: URL | string, init: RequestInit) => {
    const rota = new URL(url, location.origin).pathname;
    // Revisão e progresso carregam em paralelo à reconfirmação da audiência.
    if (rota === revisao || rota === progresso)
      return Response.json(criarErroPublico('nao_encontrado', id), { status: 404 });
    if (rota === caminhosRevisaoPlano.lembretes) return envelope([]);
    if (rota === caminhoTour) return envelope({ ativo: false, tour: 'profissional', estado: null });
    if (rota === '/api/financeiro/audiencia') return envelope({ permitida: false });
    const resposta = responder(rota, init);
    if (resposta) return resposta;
    if (rota === '/api/sessao')
      return envelope({
        session_id: sessao,
        usuario: { id, perfil: 'profissional', ativo: true, versao: 1 },
        capacidades: [],
      });
    if (rota === '/api/pacientes')
      return envelope({
        itens: [{ id, nome: 'Pessoa fictícia', nome_preferencia: null, versao: 1 }],
        proximo_cursor: null,
      });
    if (rota === `${caso}/vinculo`) return envelope({ paciente_id: id });
    if (rota === `${caso}/plano`) return envelope(planoVazio);
    if (rota === `${caso}/pendencias`) return envelope(sinalSemPendencias);
    if (rota === '/api/admin/campo-extra-plano') return envelope([]);
    // Tela da ficha desligada (interruptor vazio): a Visão usa as rotas por bloco.
    if (rota.includes('/api/telas/')) return new Response(null, { status: 404 });
    return new Response(null, { status: 503 });
  });
  const registrar = vi.spyOn(document, 'addEventListener');
  try {
    await montarCascaParaTeste('#carteira');
  } finally {
    const eventos = registrar.mock.calls.filter(([tipo]) => tipo === 'visibilitychange');
    registrar.mockRestore();
    onTestFinished(() => {
      for (const [tipo, listener, opcoes] of eventos)
        document.removeEventListener(tipo, listener, opcoes);
    });
  }
  await abrirDaLista();
}

async function abrirDaLista(): Promise<void> {
  const abrir = await vi.waitFor(() => {
    const botao = document.querySelector<HTMLButtonElement>('button[data-paciente-id]');
    expect(botao).not.toBeNull();
    return botao;
  });
  abrir?.click();
}

function trocarSecao(secao: string): void {
  const botao = document.getElementById(`ficha-aba-${secao}`);
  if (!botao) throw new Error(`Aba indisponível: ${secao}`);
  botao.click();
}

function ocultar(oculta: boolean): void {
  Object.defineProperty(document, 'hidden', { configurable: true, value: oculta });
  document.dispatchEvent(new Event('visibilitychange'));
}

const textoSecao = (secao: string) =>
  document.querySelector(`[data-secao="${secao}"]`)?.textContent ?? '';

it('retira Pendências e sua cópia na Visão após 403 de audiência com vínculo válido', async () => {
  let fase: 'autorizada' | 'revalidacao' | 'recusada' | 'reaberta' = 'autorizada';
  const provas: string[] = [];
  const confirmacoes: {
    sinal: AbortSignal | null | undefined;
    responder: (resposta: Response) => void;
  }[] = [];
  const novasLeituras: ((resposta: Response) => void)[] = [];
  let leiturasRecusadas = 0;
  await abrirFicha((rota, init) => {
    if (rota === `${caso}/vinculo` && fase === 'revalidacao') {
      provas.push('vinculo 200');
      return envelope({ paciente_id: id });
    }
    if (rota !== `${caso}/pendencias`) return;
    if (fase === 'autorizada') return envelope(sinalComPendencia);
    if (fase === 'revalidacao') {
      provas.push('pendencias');
      return new Promise<Response>((responder) => {
        confirmacoes.push({ sinal: init.signal, responder });
      });
    }
    if (fase === 'recusada') {
      leiturasRecusadas++;
      return recusa();
    }
    return new Promise<Response>((responder) => novasLeituras.push(responder));
  });
  await vi.waitFor(() => expect(textoSecao('visao')).toContain(motivo));
  trocarSecao('pendencias');
  await vi.waitFor(() => expect(textoSecao('pendencias')).toContain(motivo));

  const { chaveDaSessao, clienteConsultas } = await import('./consultas.js');
  const identidade = { usuario_id: id, session_id: sessao };
  const cacheVisao = chaveDaSessao(identidade, 'visao', id, 'pendencias');
  const cacheSecao = chaveDaSessao(identidade, 'pendencias', id);
  const retido = () => [
    clienteConsultas.getQueryData(cacheVisao),
    clienteConsultas.getQueryData(cacheSecao),
  ];
  expect(retido()).toEqual([
    sinalComPendencia,
    expect.objectContaining({ sinal: sinalComPendencia }),
  ]);

  fase = 'revalidacao';
  ocultar(true);
  ocultar(false);
  await vi.waitFor(() => expect(confirmacoes).toHaveLength(1));
  ocultar(true);
  expect(confirmacoes[0]?.sinal?.aborted).toBe(true);
  ocultar(false);
  await vi.waitFor(() => expect(confirmacoes).toHaveLength(2));
  expect(document.getElementById('patients-view')?.hidden).toBe(true);
  confirmacoes[1]?.responder(recusa());
  await vi.waitFor(() => expect(document.getElementById('patients-view')?.hidden).toBe(false));
  expect(provas).toEqual(['vinculo 200', 'pendencias', 'vinculo 200', 'pendencias']);
  expect(textoSecao('pendencias')).toBe('');
  expect(retido()).toEqual([undefined, undefined]);
  expect(document.getElementById('ficha-title')?.textContent).toBe('Pessoa fictícia');
  expect(document.getElementById('login-view')?.hidden).toBe(true);

  fase = 'recusada';
  trocarSecao('visao');
  await vi.waitFor(() =>
    expect(textoSecao('visao')).toContain('Nenhum objetivo ativo nesta consulta.'),
  );
  expect(location.hash).toBe(`#paciente/${id}/visao`);
  expect(document.getElementById('ficha-aba-pendencias')).toBeNull();
  expect(document.querySelector('[data-bloco="pendencias"]')).toBeNull();
  expect(leiturasRecusadas).toBe(0);

  // O retorno pela Carteira abre um novo contexto da Ficha, com consulta própria de audiência.
  document.getElementById('ficha-voltar')?.click();
  await vi.waitFor(() => expect(document.getElementById('ficha-view')?.hidden).toBe(true));
  fase = 'reaberta';
  await abrirDaLista();
  await vi.waitFor(() => expect(novasLeituras).toHaveLength(1));
  expect(textoSecao('visao')).not.toContain(motivo);
  expect(retido()).toEqual([undefined, undefined]);

  const tardia = envelope(sinalComPendencia);
  const corpo = tardia.body;
  if (!corpo) throw new Error('Resposta fictícia sem corpo.');
  const descartarCorpo = vi.spyOn(corpo, 'cancel');
  confirmacoes[0]?.responder(tardia);
  await vi.waitFor(() => expect(descartarCorpo).toHaveBeenCalledOnce());
  expect(retido()).toEqual([undefined, undefined]);
  expect(textoSecao('visao')).not.toContain(motivo);

  const motivoNovo = 'Pendência fictícia reconfirmada';
  novasLeituras[0]?.(
    envelope({
      ...sinalComPendencia,
      pendencias: sinalComPendencia.pendencias.map((item) => ({ ...item, motivo: motivoNovo })),
    }),
  );
  await vi.waitFor(() => expect(textoSecao('visao')).toContain(motivoNovo));
  expect(textoSecao('visao')).not.toContain(motivo);
  expect(document.getElementById('login-view')?.hidden).toBe(true);
});

it.each([
  { secao: 'documentos', dados: { documentos: [] }, texto: 'Nenhum documento anexado' },
  {
    secao: 'linha-tempo',
    dados: { paciente_id: id, papel: 'colaborador', itens: [], proximo_cursor: null },
    texto: 'Nada registrado',
  },
  { secao: 'plano', dados: planoVazio, texto: 'Nenhum objetivo' },
  { secao: 'tarefas', dados: [], texto: 'Nenhuma tarefa neste caso' },
])(
  'cancela a reconfirmação de $secao e ignora sua resposta tardia',
  async ({ secao, dados, texto }) => {
    let revalidando = false;
    const pedidos: string[] = [];
    const confirmacoes: {
      sinal: AbortSignal | null | undefined;
      responder: (resposta: Response) => void;
    }[] = [];
    await abrirFicha((rota, init) => {
      if (revalidando && rota !== '/api/avisos') pedidos.push(rota);
      if (rota !== `${caso}/${secao}`) return;
      if (!revalidando) return envelope(dados);
      // A primeira resposta permanece pendente mesmo depois do abort.
      return new Promise<Response>((responder) => {
        confirmacoes.push({ sinal: init.signal, responder });
      });
    });
    trocarSecao(secao);
    await vi.waitFor(() => expect(textoSecao(secao)).toContain(texto));

    revalidando = true;
    ocultar(true);
    ocultar(false);
    await vi.waitFor(() => expect(confirmacoes).toHaveLength(1));
    expect(document.getElementById('patients-view')?.hidden).toBe(true);

    ocultar(true);
    expect(confirmacoes[0]?.sinal?.aborted).toBe(true);
    ocultar(false);
    await vi.waitFor(() => expect(confirmacoes).toHaveLength(2));
    expect(document.getElementById('patients-view')?.hidden).toBe(true);
    expect(pedidos).not.toContain(`${caso}/retrato-equipe`);
    confirmacoes[1]?.responder(envelope(dados));
    await vi.waitFor(() => expect(document.getElementById('patients-view')?.hidden).toBe(false));
    expect(textoSecao(secao)).toContain(texto);

    confirmacoes[0]?.responder(recusa());
    await new Promise((resolver) => setTimeout(resolver, 0));
    expect(textoSecao(secao)).toContain(texto);
    expect(document.getElementById('login-view')?.hidden).toBe(true);
    expect(pedidos.filter((url) => url !== '/api/perfil/foto')).toEqual([
      '/api/sessao',
      `${caso}/vinculo`,
      `${caso}/${secao}`,
      '/api/sessao',
      `${caso}/vinculo`,
      `${caso}/${secao}`,
      `${caso}/retrato-equipe`,
    ]);
  },
);
