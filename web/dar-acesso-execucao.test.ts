/* FR-125 · execução do assistente "Dar acesso a alguém" com dublês das portas.
 *
 * Prova a ORDEM e as paradas (o que é enviado, quando se pergunta, quando se para), não a
 * autorização: quem autoriza é o servidor, provado na prova conectada e nas suítes de banco
 * das rotas reaproveitadas. Dados fictícios. */
import { describe, expect, it, vi } from 'vitest';
import type { Acesso } from '../packages/contracts/src/acessos.js';
import { FalhaApi } from './api.js';
import {
  chaveOperacaoAcesso,
  conferirOperacaoGuardada,
  criarPortaConta,
  executarPlano,
  type PlanoAcesso,
  type PortasExecucao,
  procurarConta,
} from './dar-acesso-execucao.js';

const CASO_A = { id: '40000000-0000-4000-8000-0000000000a1', nome: 'Gabriel Fictício' };
const CASO_B = { id: '40000000-0000-4000-8000-0000000000b2', nome: 'Marina Fictícia' };
const PESSOA = '20000000-0000-4000-8000-000000000009';
const IDENTIDADE = {
  usuario_id: '10000000-0000-4000-8000-000000000001',
  session_id: '30000000-0000-4000-8000-000000000001',
};

type Pendente = {
  acesso_id: string | null;
  paciente_id: string;
  resultado: 'confirmada' | 'cancelada';
};

/** Barreira de acesso a caso fingida, com a regra que importa aqui: só libera depois de
 *  encerrar/reconhecer e de uma consulta limpa; criar deixa o próprio resultado pendente. */
function cicloAcessoFalso(inicial: { reserva?: boolean; pendente?: Pendente } = {}) {
  // Protocolo real: depois de criar, a reserva fica CONFIRMADA e o recibo só aparece depois
  // de encerrar; reserva ABERTA é envio em voo (outra aba).
  let reserva: 'aberta' | 'confirmada' | null = inicial.reserva ? 'aberta' : null;
  let pendente: Pendente | null = inicial.pendente ?? null;
  let recibo: Pendente | null = null;
  let cercado = false;
  let liberado = false;
  let n = 0;
  const criar = vi.fn(async (paciente: string) => {
    if (!liberado) throw new Error('Acesso bloqueado');
    liberado = false;
    n += 1;
    const id = `50000000-0000-4000-8000-00000000000${n}`;
    reserva = 'confirmada';
    recibo = { acesso_id: id, paciente_id: paciente, resultado: 'confirmada' };
    return { id };
  });
  const ciclo = {
    consultar: vi.fn(async () => ({
      epoca: 1,
      reserva: reserva ? { id: '60000000-0000-4000-8000-000000000001', estado: reserva } : null,
      resultado_pendente: pendente
        ? {
            recibo_id: '70000000-0000-4000-8000-000000000001',
            reserva_id: '60000000-0000-4000-8000-000000000001',
            acao: 'conceder',
            versao_esperada: null,
            ...pendente,
          }
        : null,
    })),
    encerrar: vi.fn(async () => {
      const estado = reserva === 'confirmada' ? 'confirmada' : 'vazia';
      if (reserva === 'confirmada') pendente = recibo;
      reserva = null;
      recibo = null;
      cercado = true;
      return estado;
    }),
    reconhecer: vi.fn(async () => {
      pendente = null;
      cercado = true;
      return 'reconhecido';
    }),
    liberar: vi.fn(() => {
      if (!cercado || reserva || pendente) throw new Error('Acesso bloqueado');
      cercado = false;
      liberado = true;
    }),
    criar,
    revogar: vi.fn(),
  };
  return ciclo;
}

const conta = (estado: Acesso['estado'], extra: Partial<Acesso> = {}): Acesso =>
  ({
    operacao_id: '80000000-0000-4000-8000-000000000001',
    usuario_id: PESSOA,
    nome: 'Ana Fictícia',
    email: 'ana@example.test',
    funcao: 'profissional',
    metodo: 'interno',
    estado,
    criado_em: '2026-12-06T12:00:00.000Z',
    criado_por_usuario_id: IDENTIDADE.usuario_id,
    ...extra,
  }) as Acesso;

