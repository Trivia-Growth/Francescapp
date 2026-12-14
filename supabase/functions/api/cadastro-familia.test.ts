import { describe, expect, it, vi } from 'vitest';
import * as autenticacao from '../../../netlify/functions/_shared/auth-nativo/autenticacao-pedido.ts';
import * as cofreNativo from '../../../netlify/functions/_shared/cofre-nativo.ts';
import {
  caminhoAlteracoesCadastroFamilia,
  caminhoCadastroFamilia,
  nomePreferenciaFamiliaSchema,
} from '../../../packages/contracts/src/cadastro-familia.ts';
import { type CodigoErro, mensagensErro } from '../../../packages/contracts/src/erros.ts';
import { criarCifraAutenticada } from '../_shared/cifra-autenticada.ts';
import * as dependenciasEdge from '../_shared/edge/dependencias-edge.ts';
import {
  type EntradaBancoCadastroFamilia,
  criarRotaCadastroFamilia,
  executarCadastroFamilia,
} from './cadastro-familia.ts';

const pacienteId = '21000000-0000-4000-8000-000000000001';
const sessao = '21000000-0000-4000-8000-000000000002';
const comandoId = '21000000-0000-4000-8000-000000000003';
const instante = '2026-12-14T15:00:00Z';
const cofre = () =>
  criarCifraAutenticada({
    keyIdAtiva: 'teste-efemera',
    chavesDeCifra: { 'teste-efemera': crypto.getRandomValues(new Uint8Array(32)) },
    chaveHmac: crypto.getRandomValues(new Uint8Array(32)),
  });
const aadPaciente = {
  tabela: 'cadastro.paciente',
  registro_id: pacienteId,
  campo: 'nome_preferencia',
  formato: 1,
} as const;
const aadHistorico = (id: string, campo: 'valor_anterior' | 'valor_novo') =>
  ({
    tabela: 'cadastro.alteracao_cadastro_familia',
    paciente_id: pacienteId,
    registro_id: id,
    campo,
    formato: 1,
  }) as const;
type Banco = (entrada: EntradaBancoCadastroFamilia) => Promise<unknown>;

