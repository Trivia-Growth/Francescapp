// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { criarErroPublico } from '../packages/contracts/src/comum.js';
import { montarCascaParaTeste } from './teste-casca.js';

const id = '10000000-0000-4000-8000-000000000001';
const sessao = '20000000-0000-4000-8000-000000000001';
const caso = `/api/pacientes/${id}`;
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
  let fase: 'autorizada' | 'revalidacao' | 'volta' = 'autorizada';
  const provas: string[] = [];
  const novasLeituras: ((resposta: Response) => void)[] = [];
  await abrirFicha((rota) => {
    if (rota === `${caso}/vinculo` && fase === 'revalidacao') {
      provas.push('vinculo 200');
      return envelope({ paciente_id: id });
    }
    if (rota !== `${caso}/pendencias`) return;
    if (fase === 'autorizada') return envelope(sinalComPendencia);
    if (fase === 'revalidacao') {
      provas.push('pendencias 403');
      return recusa();
    }
    return new Promise<Response>((responder) => novasLeituras.push(responder));
  });
  await vi.waitFor(() => expect(textoSecao('visao')).toContain(motivo));
  trocarSecao('pendencias');
  await vi.waitFor(() => expect(textoSecao('pendencias')).toContain(motivo));

  fase = 'revalidacao';
  ocultar(true);
  ocultar(false);
  await vi.waitFor(() => expect(document.getElementById('patients-view')?.hidden).toBe(false));
  expect(provas).toEqual(['vinculo 200', 'pendencias 403']);
  expect(textoSecao('pendencias')).toBe('');
  expect(document.getElementById('login-view')?.hidden).toBe(true);

  fase = 'volta';
  trocarSecao('visao');
  await vi.waitFor(() => expect(novasLeituras).toHaveLength(1));
  expect(textoSecao('visao')).not.toContain(motivo);
  trocarSecao('pendencias');
  await vi.waitFor(() => expect(novasLeituras).toHaveLength(2));
  expect(textoSecao('pendencias')).not.toContain(motivo);
  novasLeituras[1]?.(recusa());
  await vi.waitFor(() => expect(textoSecao('pendencias')).toBe(''));

  // O segundo 403 também derruba a consulta em voo da Visão. Uma resposta
  // tardia dessa consulta não pode voltar ao cache nem servir ao novo consumidor.
  novasLeituras[0]?.(envelope(sinalComPendencia));
  await new Promise((resolver) => setTimeout(resolver, 0));
  trocarSecao('visao');
  await vi.waitFor(() => expect(novasLeituras).toHaveLength(3));
  expect(textoSecao('visao')).not.toContain(motivo);
  novasLeituras[2]?.(envelope(sinalSemPendencias));
  await vi.waitFor(() => expect(textoSecao('visao')).toContain('Nenhuma pendência operacional'));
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
  { secao: 'tarefas', dados: [], texto: 'Nenhuma tarefa encontrada' },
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
    confirmacoes[1]?.responder(envelope(dados));
    await vi.waitFor(() => expect(document.getElementById('patients-view')?.hidden).toBe(false));
    expect(textoSecao(secao)).toContain(texto);

    confirmacoes[0]?.responder(recusa());
    await new Promise((resolver) => setTimeout(resolver, 0));
    expect(textoSecao(secao)).toContain(texto);
    expect(document.getElementById('login-view')?.hidden).toBe(true);
    expect(pedidos).toEqual([
      '/api/sessao',
      `${caso}/vinculo`,
      `${caso}/${secao}`,
      '/api/sessao',
      `${caso}/vinculo`,
      `${caso}/${secao}`,
    ]);
  },
);
