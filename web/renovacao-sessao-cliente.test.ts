// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Item 32: leitura recusada com 401 → uma renovação → uma repetição. Dados fictícios.
const id = '10000000-0000-4000-8000-000000000001';
const sessao = {
  session_id: '20000000-0000-4000-8000-000000000001',
  usuario: { id, perfil: 'administrador', ativo: true, versao: 1 },
  capacidades: [],
};
const envelope = (dados: unknown, status = 200) =>
  Response.json(status === 200 ? { dados, request_id: id } : dados, { status });
const recusa = () =>
  envelope({ erro: { codigo: 'nao_autenticado', mensagem: 'x', campos: [] }, request_id: id }, 401);
const barreira = { epoca: 1, reserva: null, resultado_pendente: null };

beforeEach(() => {
  sessionStorage.clear();
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessao.session_id);
});

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function montar(roteiro: {
  renovar: () => Response;
  barreira: () => Response | Promise<Response>;
}) {
  const chamadas: string[] = [];
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    chamadas.push(`${init.method} ${url.pathname}`);
    if (url.pathname === '/api/sessao') return envelope(sessao);
    expect(new Headers(init.headers).get('x-sessao')).toBe(sessao.session_id);
    if (url.pathname === '/api/auth/renovar') {
      expect(init.body).toBe('{}');
      return roteiro.renovar();
    }
    if (url.pathname === '/api/cadastro/barreira') return roteiro.barreira();
    throw new Error(`inesperado ${url.pathname}`);
  });
  const { ClienteFFCM, ligarRenovacaoSessao } = await import('./api.js');
  ligarRenovacaoSessao(true);
  const cliente = new ClienteFFCM();
  await cliente.consultarSessao();
  return { cliente, chamadas };
}

it('renova uma vez e repete a leitura uma vez', async () => {
  let leituras = 0;
  const { cliente, chamadas } = await montar({
    renovar: () => envelope({ expira_em: Math.floor(Date.now() / 1000) + 900, renovado: true }),
    barreira: () => (++leituras === 1 ? recusa() : envelope(barreira)),
  });
  await expect(cliente.consultarBarreira()).resolves.toEqual(barreira);
  expect(chamadas).toEqual([
    'GET /api/sessao',
    'GET /api/cadastro/barreira',
    'POST /api/auth/renovar',
    'GET /api/cadastro/barreira',
  ]);
  cliente.limpar();
});

it('repetição recusada de novo não renova outra vez (sem laço)', async () => {
  const { cliente, chamadas } = await montar({
    renovar: () => envelope({ expira_em: Math.floor(Date.now() / 1000) + 900, renovado: true }),
    barreira: recusa,
  });
  await expect(cliente.consultarBarreira()).rejects.toMatchObject({ status: 401 });
  await expect(cliente.consultarBarreira()).rejects.toMatchObject({ status: 401 });
  expect(chamadas.filter((c) => c === 'POST /api/auth/renovar')).toHaveLength(1);
  expect(chamadas.filter((c) => c === 'GET /api/cadastro/barreira')).toHaveLength(3);
  cliente.limpar();
});

it('renovação recusada (sessão encerrada) devolve o 401 original sem repetir', async () => {
  const { cliente, chamadas } = await montar({ renovar: recusa, barreira: recusa });
  await expect(cliente.consultarBarreira()).rejects.toMatchObject({ status: 401 });
  await expect(cliente.consultarBarreira()).rejects.toMatchObject({ status: 401 });
  expect(chamadas).toEqual([
    'GET /api/sessao',
    'GET /api/cadastro/barreira',
    'POST /api/auth/renovar',
    'GET /api/cadastro/barreira',
  ]);
  cliente.limpar();
});

it('com a renovação desligada, o 401 segue como antes', async () => {
  const chamadas: string[] = [];
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    chamadas.push(`${init.method} ${url.pathname}`);
    if (url.pathname === '/api/sessao') return envelope(sessao);
    return recusa();
  });
  const { ClienteFFCM } = await import('./api.js');
  const cliente = new ClienteFFCM();
  await cliente.consultarSessao();
  await expect(cliente.consultarBarreira()).rejects.toMatchObject({ status: 401 });
  expect(chamadas).toEqual(['GET /api/sessao', 'GET /api/cadastro/barreira']);
});

