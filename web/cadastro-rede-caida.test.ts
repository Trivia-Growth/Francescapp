// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { montarCascaParaTeste } from './teste-casca.js';
import { CAMINHO_EQUIPE, preencherCasoNovo, respostaEquipe } from './teste-caso-novo.js';

/** Item 35, I4 (caderno v2, ADM-05): a rede caía depois do envio do Novo caso e o diálogo só
 * repetia "Continue para conferir…", sem dizer que a conexão caiu. Agora diz, preserva o
 * preenchido quando o caso não foi salvo e limpa quando foi, sem reenviar sozinho. Dados
 * fictícios; o transporte simulado prova a decisão da casca. */
const id = '10000000-0000-4000-8000-000000000001';
const outroId = '10000000-0000-4000-8000-000000000002';
const sessao = {
  session_id: '20000000-0000-4000-8000-000000000001',
  usuario: { id, perfil: 'administrador', ativo: true, versao: 1 },
  capacidades: ['administrar_cadastro', 'administrar_concessoes'],
};
const envelope = (dados: unknown) => Response.json({ dados, request_id: id });
const el = <T extends HTMLElement>(nome: string) => document.getElementById(nome) as T;

beforeEach(() => {
  sessionStorage.clear();
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('sessao-tecnica', sessao.session_id);
});
afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function preparar(
  salvoNoServidor: boolean,
  semRede = false,
  convite?: 'mesma reserva' | 'outra reserva',
) {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  let autenticada = false;
  let barreira: 'vazia' | 'reserva' | 'resultado' = 'vazia';
  let reservaId = id;
  let offline = false;
  let resultadoTrocado: 'reserva' | 'caso' | null = null;
  let esperaReconhecimento: Promise<void> | null = null;
  const envios: string[] = [];
  const convites: unknown[] = [];
  const reconhecidos: string[] = [];
  vi.stubGlobal('fetch', async (entrada: URL | string, init: RequestInit) => {
    const url = new URL(entrada, location.origin);
    if (url.pathname === '/api/auth/tecnica') {
      autenticada = true;
      return envelope(sessao);
    }
    if (url.pathname === CAMINHO_EQUIPE) return respostaEquipe();
    if (url.pathname === '/api/sessao')
      return autenticada ? envelope(sessao) : new Response(null, { status: 401 });
    if (url.pathname === '/api/sessao/sair') {
      autenticada = false;
      return envelope({ encerrada_localmente: true, pendencia_externa: false });
    }
    if (url.pathname === '/api/cadastro/barreira' && offline) {
      offline = false;
      throw new TypeError('Failed to fetch');
    }
    if (url.pathname === '/api/cadastro/barreira')
      return envelope({
        epoca: 1,
        reserva: barreira === 'reserva' ? { id, estado: 'aberta' } : null,
        resultado_pendente:
          barreira === 'resultado'
            ? {
                recibo_id: resultadoTrocado ? outroId : id,
                reserva_id:
                  convite === 'mesma reserva' && resultadoTrocado !== 'reserva' ? reservaId : id,
                resultado: 'confirmada',
                paciente_id: resultadoTrocado ? outroId : id,
              }
            : null,
      });
    if (url.pathname === '/api/cadastro/barreira/reservar') {
      ({ reserva_id: reservaId } = JSON.parse(String(init.body)));
      return envelope({ estado: 'aberta' });
    }
    if (url.pathname === '/api/cadastro/barreira/encerrar') {
      barreira = 'vazia';
      return envelope({ estado: 'cancelada' });
    }
    if (url.pathname === '/api/cadastro/barreira/reconhecer') {
      reconhecidos.push(JSON.parse(String(init.body)).comando_id);
      await esperaReconhecimento;
      barreira = 'vazia';
      return envelope({ estado: 'reconhecido' });
    }
    if (url.pathname === '/api/pacientes' && init.method === 'GET')
      return envelope({ itens: [], proximo_cursor: null });
    if (url.pathname === '/api/pacientes' && init.method === 'POST') {
      envios.push(new Headers(init.headers).get('x-chave-idempotencia') ?? '');
      if (envios.length === 1) {
        barreira = salvoNoServidor ? 'resultado' : 'reserva';
        offline = semRede;
        throw new TypeError('Failed to fetch');
      }
      return envelope({ id, nome: 'Paciente fictício', nome_preferencia: 'Pac', versao: 1 });
    }
    if (url.pathname === '/api/admin/convites-familiares') {
      if (init.method === 'GET') return envelope({ disponivel: true, canais: ['caixa'] });
      convites.push(JSON.parse(String(init.body)));
      return envelope({ convite_id: id, envio: 'enviado' });
    }
    throw new Error(`Rota inesperada ${url.pathname}`);
  });
  await montarCascaParaTeste();
  await vi.waitFor(() => expect(el<HTMLFieldSetElement>('login-fields').disabled).toBe(false), {
    timeout: 5000,
  });
  el<HTMLInputElement>('email').value = 'tecnica@example.test';
  el<HTMLInputElement>('password').value = 'senha-ficticia';
  el('login-form').dispatchEvent(new Event('submit', { cancelable: true }));
  await vi.waitFor(() => expect(el('patients-view').hidden).toBe(false), { timeout: 5000 });
  el('new-patient-link').click();
  await vi.waitFor(() => expect(document.querySelector('[data-acao="encerrar"]')).not.toBeNull());
  document.querySelector<HTMLButtonElement>('[data-acao="encerrar"]')?.click();
  await vi.waitFor(() => expect(el<HTMLButtonElement>('create-submit').disabled).toBe(false));
  await preencherCasoNovo();
  if (convite) {
    await vi.waitFor(() => expect(el('cadastro-convite-familia').hidden).toBe(false));
    el<HTMLInputElement>('cadastro-convite-autorizar').click();
    el<HTMLInputElement>('cadastro-convite-email').value = 'responsavel@example.test';
  }
  el('create-form').dispatchEvent(new Event('submit', { cancelable: true }));
  return {
    envios,
    convites,
    reconhecidos,
    trocarResultado: (campo: 'reserva' | 'caso') => {
      resultadoTrocado = campo;
      el('new-patient-link').click();
    },
    reterReconhecimento: () => {
      let soltar = () => {};
      esperaReconhecimento = new Promise<void>((resolve) => {
        soltar = resolve;
      });
      return soltar;
    },
  };
}

