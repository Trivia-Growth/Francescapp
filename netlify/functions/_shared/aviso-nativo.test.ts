import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { operarAvisoNativo } from './aviso-nativo.ts';
import type { ConexaoCofrePostgres } from '../../../supabase/functions/_shared/cofre-vault-postgres.ts';
import { decidirServicoAtivo } from '../../../supabase/functions/_shared/edge/ambiente-isolate.ts';
import { esquecerConfiguracaoServidor } from './configuracao-servidor.ts';

const usuario = '10000000-0000-4000-8000-000000000002';
const sessao = '20000000-0000-4000-8000-000000000002';
const paciente = '47000000-0000-4000-8000-000000000001';

const pedido = (chave?: string, versao?: string) =>
  new Request('https://exemplo.test/api/avisos', {
    headers: new Headers({
      'x-sessao': sessao,
      ...(chave ? { 'x-chave-idempotencia': chave } : {}),
      ...(versao ? { 'x-avisos-versao': versao } : {}),
    }),
  });

function portas(resposta: (requestId: string) => unknown, executar = vi.fn()) {
  const atestado = (dados: Record<string, unknown>) => ({ ...dados, mac: 'mac-ficticio' });
  return {
    executar,
    portas: {
      autorizar: async () => ({
        estado: 'autorizado' as const,
        identidade: { usuario_id: usuario, session_id: sessao },
      }),
      revalidar: async () => ({
        estado: 'autorizado' as const,
        identidade: { usuario_id: usuario, session_id: sessao },
      }),
      tarefasDisponiveis: vi.fn(async () => true),
      metadados: (requestId: string) => ({
        key_id: 'chave-ficticia',
        emitido_em: new Date(Date.now() - 1000).toISOString(),
        expira_em: new Date(Date.now() + 20_000).toISOString(),
        request_id: requestId,
      }),
      idempotencia: { calcularDigestIdempotencia: async () => 'd'.repeat(43) },
      atestador: {
        canonicalizar: (valor: unknown) => JSON.stringify(valor),
        atestarEntrada: async (dados: unknown, entrada: Record<string, unknown>) => {
          const dadosCanonicos = JSON.stringify({
            ...(dados as Record<string, unknown>),
            digest_entrada: 'e'.repeat(43),
          });
          return {
            entradaCanonica: JSON.stringify(entrada),
            dadosCanonicos,
            atestado: atestado(JSON.parse(dadosCanonicos) as Record<string, unknown>),
          };
        },
      },
      executar: async (
        _request: Request,
        transporte: {
          p_transporte: { entrada: Record<string, unknown> };
        },
      ) => {
        executar(transporte);
        const requestId = String(transporte.p_transporte.entrada.request_id);
        return resposta(requestId);
      },
    },
  };
}