const novaInterna: PlanoAcesso = {
  tipo: 'nova',
  nome: 'Ana Fictícia',
  email: 'ana@example.test',
  perfil: 'profissional',
  entrada: 'interno',
  senha: 'senha-ficticia-longa',
  casos: [CASO_A, CASO_B],
  motivo: 'Plantões de sábado',
};

function portas(extra: Partial<PortasExecucao>): PortasExecucao {
  return {
    perguntar: vi.fn(async () => true),
    novoId: () => '80000000-0000-4000-8000-000000000001',
    ...extra,
  };
}

describe('executarPlano', () => {
  it('cria a conta interna e liga os casos sem perguntar nada quando não há pendência', async () => {
    const ciclo = cicloAcessoFalso();
    const criarConta = vi.fn(async () => conta('aguardando_confirmacao_email'));
    const p = portas({ criarConta, cicloAcesso: ciclo as never });
    const r = await executarPlano(novaInterna, p);

    expect(criarConta).toHaveBeenCalledWith(
      expect.objectContaining({
        metodo: 'interno',
        funcao: 'profissional',
        senha: 'senha-ficticia-longa',
      }),
    );
    expect(ciclo.criar.mock.calls.map(([caso, dados]) => [caso, dados])).toEqual([
      [CASO_A.id, { usuario_id: PESSOA, motivo: 'Plantões de sábado' }],
      [CASO_B.id, { usuario_id: PESSOA, motivo: 'Plantões de sábado' }],
    ]);
    // Versão G: o próprio resultado é reconhecido, sem pergunta.
    expect(p.perguntar).not.toHaveBeenCalled();
    expect(ciclo.reconhecer).toHaveBeenCalledTimes(2);
    expect(r.passos.map((passo) => passo.situacao)).toEqual(['feito', 'feito', 'feito']);
  });

  it('pergunta pelo resultado alheio, com o nome do caso, e "não" para tudo sem enviar', async () => {
    const ciclo = cicloAcessoFalso({
      pendente: {
        acesso_id: '50000000-0000-4000-8000-0000000000ff',
        paciente_id: CASO_B.id,
        resultado: 'confirmada',
      },
    });
    const perguntar = vi.fn(async () => false);
    const r = await executarPlano(
      {
        tipo: 'profissional_existente',
        usuarioId: PESSOA,
        rotulo: 'Ana',
        casos: [CASO_A, CASO_B],
        motivo: 'm',
      },
      portas({ cicloAcesso: ciclo as never, perguntar }),
    );
    expect(perguntar).toHaveBeenCalledWith(
      expect.objectContaining({ titulo: expect.stringContaining('Marina Fictícia') }),
      undefined,
    );
    expect(ciclo.criar).not.toHaveBeenCalled();
    expect(ciclo.reconhecer).not.toHaveBeenCalled();
    expect(r.passos[0]?.situacao).toBe('nao_feito');
  });

  it('resultado pendente de outro caso não é reconhecido sozinho, mesmo com o acesso_id certo', async () => {
    // Achado da revisão: o reconhecimento automático confere ação e caso, não só o id.
    const { liberarBarreiraAcesso } = await import('./dar-acesso-execucao.js');
    const ciclo = cicloAcessoFalso({
      pendente: {
        acesso_id: '50000000-0000-4000-8000-000000000001',
        paciente_id: CASO_B.id,
        resultado: 'confirmada',
      },
    });
    const perguntar = vi.fn(async () => false);
    await expect(
      liberarBarreiraAcesso(ciclo as never, {
        nosso: { acesso: '50000000-0000-4000-8000-000000000001', caso: CASO_A.id },
        casos: [CASO_A, CASO_B],
        perguntar,
      }),
    ).rejects.toBeInstanceOf(Error);
    expect(perguntar).toHaveBeenCalledTimes(1);
    expect(ciclo.reconhecer).not.toHaveBeenCalled();
  });

  it('reserva aberta em outra aba vira pergunta concreta antes de encerrar', async () => {
    const ciclo = cicloAcessoFalso({ reserva: true });
    const perguntar = vi.fn(async () => true);
    const r = await executarPlano(
      {
        tipo: 'profissional_existente',
        usuarioId: PESSOA,
        rotulo: 'Ana',
        casos: [CASO_A],
        motivo: 'm',
      },
      portas({ cicloAcesso: ciclo as never, perguntar }),
    );
    expect(perguntar).toHaveBeenCalledTimes(1);
    expect(perguntar.mock.calls[0]?.[0]).toMatchObject({ acao: 'Encerrar e seguir' });
    expect(r.passos[0]?.situacao).toBe('feito');
  });

  it('para no primeiro resultado incerto e não repete nem segue', async () => {
    const ciclo = cicloAcessoFalso();
    ciclo.criar.mockImplementationOnce(async () => {
      throw new FalhaApi('pendencia_externa', 0);
    });
    const r = await executarPlano(
      {
        tipo: 'profissional_existente',
        usuarioId: PESSOA,
        rotulo: 'Ana',
        casos: [CASO_A, CASO_B],
        motivo: 'm',
      },
      portas({ cicloAcesso: ciclo as never }),
    );
    expect(ciclo.criar).toHaveBeenCalledTimes(1);
    expect(r.passos.map((passo) => passo.situacao)).toEqual(['incerto', 'nao_feito']);
  });

  it('Google e Família novas: cria a conta e deixa os casos para depois, sem tocar na barreira', async () => {
    for (const plano of [
      { ...novaInterna, entrada: 'google_workspace' as const, senha: undefined },
      { ...novaInterna, perfil: 'familia' as const },
    ]) {
      const ciclo = cicloAcessoFalso();
      const vincularFamilia = vi.fn();
      const criarConta = vi.fn(async () =>
        conta(plano.entrada === 'interno' ? 'aguardando_confirmacao_email' : 'aguardando_google'),
      );
      const r = await executarPlano(
        plano,
        portas({ criarConta, cicloAcesso: ciclo as never, vincularFamilia }),
      );
      expect(ciclo.consultar).not.toHaveBeenCalled();
      expect(vincularFamilia).not.toHaveBeenCalled();
      expect(r.passos.map((passo) => passo.id)).toEqual(['conta']);
      expect(r.casosAdiados).toEqual([CASO_A, CASO_B]);
    }
  });

  it('Financeiro por Google sai pelo convite de equipe com perfil Financeiro', async () => {
    const consulta = { epoca: 1, reserva: null, resultado_pendente: null };
    const cicloEquipe = {
      consultar: vi.fn(async () => consulta),
      encerrar: vi.fn(async () => 'vazia'),
      reconhecer: vi.fn(),
      liberar: vi.fn(),
      criar: vi.fn(async () => ({ id: '90000000-0000-4000-8000-000000000001', usuario_id: null })),
    };
    const criarConta = vi.fn();
    const r = await executarPlano(
      {
        ...novaInterna,
        perfil: 'financeiro',
        entrada: 'google_workspace',
        senha: undefined,
        casos: [],
      },
      portas({ criarConta, cicloEquipe: cicloEquipe as never }),
    );
    expect(criarConta).not.toHaveBeenCalled();
    expect(cicloEquipe.criar).toHaveBeenCalledWith({
      nome: 'Ana Fictícia',
      email: 'ana@example.test',
      perfil: 'financeiro',
      metodo: 'google_workspace',
      motivo: 'Plantões de sábado',
    });
    expect(r.passos.map((passo) => passo.situacao)).toEqual(['feito']);
  });

  it('família existente: um vínculo por caso, recusa coerente vira frase e para', async () => {
    const vincularFamilia = vi
      .fn()
      .mockResolvedValueOnce({ acesso_id: 'x', repeticao: false })
      .mockRejectedValueOnce(new FalhaApi('nao_encontrado', 404));
    const r = await executarPlano(
      {
        tipo: 'familia_existente',
        email: 'fam@example.test',
        rotulo: 'fam',
        casos: [CASO_A, CASO_B],
        motivo: 'm',
      },
      portas({ vincularFamilia }),
    );
    expect(vincularFamilia).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ paciente_id: CASO_A.id, email: 'fam@example.test' }),
    );
    expect(r.passos.map((passo) => passo.situacao)).toEqual(['feito', 'recusado']);
    expect(r.passos[1]?.detalhe).toMatch(/aceitou o convite ou confirmou o cadastro/);
  });

  it('continua o lote se a família já tinha acesso confirmado ao primeiro caso', async () => {
    const vincularFamilia = vi
      .fn()
      .mockRejectedValueOnce(new FalhaApi('conflito', 409))
      .mockResolvedValueOnce(undefined);
    const resultado = await executarPlano(
      {
        tipo: 'familia_existente',
        rotulo: 'Família fictícia',
        email: 'conta@example.test',
        casos: [CASO_A, CASO_B],
        motivo: 'Assistência',
      },
      portas({ vincularFamilia }),
    );
    expect(resultado.passos.map((passo) => passo.situacao)).toEqual(['ja_tinha_acesso', 'feito']);
    expect(vincularFamilia).toHaveBeenCalledTimes(2);
    expect(vincularFamilia).toHaveBeenLastCalledWith(
      expect.objectContaining({ paciente_id: CASO_B.id }),
    );
  });

  it.each([
    [new FalhaApi('conflito_idempotencia', 409), 'recusado'],
    [new FalhaApi('conflito', 503), 'incerto'],
    [new FalhaApi('resultado_incerto', 503), 'incerto'],
  ] as const)(
    'interrompe os demais casos nas outras falhas de vínculo familiar (%s)',
    async (erro, situacao) => {
      const vincularFamilia = vi.fn().mockRejectedValue(erro);
      const resultado = await executarPlano(
        {
          tipo: 'familia_existente',
          rotulo: 'Família fictícia',
          email: 'conta@example.test',
          casos: [CASO_A, CASO_B],
          motivo: 'Assistência',
        },
        portas({ vincularFamilia }),
      );
      expect(resultado.passos.map((passo) => passo.situacao)).toEqual([situacao, 'nao_feito']);
      expect(vincularFamilia).toHaveBeenCalledTimes(1);
    },
  );

  it('sessão perdida sobe para a casca tratar (não vira situação de passo)', async () => {
    const criarConta = vi.fn(async () => {
      throw new FalhaApi('nao_autenticado', 401);
    });
    await expect(executarPlano(novaInterna, portas({ criarConta }))).rejects.toMatchObject({
      status: 401,
    });
  });

  it('conta recusada pelo Auth (conflito) não liga caso nenhum', async () => {
    const ciclo = cicloAcessoFalso();
    const r = await executarPlano(
      novaInterna,
      portas({ criarConta: async () => conta('conflito'), cicloAcesso: ciclo as never }),
    );
    expect(ciclo.criar).not.toHaveBeenCalled();
    expect(r.passos.map((passo) => passo.situacao)).toEqual(['recusado', 'nao_feito', 'nao_feito']);
  });
});