it('rede caiu e nada foi salvo: diz que caiu, mantém o preenchido e libera o reenvio', async () => {
  const { envios } = await preparar(false);
  await vi.waitFor(() =>
    expect(el('create-feedback').textContent).toContain(
      'A conexão caiu antes da confirmação do cadastro. Os dados continuam no formulário.',
    ),
  );
  expect(envios).toHaveLength(1);
  document.querySelector<HTMLButtonElement>('[data-acao="encerrar"]')?.click();
  await vi.waitFor(() =>
    expect(el('create-feedback').textContent).toContain(
      'Cadastro disponível. Os dados continuam no formulário',
    ),
  );
  expect(el<HTMLInputElement>('patient-name').value).toBe('Paciente fictício');
  expect(el<HTMLButtonElement>('create-submit').disabled).toBe(false);
  expect(envios).toHaveLength(1);
});

it('rede caiu mas o caso foi salvo: diz que foi salvo e limpa o formulário', async () => {
  const { envios } = await preparar(true);
  await vi.waitFor(() =>
    expect(el('create-feedback').textContent).toContain(
      'A conexão caiu antes da resposta, mas o cadastro enviado antes foi salvo.',
    ),
  );
  document.querySelector<HTMLButtonElement>('[data-acao="reconhecer"]')?.click();
  await vi.waitFor(() => expect(el('create-feedback').textContent).toBe('Cadastro disponível.'));
  expect(el<HTMLInputElement>('patient-name').value).toBe('');
  expect(envios).toHaveLength(1);
});