it('lista avisos sem pedir paciente e sem qualquer saída do aplicativo', async () => {
  const fetchEspiao = vi.fn(() => Promise.reject(new Error('rede proibida')));
  vi.stubGlobal('fetch', fetchEspiao);
  const { portas: p, executar } = portas((request_id) => ({
    ok: true,
    repeticao: false,
    request_id,
    dados: {
      itens: [
        {
          tipo: 'passagem_sem_ciencia',
          paciente_id: paciente,
          chave_origem: 'passagem:1',
          instante: '2026-11-19T10:00:00.000Z',
          destinatario_usuario_id: usuario,
          por_substituicao: false,
          lido: false,
          motivo: null,
        },
      ],
      nao_lidos: 1,
    },
  }));
  const resultado = await operarAvisoNativo(pedido(), { operacao: 'listar' }, p);
  expect(resultado.ok).toBe(true);
  // A entrada da listagem carrega só o identificador da requisição: o destinatário é a
  // pessoa autenticada, decidida no banco, e nunca um parâmetro vindo do cliente.
  expect(Object.keys(executar.mock.calls[0]?.[0].p_transporte.entrada ?? {}).sort()).toEqual([
    'atestado',
    'request_id',
  ]);
  expect(fetchEspiao).not.toHaveBeenCalled();
  expect(p.tarefasDisponiveis).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

it('recusa resposta cujo indicador não corresponde aos itens devolvidos', async () => {
  const { portas: p } = portas((request_id) => ({
    ok: true,
    repeticao: false,
    request_id,
    dados: { itens: [], nao_lidos: 7 },
  }));
  const resultado = await operarAvisoNativo(pedido(), { operacao: 'listar' }, p);
  expect(resultado).toMatchObject({ ok: false, erro: { codigo: 'servico_indisponivel' } });
});

it('exige chave de idempotência e corpo válido para marcar como lido', async () => {
  const { portas: p } = portas((request_id) => ({
    ok: true,
    repeticao: false,
    request_id,
    dados: { itens: [], nao_lidos: 0 },
  }));
  const semChave = await operarAvisoNativo(
    pedido(),
    {
      operacao: 'marcar_lido',
      paciente_id: paciente,
      tipo: 'relato_em_atencao',
      chave_origem: 'relato:1',
    },
    p,
  );
  expect(semChave).toMatchObject({ ok: false, erro: { codigo: 'entrada_invalida' } });
  const tipoInvalido = await operarAvisoNativo(
    pedido(crypto.randomUUID()),
    { operacao: 'marcar_lido', paciente_id: paciente, tipo: 'inventado', chave_origem: 'x' },
    p,
  );
  expect(tipoInvalido).toMatchObject({ ok: false, erro: { codigo: 'entrada_invalida' } });
});

it('não tem porta de envio externo nem registro de dispositivo no servidor da fatia', () => {
  // Decisão 0.3: nenhuma notificação sai do aplicativo. Qualquer chamada externa é achado.
  for (const caminho of [
    'netlify/functions/avisos.ts',
    'netlify/functions/_shared/aviso-nativo.ts',
    'netlify/functions/_shared/entrada-aviso-nativa.ts',
    'netlify/functions/_shared/executor-aviso-nativo.ts',
    'supabase/migrations/20261126300000_avisos_no_app.sql',
  ]) {
    const fonte = readFileSync(caminho, 'utf8');
    expect(fonte).not.toMatch(/fetch\(|pg_net|smtp|webhook|device_token|firebase|whatsapp/i);
  }
});

it.each([true, false])(
  'atesta a disponibilidade %s ao marcar o aviso v2, inclusive no retry',
  async (disponivel) => {
    const item = {
      tipo: 'vinculo_profissional',
      paciente_id: paciente,
      chave_origem: 'vinculo:ficticio',
      instante: '2026-11-19T10:00:00.000Z',
      destinatario_usuario_id: usuario,
      por_substituicao: false,
      lido: true,
      motivo: null,
      destino_vinculo: disponivel ? 'tarefas' : 'visao',
    };
    const { portas: p, executar } = portas((request_id) => ({
      ok: true,
      repeticao: false,
      request_id,
      dados: { itens: [item], nao_lidos: 0 },
    }));
    p.tarefasDisponiveis.mockResolvedValue(disponivel);
    const chave = crypto.randomUUID();
    for (let tentativa = 0; tentativa < 2; tentativa++) {
      const resultado = await operarAvisoNativo(
        pedido(chave, '2'),
        {
          operacao: 'marcar_lido',
          tipo: item.tipo,
          paciente_id: item.paciente_id,
          chave_origem: item.chave_origem,
        },
        p,
      );
      expect(resultado).toMatchObject({ ok: true, dados: { itens: [item], nao_lidos: 0 } });
    }

    expect(executar).toHaveBeenCalledTimes(2);
    expect(executar).toHaveBeenLastCalledWith({
      p_transporte: expect.objectContaining({
        entrada_canonica: expect.stringContaining(`"tarefas_disponiveis":${disponivel}`),
        entrada: expect.objectContaining({
          atestado: expect.objectContaining({ operacao: 'api.marcar_aviso_lido' }),
          tipo: item.tipo,
          paciente_id: item.paciente_id,
          chave_origem: item.chave_origem,
          chave_idempotencia: chave,
        }),
      }),
    });
  },
);

it('versão desconhecida mantém marcação legada e omite disponibilidade no atestado', async () => {
  const { portas: p, executar } = portas((request_id) => ({
    ok: true,
    repeticao: true,
    request_id,
    dados: { itens: [], nao_lidos: 0 },
  }));
  const resultado = await operarAvisoNativo(
    pedido(crypto.randomUUID(), '9'),
    {
      operacao: 'marcar_lido',
      paciente_id: paciente,
      tipo: 'relato_em_atencao',
      chave_origem: 'relato:ficticio',
    },
    p,
  );
  expect(resultado.ok).toBe(true);
  expect(executar.mock.calls[0]?.[0].p_transporte.entrada).not.toHaveProperty(
    'tarefas_disponiveis',
  );
  expect(p.tarefasDisponiveis).not.toHaveBeenCalled();
});

it.each([
  [false, 'true', false],
  [true, 'false', true],
  [undefined, 'true', true],
  [undefined, 'false', false],
] as const)(
  'listagem v2 atesta catálogo %s ou padrão %s como %s',
  async (persistido, ambiente, esperado) => {
    esquecerConfiguracaoServidor();
    const pool = {
      connect: async () => ({
        query: async () => ({
          rows: [
            {
              configuracao:
                persistido === undefined
                  ? {}
                  : {
                      'ffcm.tarefas.ativas': { tipo: 'booleano', valor: persistido, versao: 1 },
                    },
            },
          ],
        }),
        release: () => {},
      }),
    } as unknown as ConexaoCofrePostgres;
    const { portas: p, executar } = portas((request_id) => ({
      ok: true,
      repeticao: false,
      request_id,
      dados: { itens: [], nao_lidos: 0 },
    }));
    p.tarefasDisponiveis.mockImplementation(() =>
      decidirServicoAtivo(
        pool,
        'ffcm.tarefas.ativas',
        { FFCM_TAREFAS_ATIVADAS: ambiente },
        'FFCM_TAREFAS_ATIVADAS',
      ),
    );
    try {
      expect(
        await operarAvisoNativo(pedido(undefined, '2'), { operacao: 'listar' }, p),
      ).toMatchObject({ ok: true });
      expect(executar.mock.calls[0]?.[0].p_transporte.entrada.tarefas_disponiveis).toBe(esperado);
    } finally {
      esquecerConfiguracaoServidor();
    }
  },
);

describe('aviso de alteração do cadastro pela família (2C-1)', () => {
  const avisoCadastro = {
    tipo: 'cadastro_familia',
    paciente_id: paciente,
    chave_origem: 'cadastro_familia:21000000-0000-4000-8000-0000000000aa',
    instante: '2026-12-14T10:00:00.000Z',
    destinatario_usuario_id: usuario,
    por_substituicao: false,
    lido: false,
    motivo: null,
  };
  const avisoVinculo = {
    ...avisoCadastro,
    tipo: 'vinculo_profissional',
    chave_origem: 'vinculo:ficticio',
    destino_vinculo: 'visao',
  };
  const lista = (request_id: string) => ({
    ok: true,
    repeticao: false,
    request_id,
    dados: { itens: [avisoCadastro, avisoVinculo], nao_lidos: 2 },
  });

  it('a versão 3 recebe o aviso; a versão 2 recebe a lista sem ele e o indicador corrigido', async () => {
    const tres = portas(lista);
    expect(
      await operarAvisoNativo(pedido(undefined, '3'), { operacao: 'listar' }, tres.portas),
    ).toMatchObject({
      ok: true,
      dados: { itens: [avisoCadastro, avisoVinculo], nao_lidos: 2 },
    });
    expect(tres.executar.mock.calls[0]?.[0].p_transporte.entrada.tarefas_disponiveis).toBe(true);
    const dois = portas(lista);
    expect(
      await operarAvisoNativo(pedido(undefined, '2'), { operacao: 'listar' }, dois.portas),
    ).toMatchObject({
      ok: true,
      dados: { itens: [avisoVinculo], nao_lidos: 1 },
    });
  });

  it('só a versão 3 marca o aviso do cadastro como lido', async () => {
    const comando = {
      operacao: 'marcar_lido' as const,
      tipo: 'cadastro_familia',
      paciente_id: paciente,
      chave_origem: avisoCadastro.chave_origem,
    };
    const dois = portas(lista);
    expect(
      await operarAvisoNativo(pedido(crypto.randomUUID(), '2'), comando, dois.portas),
    ).toMatchObject({
      ok: false,
      erro: { codigo: 'entrada_invalida' },
    });
    expect(dois.executar).not.toHaveBeenCalled();
    const tres = portas(lista);
    expect(
      await operarAvisoNativo(pedido(crypto.randomUUID(), '3'), comando, tres.portas),
    ).toMatchObject({
      ok: true,
    });
  });
});