describe('operação de conta guardada (mesma chave da tela Acessos)', () => {
  const memoria = () => {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    };
  };
  const dados = {
    operacao_id: '80000000-0000-4000-8000-000000000001',
    nome: 'Ana',
    email: 'ana@example.test',
    funcao: 'profissional' as const,
    metodo: 'interno' as const,
    senha: 'senha-ficticia-longa',
    motivo: 'm',
  };

  it('resultado incerto mantém a operação guardada e bloqueia a próxima criação', async () => {
    const armazenamento = memoria();
    const criar = criarPortaConta(
      {
        criar: async () => Promise.reject(new FalhaApi('pendencia_externa', 0)),
        consultarOperacao: async () => null,
      },
      armazenamento,
      IDENTIDADE,
    );
    await expect(criar(dados)).rejects.toBeInstanceOf(FalhaApi);
    expect(armazenamento.getItem(chaveOperacaoAcesso(IDENTIDADE))).toBe(dados.operacao_id);
    await expect(
      criar({ ...dados, operacao_id: '80000000-0000-4000-8000-000000000002' }),
    ).rejects.toThrow('Operação pendente');
  });

  it('negativa HTTP coerente libera; conferência ao abrir resolve a operação confirmada', async () => {
    const armazenamento = memoria();
    const criar = criarPortaConta(
      {
        criar: async () => Promise.reject(new FalhaApi('conflito', 409)),
        consultarOperacao: async () => null,
      },
      armazenamento,
      IDENTIDADE,
    );
    await expect(criar(dados)).rejects.toBeInstanceOf(FalhaApi);
    expect(armazenamento.getItem(chaveOperacaoAcesso(IDENTIDADE))).toBeNull();

    armazenamento.setItem(chaveOperacaoAcesso(IDENTIDADE), dados.operacao_id);
    const pendente = await conferirOperacaoGuardada(
      { criar: vi.fn(), consultarOperacao: async () => conta('reservado') },
      armazenamento,
      IDENTIDADE,
    );
    expect(pendente).toBe('pendente');
    const livre = await conferirOperacaoGuardada(
      { criar: vi.fn(), consultarOperacao: async () => conta('aguardando_confirmacao_email') },
      armazenamento,
      IDENTIDADE,
    );
    expect(livre).toBe('livre');
    expect(armazenamento.getItem(chaveOperacaoAcesso(IDENTIDADE))).toBeNull();
  });
});