it('leitura que saiu antes de uma renovação concluída repete sem renovar de novo', async () => {
  let leituras = 0;
  let liberar!: () => void;
  const portao = new Promise<void>((r) => {
    liberar = r;
  });
  const { cliente, chamadas } = await montar({
    renovar: () => envelope({ expira_em: Math.floor(Date.now() / 1000) + 900, renovado: true }),
    barreira: () => {
      leituras += 1;
      if (leituras === 1) return recusa();
      // A 2ª saiu com o cookie antigo; a recusa dela chega depois da renovação.
      if (leituras === 2) return portao.then(recusa);
      return envelope(barreira);
    },
  });
  const primeira = cliente.consultarBarreira();
  const segunda = cliente.consultarBarreira();
  await expect(primeira).resolves.toEqual(barreira);
  liberar();
  await expect(segunda).resolves.toEqual(barreira);
  expect(chamadas.filter((c) => c === 'POST /api/auth/renovar')).toHaveLength(1);
  cliente.limpar();
});

it('aba reaberta depois do exp: renova com o id guardado e confirma a sessão', async () => {
  let consultas = 0;
  const chamadas: string[] = [];
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    chamadas.push(`${init.method} ${url.pathname}`);
    if (url.pathname === '/api/sessao') return ++consultas === 1 ? recusa() : envelope(sessao);
    if (url.pathname === '/api/auth/renovar') {
      expect(new Headers(init.headers).get('x-sessao')).toBe(sessao.session_id);
      return envelope({ expira_em: Math.floor(Date.now() / 1000) + 900, renovado: true });
    }
    throw new Error(`inesperado ${url.pathname}`);
  });
  const { ClienteFFCM, ligarRenovacaoSessao } = await import('./api.js');
  ligarRenovacaoSessao(true);
  const cliente = new ClienteFFCM();
  await expect(cliente.consultarSessao()).resolves.toMatchObject({
    session_id: sessao.session_id,
  });
  expect(chamadas).toEqual(['GET /api/sessao', 'POST /api/auth/renovar', 'GET /api/sessao']);
  cliente.limpar();
});

it('aba reaberta com sessão encerrada: uma renovação recusada e volta ao login', async () => {
  const chamadas: string[] = [];
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    chamadas.push(`${init.method} ${url.pathname}`);
    return recusa();
  });
  const { ClienteFFCM, ligarRenovacaoSessao } = await import('./api.js');
  ligarRenovacaoSessao(true);
  const cliente = new ClienteFFCM();
  await expect(cliente.consultarSessao()).rejects.toMatchObject({ status: 401 });
  expect(chamadas).toEqual(['GET /api/sessao', 'POST /api/auth/renovar']);
});

it('saída com o token vencido renova uma vez e encerra a sessão no servidor', async () => {
  const chamadas: string[] = [];
  let saidas = 0;
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    chamadas.push(`${init.method} ${url.pathname}`);
    if (url.pathname === '/api/sessao') return envelope(sessao);
    if (url.pathname === '/api/auth/renovar')
      return envelope({ expira_em: Math.floor(Date.now() / 1000) + 900, renovado: true });
    if (url.pathname === '/api/sessao/sair')
      return ++saidas === 1
        ? recusa()
        : envelope({ encerrada_localmente: true, pendencia_externa: false });
    throw new Error(`inesperado ${url.pathname}`);
  });
  const { ClienteFFCM, ligarRenovacaoSessao } = await import('./api.js');
  ligarRenovacaoSessao(true);
  const cliente = new ClienteFFCM();
  await cliente.consultarSessao();
  await expect(cliente.sair()).resolves.toMatchObject({ encerrada_localmente: true });
  expect(chamadas).toEqual([
    'GET /api/sessao',
    'POST /api/sessao/sair',
    'POST /api/auth/renovar',
    'POST /api/sessao/sair',
  ]);
});

// Decisão de 06/12/2026: ninguém perde o que digitou.
const PACIENTE = '30000000-0000-4000-8000-000000000003';
const CHAVE = 'chave-idempotencia-ficticia-0001';