it.each(['mesma reserva', 'outra reserva'] as const)(
  'recibo da %s: só retoma o convite autorizado para o cadastro recuperado',
  async (reserva) => {
    const { envios, convites } = await preparar(true, false, reserva);
    await vi.waitFor(() => expect(el('create-feedback').textContent).toContain('foi salvo'));
    expect(convites).toHaveLength(0);
    document.querySelector<HTMLButtonElement>('[data-acao="reconhecer"]')?.click();
    await vi.waitFor(() => expect(el<HTMLButtonElement>('create-submit').disabled).toBe(false));
    if (reserva === 'mesma reserva') {
      const feedback = el<HTMLDialogElement>('cadastro-dialogo').open
        ? 'create-feedback'
        : 'workspace-feedback';
      await vi.waitFor(() => expect(el(feedback).textContent).toContain('Convite enviado'));
      expect(convites).toEqual([
        expect.objectContaining({
          paciente_id: id,
          email: 'responsavel@example.test',
          autorizar_acesso: true,
        }),
      ]);
    } else {
      expect(convites).toHaveLength(0);
    }
    expect(envios).toHaveLength(1);
  },
);

it.each(['reserva', 'caso'] as const)(
  'reconhecer o segundo recibo com troca de %s não envia o convite do primeiro',
  async (campo) => {
    const { envios, convites, reconhecidos, trocarResultado } = await preparar(
      true,
      false,
      'mesma reserva',
    );
    await vi.waitFor(() => expect(el('create-feedback').textContent).toContain('foi salvo'));
    expect(convites).toHaveLength(0);
    trocarResultado(campo);
    await vi.waitFor(() =>
      expect(document.querySelector<HTMLButtonElement>('[data-acao="reconhecer"]')?.hidden).toBe(
        false,
      ),
    );
    document.querySelector<HTMLButtonElement>('[data-acao="reconhecer"]')?.click();
    await vi.waitFor(() => expect(el<HTMLButtonElement>('create-submit').disabled).toBe(false));
    expect(reconhecidos).toEqual([outroId]);
    expect(convites).toHaveLength(0);
    expect(envios).toHaveLength(1);
  },
);

it('uma resposta atrasada de reconhecimento não envia após sair da sessão', async () => {
  const { envios, convites, reconhecidos, reterReconhecimento } = await preparar(
    true,
    false,
    'mesma reserva',
  );
  await vi.waitFor(() => expect(el('create-feedback').textContent).toContain('foi salvo'));
  const liberarResposta = reterReconhecimento();
  try {
    document.querySelector<HTMLButtonElement>('[data-acao="reconhecer"]')?.click();
    await vi.waitFor(() => expect(reconhecidos).toEqual([id]));
    el('logout').click();
    await vi.waitFor(() => expect(el('login-view').hidden).toBe(false));
  } finally {
    liberarResposta();
  }
  await vi.waitFor(() =>
    expect(document.querySelector<HTMLButtonElement>('[data-acao="reconhecer"]')?.disabled).toBe(
      false,
    ),
  );
  expect(convites).toHaveLength(0);
  expect(envios).toHaveLength(1);
});

it('sem conexão também na consulta: diz que está sem conexão e mantém o preenchido', async () => {
  const { envios } = await preparar(false, true);
  await vi.waitFor(() =>
    expect(el('create-feedback').textContent).toContain(
      'Sem conexão no momento. Os dados continuam no formulário',
    ),
  );
  expect(el<HTMLInputElement>('patient-name').value).toBe('Paciente fictício');
  expect(envios).toHaveLength(1);
});

it('resposta inválida (status 0) ou 503 não conta como rede caída', async () => {
  const { FalhaApi, semRespostaDaRede } = await import('./api.js');
  expect(semRespostaDaRede(new FalhaApi('servico_indisponivel', 0))).toBe(false);
  expect(semRespostaDaRede(new FalhaApi('servico_indisponivel', 503))).toBe(false);
  expect(semRespostaDaRede(new FalhaApi('servico_indisponivel', 0, false, true))).toBe(true);
});