describe('procurarConta', () => {
  const pagina =
    <T>(itens: T[]) =>
    async () => ({ itens, proximo_cursor: null });
  const equipe = (estado: 'pendente' | 'vinculada') => ({
    id: '90000000-0000-4000-8000-000000000002',
    email: 'ana@example.test',
    perfil: 'profissional' as const,
    estado,
    usuario_id: estado === 'vinculada' ? PESSOA : null,
    ativo: estado === 'vinculada' ? true : null,
  });

  it('profissional vinculado pode receber casos; pendente do Google ainda não', async () => {
    expect(
      await procurarConta('ANA@example.test', {
        listarAcessos: pagina([]),
        listarEquipe: pagina([equipe('vinculada')]),
      }),
    ).toMatchObject({ tipo: 'profissional', usuarioId: PESSOA });
    expect(
      await procurarConta('ana@example.test', {
        listarAcessos: pagina([]),
        listarEquipe: pagina([equipe('pendente')]),
      }),
    ).toMatchObject({
      tipo: 'sem_casos',
      motivo: expect.stringMatching(/primeira vez com o Google/),
    });
  });

  it('o atalho da pessoa exige a mesma conta ativa mesmo que o e-mail tenha outro titular', async () => {
    for (const itens of [
      [],
      [
        conta('ativo', {
          email: 'ana@example.test',
          usuario_id: '90000000-0000-4000-8000-000000000006',
        }),
      ],
    ]) {
      expect(
        await procurarConta('ana@example.test', {
          listarAcessos: pagina(itens),
          listarEquipe: pagina([equipe('vinculada')]),
          usuarioEsperado: PESSOA,
        }),
      ).toMatchObject({
        tipo: 'sem_casos',
        motivo: expect.stringMatching(/conta selecionada mudou/),
      });
    }
  });

  it('cadastro recusado antes não prende o e-mail: a busca o ignora', async () => {
    const recusado = conta('falha_confirmada', { email: 'ana@example.test' });
    expect(
      await procurarConta('ana@example.test', {
        listarAcessos: pagina([recusado]),
        listarEquipe: pagina([]),
      }),
    ).toBeNull();
  });

  it('família só recebe casos depois da troca de senha; ninguém encontrado é conta nova', async () => {
    const familia = (estado: Acesso['estado']) =>
      conta(estado, { funcao: 'familia', email: 'fam@example.test', usuario_id: PESSOA });
    expect(
      await procurarConta('fam@example.test', {
        listarAcessos: pagina([familia('aguardando_confirmacao_email')]),
        listarEquipe: pagina([]),
      }),
    ).toMatchObject({ tipo: 'sem_casos', motivo: expect.stringMatching(/troca de senha/) });
    expect(
      await procurarConta('fam@example.test', {
        listarAcessos: pagina([familia('ativo')]),
        listarEquipe: pagina([]),
      }),
    ).toMatchObject({ tipo: 'familia', email: 'fam@example.test' });
    expect(
      await procurarConta('nova@example.test', {
        listarAcessos: pagina([]),
        listarEquipe: pagina([]),
      }),
    ).toBeNull();
  });
});