async function montarEscrita(roteiro: {
  renovar: () => Response;
  escrita: (init: RequestInit) => Response;
  barreira?: () => Response;
}) {
  const chamadas: string[] = [];
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    chamadas.push(`${init.method} ${url.pathname}`);
    if (url.pathname === '/api/sessao') return envelope(sessao);
    if (url.pathname === '/api/auth/renovar') return roteiro.renovar();
    if (url.pathname === '/api/cadastro/barreira') return (roteiro.barreira ?? recusa)();
    return roteiro.escrita(init);
  });
  const api = await import('./api.js');
  api.ligarRenovacaoSessao(true);
  const cliente = new api.ClienteFFCM();
  await cliente.consultarSessao();
  return { api, cliente, chamadas };
}
const renovada = (segundos = 900) =>
  envelope({ expira_em: Math.floor(Date.now() / 1000) + segundos, renovado: true });
const etapaGravada = () => envelope({ etapa: 'planejamento', versao: 2 });
type Cliente = InstanceType<Awaited<typeof import('./api.js')>['ClienteFFCM']>;
const registrar = (cliente: Cliente) =>
  cliente.registrarEtapa(
    PACIENTE,
    { etapa: 'planejamento', versao_esperada: 1 },
    CHAVE,
    new AbortController().signal,
  );

it('escrita com chave de idempotência: renova e repete UMA vez com a mesma chave', async () => {
  const chaves: (string | null)[] = [];
  let escritas = 0;
  const { cliente, chamadas } = await montarEscrita({
    renovar: () => renovada(),
    escrita: (init) => {
      chaves.push(new Headers(init.headers).get('x-chave-idempotencia'));
      return ++escritas === 1 ? recusa() : etapaGravada();
    },
  });
  await expect(registrar(cliente)).resolves.toEqual({ etapa: 'planejamento', versao: 2 });
  expect(chamadas.filter((c) => c === 'POST /api/auth/renovar')).toHaveLength(1);
  expect(chaves).toEqual([CHAVE, CHAVE]);
  cliente.limpar();
});

it('escrita com chave recusada de novo depois de renovar: não repete outra vez', async () => {
  const { cliente, chamadas } = await montarEscrita({
    renovar: () => renovada(),
    escrita: recusa,
  });
  const erro = await registrar(cliente).catch((e: unknown) => e);
  expect((await import('./api.js')).exigeNovoAcesso(erro)).toBe(true);
  expect(chamadas.filter((c) => c.startsWith('POST /api/casos/'))).toHaveLength(2);
  expect(chamadas.filter((c) => c === 'POST /api/auth/renovar')).toHaveLength(1);
  cliente.limpar();
});

it('escrita sem chave: renova, não repete, avisa e não pede nova entrada', async () => {
  const { api, cliente, chamadas } = await montarEscrita({
    renovar: () => renovada(),
    escrita: recusa,
  });
  const erro = await cliente.reconhecerBarreira({ comando_id: id }).catch((e: unknown) => e);
  expect(erro).toMatchObject({ codigo: api.CODIGO_SESSAO_RENOVADA });
  expect(api.mensagemFalha(erro)).toBe('Sua sessão foi renovada, envie de novo.');
  expect(api.exigeNovoAcesso(erro)).toBe(false);
  expect(api.resultadoIncerto(erro)).toBe(false);
  expect(chamadas.filter((c) => c.endsWith('/reconhecer'))).toHaveLength(1);
  expect(chamadas.filter((c) => c === 'POST /api/auth/renovar')).toHaveLength(1);
  // A sessão segue confirmada: a próxima leitura sai normalmente.
  expect(cliente.sessaoPresumida()).toBe(sessao.session_id);
  cliente.limpar();
});

it('escrita com a renovação recusada (sessão acabou): segue o 401 e pede nova entrada', async () => {
  const { api, cliente } = await montarEscrita({ renovar: recusa, escrita: recusa });
  const erro = await cliente.reconhecerBarreira({ comando_id: id }).catch((e: unknown) => e);
  expect(api.exigeNovoAcesso(erro)).toBe(true);
});