describe('a família corrige o nome de preferência (2C-1)', () => {
  it('cifra o cadastro e o histórico em domínios separados, a partir do vazio', async () => {
    const cifra = cofre();
    const banco = vi.fn<Banco>().mockResolvedValueOnce({
      paciente_id: pacienteId,
      versao: 3,
      nome_preferencia: null,
      ultima_alteracao: null,
    });
    banco.mockImplementationOnce(async (cmd) => {
      if (cmd.acao !== 'alterar') throw new Error('[TESTE] Esperava alterar.');
      return {
        alteracao: { id: cmd.id, valor_novo: cmd.valor_novo, repeticao: false },
        paciente_id: pacienteId,
        versao: 4,
        nome_preferencia: cmd.valor,
        ultima_alteracao: { tipo: 'familia', em: instante, por_voce: true },
      };
    });
    const estado = await executarCadastroFamilia(
      {
        acao: 'alterar',
        campo: 'nome_preferencia',
        valor: '[TESTE] Juca 🙂',
        versao_esperada: 3,
        comando_id: comandoId,
      },
      pacienteId,
      cifra,
      banco,
    );
    expect(estado).toEqual({
      paciente_id: pacienteId,
      versao: 4,
      nome_preferencia: '[TESTE] Juca 🙂',
      ultima_alteracao: { tipo: 'familia', em: instante, por_voce: true },
    });
    const cmd = banco.mock.calls[1]?.[0];
    if (cmd?.acao !== 'alterar') throw new Error('[TESTE] Gravação ausente.');
    expect(cmd.valor_anterior).toBeNull();
    expect(cmd.versao_esperada).toBe(3);
    expect(cmd.comando_id).toBe(comandoId);
    // Cada envelope só abre no próprio domínio: o do cadastro não vale como histórico e o
    // valor novo não vale como anterior.
    await expect(cifra.decifrar(cmd.valor, aadPaciente)).resolves.toBe('[TESTE] Juca 🙂');
    await expect(cifra.decifrar(cmd.valor_novo, aadHistorico(cmd.id, 'valor_novo'))).resolves.toBe(
      '[TESTE] Juca 🙂',
    );
    await expect(cifra.decifrar(cmd.valor, aadHistorico(cmd.id, 'valor_novo'))).rejects.toThrow();
    await expect(
      cifra.decifrar(cmd.valor_novo, aadHistorico(cmd.id, 'valor_anterior')),
    ).rejects.toThrow();
    await expect(
      cifra.decifrar(cmd.valor_novo, aadHistorico(comandoId, 'valor_novo')),
    ).rejects.toThrow();
  });

  it('guarda o valor vigente como anterior e recusa replay do mesmo comando com outro texto', async () => {
    const cifra = cofre();
    const vigente = await cifra.cifrar('[TESTE] Antigo', aadPaciente);
    const idAnterior = '21000000-0000-4000-8000-0000000000aa';
    const outroTexto = await cifra.cifrar('[TESTE] Outro', aadHistorico(idAnterior, 'valor_novo'));
    const estado = {
      paciente_id: pacienteId,
      versao: 5,
      nome_preferencia: vigente,
      ultima_alteracao: null,
    };
    const banco = vi
      .fn<Banco>()
      .mockResolvedValueOnce(estado)
      .mockResolvedValueOnce({
        ...estado,
        alteracao: { id: idAnterior, valor_novo: outroTexto, repeticao: true },
      });
    await expect(
      executarCadastroFamilia(
        {
          acao: 'alterar',
          campo: 'nome_preferencia',
          valor: '[TESTE] Novo',
          versao_esperada: 5,
          comando_id: comandoId,
        },
        pacienteId,
        cifra,
        banco,
      ),
    ).rejects.toMatchObject({ codigo: 'conflito_idempotencia' });
    const cmd = banco.mock.calls[1]?.[0];
    if (cmd?.acao !== 'alterar' || !cmd.valor_anterior)
      throw new Error('[TESTE] Anterior ausente.');
    await expect(
      cifra.decifrar(cmd.valor_anterior, aadHistorico(cmd.id, 'valor_anterior')),
    ).resolves.toBe('[TESTE] Antigo');
  });

  it('propaga a recusa do banco sem decifrar nada', async () => {
    const real = cofre();
    const decifrar = vi.fn(real.decifrar);
    const cifra = { cifrar: real.cifrar, decifrar };
    const banco = vi.fn<Banco>().mockResolvedValue({ erro: { codigo: 'sem_permissao' } });
    await expect(
      executarCadastroFamilia({ acao: 'consultar' }, pacienteId, cifra, banco),
    ).rejects.toMatchObject({
      codigo: 'sem_permissao',
    });
    expect(decifrar).not.toHaveBeenCalled();
  });

  it('recusa resposta de outro caso', async () => {
    const banco = vi.fn<Banco>().mockResolvedValue({
      paciente_id: comandoId,
      versao: 1,
      nome_preferencia: null,
      ultima_alteracao: null,
    });
    await expect(
      executarCadastroFamilia({ acao: 'consultar' }, pacienteId, cofre(), banco),
    ).rejects.toMatchObject({
      codigo: 'servico_indisponivel',
    });
  });
});

describe('a equipe desfaz a alteração da família (2C-1)', () => {
  it('devolve o anterior ao cadastro e guarda o valor da família como anterior da reversão', async () => {
    const cifra = cofre();
    const origem = '21000000-0000-4000-8000-0000000000bb';
    const item = {
      id: origem,
      campo: 'nome_preferencia',
      tipo: 'familia',
      criado_em: instante,
      valor_anterior: await cifra.cifrar('[TESTE] Antes', aadHistorico(origem, 'valor_anterior')),
      valor_novo: await cifra.cifrar('[TESTE] Da família', aadHistorico(origem, 'valor_novo')),
      desfeita: false,
      pode_desfazer: true,
    };
    const banco = vi.fn<Banco>().mockResolvedValueOnce({ itens: [item] });
    banco.mockImplementationOnce(async (cmd) => {
      if (cmd.acao !== 'desfazer' || !cmd.valor_novo) throw new Error('[TESTE] Esperava desfazer.');
      return {
        alteracao: { id: cmd.id, valor_novo: cmd.valor_novo, repeticao: false },
        itens: [
          {
            ...item,
            id: cmd.id,
            tipo: 'reversao',
            valor_anterior: cmd.valor_anterior,
            valor_novo: cmd.valor_novo,
            pode_desfazer: false,
          },
          { ...item, desfeita: true, pode_desfazer: false },
        ],
      };
    });
    const historico = await executarCadastroFamilia(
      { acao: 'desfazer', alteracao_id: origem, comando_id: comandoId },
      pacienteId,
      cifra,
      banco,
    );
    expect(
      historico.itens.map((i) => [i.tipo, i.valor_anterior, i.valor_novo, i.desfeita]),
    ).toEqual([
      ['reversao', '[TESTE] Da família', '[TESTE] Antes', false],
      ['familia', '[TESTE] Antes', '[TESTE] Da família', true],
    ]);
    const cmd = banco.mock.calls[1]?.[0];
    if (cmd?.acao !== 'desfazer' || !cmd.valor) throw new Error('[TESTE] Reversão ausente.');
    await expect(cifra.decifrar(cmd.valor, aadPaciente)).resolves.toBe('[TESTE] Antes');
  });

  it('restaura o vazio quando a família partiu do vazio', async () => {
    const cifra = cofre();
    const origem = '21000000-0000-4000-8000-0000000000cc';
    const banco = vi
      .fn<Banco>()
      .mockResolvedValueOnce({
        itens: [
          {
            id: origem,
            campo: 'nome_preferencia',
            tipo: 'familia',
            criado_em: instante,
            valor_anterior: null,
            valor_novo: await cifra.cifrar('[TESTE] Juca', aadHistorico(origem, 'valor_novo')),
            desfeita: false,
            pode_desfazer: true,
          },
        ],
      })
      .mockResolvedValueOnce({ itens: [] });
    await executarCadastroFamilia(
      { acao: 'desfazer', alteracao_id: origem, comando_id: comandoId },
      pacienteId,
      cifra,
      banco,
    );
    const cmd = banco.mock.calls[1]?.[0];
    if (cmd?.acao !== 'desfazer') throw new Error('[TESTE] Reversão ausente.');
    expect(cmd.valor).toBeNull();
    expect(cmd.valor_novo).toBeNull();
    expect(cmd.valor_anterior).not.toBeNull();
  });

  it('não desfaz uma reversão nem um item ausente', async () => {
    const banco = vi.fn<Banco>().mockResolvedValue({ itens: [] });
    await expect(
      executarCadastroFamilia(
        { acao: 'desfazer', alteracao_id: comandoId, comando_id: comandoId },
        pacienteId,
        cofre(),
        banco,
      ),
    ).rejects.toMatchObject({ codigo: 'conflito_versao' });
    expect(banco).toHaveBeenCalledTimes(1);
  });
});

describe('regra do nome de preferência da família', () => {
  it('normaliza só os espaços e recusa o que confunde a exibição', () => {
    expect(nomePreferenciaFamiliaSchema.parse('  [TESTE]   Ju\u00A0ca  ')).toBe('[TESTE] Ju ca');
    expect(nomePreferenciaFamiliaSchema.safeParse('Ju\u202Eca').success).toBe(false);
    expect(nomePreferenciaFamiliaSchema.safeParse('   ').success).toBe(false);
    expect(nomePreferenciaFamiliaSchema.safeParse('a'.repeat(201)).success).toBe(false);
  });
});