it('escrita com o token a menos de 3 min do fim: renova ANTES de enviar', async () => {
  let leituras = 0;
  const { cliente, chamadas } = await montarEscrita({
    // A primeira renovação (pela leitura) devolve um exp perto; a de antes da escrita, longe.
    renovar: () =>
      chamadas.filter((c) => c === 'POST /api/auth/renovar').length === 1
        ? renovada(100)
        : renovada(),
    barreira: () => (++leituras === 1 ? recusa() : envelope(barreira)),
    escrita: () => etapaGravada(),
  });
  await cliente.consultarBarreira();
  await expect(registrar(cliente)).resolves.toEqual({ etapa: 'planejamento', versao: 2 });
  const depoisDaLeitura = chamadas.slice(chamadas.lastIndexOf('GET /api/cadastro/barreira') + 1);
  expect(depoisDaLeitura).toEqual(['POST /api/auth/renovar', `POST /api/casos/${PACIENTE}/etapa`]);
  cliente.limpar();
});

describe('sessão familiar dedicada (R3-1)', () => {
  const familia = {
    session_id: '20000000-0000-4000-8000-000000000009',
    usuario: { id, perfil: 'familia', ativo: true, versao: 1 },
    capacidades: ['consultar_pacientes_vinculados'],
  };
  beforeEach(() => {
    sessionStorage.clear();
    sessionStorage.setItem('modo-acesso', 'familiar');
    sessionStorage.setItem('fluxo-familiar', 'FFFFFFFFFFFFFFFFFFFFFF');
    sessionStorage.setItem('sessao-familiar', familia.session_id);
  });

  async function montarFamilia(roteiro: Record<string, () => Response>) {
    const chamadas: string[] = [];
    const contagem = new Map<string, number>();
    vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
      const chave = `${init.method} ${url.pathname}`;
      chamadas.push(chave);
      contagem.set(chave, (contagem.get(chave) ?? 0) + 1);
      if (url.pathname === '/api/auth/renovar') {
        expect(new Headers(init.headers).get('x-sessao')).toBe(familia.session_id);
        expect(new Headers(init.headers).get('x-fluxo')).toBe('FFFFFFFFFFFFFFFFFFFFFF');
        return renovada();
      }
      const resposta = roteiro[chave];
      if (!resposta) throw new Error(`inesperado ${chave}`);
      return resposta();
    });
    const api = await import('./api.js');
    api.ligarRenovacaoSessao(true);
    return { api, chamadas, contagem };
  }

  it('reabertura com o token vencido renova com o id da família e confirma', async () => {
    let n = 0;
    const { api, chamadas } = await montarFamilia({
      'GET /api/familiar/sessao': () => (++n === 1 ? recusa() : envelope(familia)),
    });
    const cliente = new api.ClienteFFCM();
    await expect(cliente.consultarSessaoFamiliar()).resolves.toMatchObject({
      session_id: familia.session_id,
    });
    expect(chamadas).toEqual([
      'GET /api/familiar/sessao',
      'POST /api/auth/renovar',
      'GET /api/familiar/sessao',
    ]);
    cliente.limpar();
  });

  it('leitura familiar recusada renova uma vez e repete', async () => {
    let n = 0;
    const { api, chamadas } = await montarFamilia({
      'GET /api/familiar/sessao': () => envelope(familia),
      'GET /api/familiar/pacientes': () =>
        ++n === 1 ? recusa() : envelope({ itens: [], proximo_cursor: null }),
    });
    const cliente = new api.ClienteFFCM();
    await cliente.consultarSessaoFamiliar();
    await cliente.listarPacientes();
    expect(chamadas.slice(1)).toEqual([
      'GET /api/familiar/pacientes',
      'POST /api/auth/renovar',
      'GET /api/familiar/pacientes',
    ]);
    cliente.limpar();
  });

  it('saída familiar com o token vencido renova e encerra', async () => {
    let n = 0;
    const { api, chamadas } = await montarFamilia({
      'GET /api/familiar/sessao': () => envelope(familia),
      'POST /api/familiar/sessao/sair': () =>
        ++n === 1 ? recusa() : envelope({ encerrada_localmente: true, pendencia_externa: false }),
    });
    const cliente = new api.ClienteFFCM();
    await cliente.consultarSessaoFamiliar();
    await expect(cliente.sairFamiliar()).resolves.toMatchObject({ encerrada_localmente: true });
    expect(chamadas.slice(1)).toEqual([
      'POST /api/familiar/sessao/sair',
      'POST /api/auth/renovar',
      'POST /api/familiar/sessao/sair',
    ]);
  });
});