describe('guardas HTTP do cadastro da família', () => {
  const origem = 'https://example.test';
  const familiar = caminhoCadastroFamilia.replace(':paciente_id', pacienteId);
  const equipe = caminhoAlteracoesCadastroFamilia.replace(':paciente_id', pacienteId);
  const fonte = {
    FFCM_APP_ORIGIN: origem,
    FFCM_SUPABASE_URL: 'https://supabase.example.test',
    FFCM_SUPABASE_ANON_KEY: 'chave-ficticia',
  };
  const corpo = JSON.stringify({
    campo: 'nome_preferencia',
    valor: '[TESTE] Juca',
    versao_esperada: 1,
    comando_id: comandoId,
  });
  const cabecalhos = { 'X-Sessao': sessao, Origin: origem, 'Content-Type': 'application/json' };

  async function provarRecusa({
    caminho = familiar,
    metodo = 'POST',
    headers = cabecalhos,
    body = corpo,
    status,
    codigo,
    ligada = true,
  }: {
    caminho?: string;
    metodo?: string;
    headers?: HeadersInit;
    body?: BodyInit | null;
    status: number;
    codigo: CodigoErro;
    ligada?: boolean;
  }) {
    const verificar = vi
      .spyOn(autenticacao, 'verificarTokenAcesso')
      .mockResolvedValue({ estado: 'nao_autenticado' });
    const dependencias = vi
      .spyOn(dependenciasEdge, 'configurarDependenciasEdge')
      .mockImplementation(() => {
        throw new Error('[TESTE] Banco não deveria ser alcançado.');
      });
    const abrirCofre = vi
      .spyOn(cofreNativo, 'carregarCofreNativo')
      .mockRejectedValue(new Error('[TESTE] Cofre não deveria ser alcançado.'));
    const fetch = vi.fn().mockRejectedValue(new Error('[TESTE] I/O inesperado.'));
    vi.stubGlobal('fetch', fetch);
    try {
      const rota = criarRotaCadastroFamilia(
        ligada ? { ...fonte, FFCM_CADASTRO_FAMILIA_ATIVADO: 'true' } : fonte,
      );
      const resposta = await rota(
        new Request(`${origem}${caminho}`, {
          method: metodo,
          headers,
          body: metodo === 'GET' ? null : body,
        }),
      );
      expect(resposta.status).toBe(status);
      expect(resposta.headers.get('cache-control')).toBe('private, no-store');
      expect(resposta.headers.has('set-cookie')).toBe(false);
      expect(await resposta.json()).toEqual({
        erro: { codigo, mensagem: mensagensErro[codigo] },
        request_id: expect.any(String),
      });
      expect(verificar).not.toHaveBeenCalled();
      expect(dependencias).not.toHaveBeenCalled();
      expect(abrirCofre).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  }

  it.each([familiar, equipe])('desligada responde 404 antes de autenticar (%s)', (caminho) =>
    provarRecusa({ caminho, metodo: 'GET', ligada: false, status: 404, codigo: 'nao_encontrado' }),
  );
  it.each(['PUT', 'DELETE'])('recusa o método %s', (metodo) =>
    provarRecusa({ metodo, status: 404, codigo: 'nao_encontrado' }),
  );
  it('recusa query string', () =>
    provarRecusa({ caminho: `${familiar}?valor=1`, status: 422, codigo: 'entrada_invalida' }));
  it('recusa x-sessao ausente', () =>
    provarRecusa({
      headers: { Origin: origem, 'Content-Type': 'application/json' },
      status: 401,
      codigo: 'nao_autenticado',
    }));
  it('recusa POST de outra origem ou sem origem', async () => {
    await provarRecusa({
      headers: { ...cabecalhos, Origin: 'https://outra.example.test' },
      status: 403,
      codigo: 'sem_permissao',
    });
    await provarRecusa({
      headers: { 'X-Sessao': sessao, 'Content-Type': 'application/json' },
      status: 403,
      codigo: 'sem_permissao',
    });
  });
  it.each([
    [
      'nome civil',
      { campo: 'nome', valor: '[TESTE] X', versao_esperada: 1, comando_id: comandoId },
    ],
    [
      'nascimento junto',
      {
        campo: 'nome_preferencia',
        valor: '[TESTE] X',
        versao_esperada: 1,
        comando_id: comandoId,
        data_nascimento: '2010-01-01',
      },
    ],
    [
      'valor vazio',
      { campo: 'nome_preferencia', valor: '   ', versao_esperada: 1, comando_id: comandoId },
    ],
    [
      'acima de 200',
      {
        campo: 'nome_preferencia',
        valor: 'a'.repeat(201),
        versao_esperada: 1,
        comando_id: comandoId,
      },
    ],
    ['sem comando', { campo: 'nome_preferencia', valor: '[TESTE] X', versao_esperada: 1 }],
    ...['\u202E', '\u200B', '\n', '\t', '\u2028', '\u2029', '\u0000'].map(
      (marca) =>
        [
          `caractere ${JSON.stringify(marca)}`,
          {
            campo: 'nome_preferencia',
            valor: `[TESTE] Ju${marca}ca`,
            versao_esperada: 1,
            comando_id: comandoId,
          },
        ] as const,
    ),
  ])('recusa corpo da família com %s antes de autenticar', (_nome, entrada) =>
    provarRecusa({ body: JSON.stringify(entrada), status: 422, codigo: 'entrada_invalida' }),
  );
  it('recusa desfazer com campo a mais', () =>
    provarRecusa({
      caminho: equipe,
      body: JSON.stringify({ alteracao_id: comandoId, comando_id: comandoId, valor: 'x' }),
      status: 422,
      codigo: 'entrada_invalida',
    }));
  it('recusa POST sem JSON', () =>
    provarRecusa({
      headers: { ...cabecalhos, 'Content-Type': 'text/plain' },
      status: 422,
      codigo: 'entrada_invalida',
    }));
});
