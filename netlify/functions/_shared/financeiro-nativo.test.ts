import { describe, expect, it, vi } from 'vitest';
import { criarAtestadorOperacao } from '../../../supabase/functions/_shared/atestado-operacao.ts';
import {
  criarCifraAutenticada,
  ErroCifraAutenticada,
} from '../../../supabase/functions/_shared/cifra-autenticada.ts';
import { financeiroHttp } from '../../../packages/contracts/src/financeiro-http.ts';
import { criarIdempotenciaNativa } from './idempotencia-nativa.ts';
import {
  nomeObjetoComprovante,
  operarFinanceiroNativo,
  type ComandoFinanceiro,
  type PortasFinanceiras,
} from './financeiro-nativo.ts';

/** Dados fictícios. Nenhum valor, nome, caso ou documento real. */
const usuario_id = 'a0000000-0000-4000-8000-000000000001';
const session_id = 'b0000000-0000-4000-8000-000000000002';
const paciente_id = 'c0000000-0000-4000-8000-000000000003';
const despesa_id = 'd0000000-0000-4000-8000-000000000004';
const profissional_id = 'e0000000-0000-4000-8000-000000000005';
const valor_id = 'f0000000-0000-4000-8000-000000000006';
const chave = '11111111-1111-4111-8111-111111111111';

/** Cifra de produção com chaves fictícias — não é dublê. `criarCifraAutenticada` é a mesma
 * função que a composição usa, com o mesmo canonicalizador de AAD, o mesmo AES-GCM e o mesmo
 * HMAC de idempotência. O que estes testes passam a exercitar de verdade é a ida e volta pelo
 * caminho de produção: um AAD que o canonicalizador recusar derruba o teste aqui, e não só em
 * produção. As propriedades do próprio AAD estão em `cifra-financeira.test.ts`. */
function cifraDeTeste() {
  return criarCifraAutenticada({
    keyIdAtiva: 'fin-v1',
    chavesDeCifra: { 'fin-v1': new Uint8Array(32).fill(7) },
    chaveHmac: new Uint8Array(32).fill(23),
  });
}

type RespostaFalsa = (entrada: Record<string, unknown>, chamada: number) => unknown;

function preparar(opcoes: {
  responder: RespostaFalsa;
  obter?: () => Promise<Uint8Array>;
  enviar?: () => Promise<'criado' | 'existente'>;
  autorizado?: boolean;
  cifraQuebrada?: boolean;
}) {
  const real = cifraDeTeste();
  const cifra = opcoes.cifraQuebrada
    ? {
        ...real,
        cifrar: async () => {
          throw new ErroCifraAutenticada();
        },
      }
    : real;
  let chamadas = 0;
  const executar = vi.fn(
    async (
      _wrapper: string,
      transporte: { p_transporte: { entrada: Record<string, unknown> } },
    ) => {
      chamadas += 1;
      return opcoes.responder(transporte.p_transporte.entrada, chamadas);
    },
  );
  const obter = vi.fn(opcoes.obter ?? (async () => new Uint8Array([0x25, 0x50, 0x44, 0x46, 1])));
  const enviar = vi.fn(opcoes.enviar ?? (async () => 'criado' as const));
  const autorizacao = async () =>
    opcoes.autorizado === false
      ? ({ estado: 'nao_autenticado' } as const)
      : ({ estado: 'autorizado', identidade: { usuario_id, session_id } } as const);
  const portas: PortasFinanceiras = {
    cifra,
    idempotencia: criarIdempotenciaNativa(cifra),
    executar: executar as unknown as PortasFinanceiras['executar'],
    autorizar: autorizacao,
    revalidar: autorizacao,
    metadados: (request_id: string) => ({
      key_id: 'teste',
      request_id,
      emitido_em: '2026-11-19T12:00:00Z',
      expira_em: '2026-11-19T12:00:30Z',
    }),
    atestador: criarAtestadorOperacao({ keyId: 'teste', chave: new Uint8Array(32).fill(3) }),
    storage: { obter, enviar },
  };
  const request = new Request('https://exemplo.test/', {
    headers: { 'x-sessao': session_id, 'x-chave-idempotencia': chave },
  });
  return { portas, request, executar, obter, enviar };
}

const linhaDespesa = (cifrado: unknown, extra: Record<string, unknown> = {}) => ({
  // `id` é a chave primária da linha; na versão 1 o banco grava `id = despesa_id`.
  id: despesa_id,
  despesa_id,
  versao: 1,
  paciente_id,
  descricao_cifrada: cifrado,
  valor_centavos: 12_345,
  data: '2026-11-10',
  responsavel_usuario_id: usuario_id,
  autorizacao_cifrada: cifrado,
  comprovante_objeto_nome: nomeObjetoComprovante(despesa_id),
  motivo_retificacao_cifrado: null,
  autor_usuario_id: usuario_id,
  registrado_em: '2026-11-10T12:00:00.000Z',
  ...extra,
});

const comandoDespesa: ComandoFinanceiro = {
  operacao: 'registrarDespesa',
  despesa_id,
  paciente_id,
  descricao: 'Transporte fictício',
  valor_centavos: 12_345,
  data: '2026-11-10',
  responsavel_usuario_id: usuario_id,
  autorizacao: 'Autorização fictícia da coordenação',
  comprovante: {
    objeto_nome: nomeObjetoComprovante(despesa_id),
    mime_type: 'application/pdf',
    tamanho_bytes: 5,
    digest: 'digest-ficticio',
  },
};

const superficies: readonly { nome: string; comando: ComandoFinanceiro }[] = [
  {
    nome: 'valor acordado (consulta)',
    comando: { operacao: 'consultarValores', profissional_usuario_id: profissional_id },
  },
  {
    nome: 'valor acordado (registro)',
    comando: {
      operacao: 'registrarValor',
      valor_id,
      profissional_usuario_id: profissional_id,
      valor_turno_centavos: 20_000,
      vigencia: { inicio: '2026-11-01', fim: null },
      motivo: 'Motivo fictício',
    },
  },
  { nome: 'despesa (registro)', comando: comandoDespesa },
  { nome: 'despesa (consulta)', comando: { operacao: 'consultarDespesas', paciente_id } },
  {
    nome: 'apuração de repasse',
    comando: {
      operacao: 'consultarApuracao',
      profissional_usuario_id: profissional_id,
      periodo_inicio: '2026-11-01',
      periodo_fim: '2026-11-30',
    },
  },
  { nome: 'comprovante', comando: { operacao: 'lerComprovante', paciente_id, despesa_id } },
];

describe('matriz de autorização no servidor (tarefa 5.1)', () => {
  // Esta é a METADE DE SERVIDOR da matriz. A decisão de audiência é do banco — provada em
  // `supabase/tests/financeiro_*_local.sql` —, e o que se prova aqui é que o handler repassa
  // a negativa sem inventar dado, sem cair em outro código e sem devolver conteúdo nenhum.
  it.each(superficies)(
    'nega e não devolve dado quando o banco responde sem_permissao: $nome',
    async ({ comando }) => {
      const { portas, request, obter } = preparar({
        responder: (entrada) => ({
          ok: false,
          erro: { codigo: 'sem_permissao' },
          request_id: entrada.request_id,
        }),
      });
      const resultado = await operarFinanceiroNativo(request, comando, portas);
      expect(resultado).toMatchObject({ ok: false, erro: { codigo: 'sem_permissao' } });
      expect(resultado).not.toHaveProperty('dados');
      expect(obter).not.toHaveBeenCalled();
    },
  );

  it.each(superficies)(
    'nega sem tocar no banco quando a sessão caiu: $nome',
    async ({ comando }) => {
      const { portas, request, executar } = preparar({
        autorizado: false,
        responder: () => {
          throw new Error('não deveria chegar ao banco');
        },
      });
      const resultado = await operarFinanceiroNativo(request, comando, portas);
      expect(resultado).toMatchObject({ ok: false, erro: { codigo: 'nao_autenticado' } });
      expect(executar).not.toHaveBeenCalled();
    },
  );

  it('consulta linhas apuradas com os instantes retornados pelo PostgreSQL', async () => {
    const linha = {
      situacao: 'apurada',
      turno_id: despesa_id,
      profissional_usuario_id: profissional_id,
      data: '2026-11-19T12:00:00+00:00',
      valor_centavos: 20_000,
      vigencia_id: valor_id,
    };
    const { portas, request } = preparar({
      responder: (entrada) => ({
        ok: true,
        request_id: entrada.request_id,
        dados: {
          origem: 'consulta_aberta',
          consultado_em: '2026-11-19T12:00:10.123456+00:00',
          profissional_usuario_id: profissional_id,
          periodo_inicio: '2026-11-01',
          periodo_fim: '2026-11-30',
          linhas: [linha],
          total_centavos: 20_000,
          pendentes: 0,
        },
      }),
    });
    const resultado = await operarFinanceiroNativo(
      request,
      {
        operacao: 'consultarApuracao',
        profissional_usuario_id: profissional_id,
        periodo_inicio: '2026-11-01',
        periodo_fim: '2026-11-30',
      },
      portas,
    );
    expect(resultado).toMatchObject({ ok: true, dados: { linhas: [linha] } });
  });

  it('a sondagem de audiência devolve só o booleano, nunca valores', async () => {
    const cifrado = await cifraDeTeste().cifrar('Motivo fictício', {
      tabela: 'financeiro.valor_acordado_turno',
      registro_id: valor_id,
      campo: 'motivo',
      formato: 1,
    });
    const { portas, request } = preparar({
      responder: (entrada) => ({
        ok: true,
        request_id: entrada.request_id,
        dados: [
          {
            valor_id,
            profissional_usuario_id: usuario_id,
            valor_turno_centavos: 20_000,
            vigencia: { inicio: '2026-11-01', fim: null },
            motivo_cifrado: cifrado,
            autor_usuario_id: usuario_id,
            registrado_em: '2026-11-01T12:00:00.000Z',
          },
        ],
      }),
    });
    const resultado = await operarFinanceiroNativo(
      request,
      { operacao: 'consultarAudiencia' },
      portas,
    );
    expect(resultado).toMatchObject({ ok: true, dados: { permitida: true } });
    expect(JSON.stringify(resultado)).not.toContain('20000');
    expect(JSON.stringify(resultado)).not.toContain('Motivo');
  });

  it('a sondagem negada responde permitida=false, sem erro que revele a existência do recurso', async () => {
    const { portas, request } = preparar({
      responder: (entrada) => ({
        ok: false,
        erro: { codigo: 'sem_permissao' },
        request_id: entrada.request_id,
      }),
    });
    const resultado = await operarFinanceiroNativo(
      request,
      { operacao: 'consultarAudiencia' },
      portas,
    );
    expect(resultado).toMatchObject({ ok: true, dados: { permitida: false } });
  });
});

describe('instante gravado no formato do PostgreSQL (produção, 05/12/2026)', () => {
  // O banco serializa `timestamptz` com microssegundos e `+00:00`. O contrato HTTP do valor e
  // da despesa — o mesmo que a tela valida — aceita só UTC com `Z`. Antes da correção a RPC
  // comitava e a borda respondia 503 `pendencia_externa`: valor gravado com "Nada foi salvo",
  // consulta do profissional sempre 503 e despesa gravada sem o envio do comprovante.
  const doBanco = '2026-12-05T21:59:08.840393+00:00';
  const cifra = cifraDeTeste();
  const aadValor = {
    tabela: 'financeiro.valor_acordado_turno',
    registro_id: valor_id,
    campo: 'motivo',
    formato: 1,
  } as const;
  const aadDespesa = {
    tabela: 'financeiro.despesa_lancamento',
    registro_id: despesa_id,
    formato: 1,
  } as const;
  const linhaValor = async () => ({
    valor_id,
    profissional_usuario_id: profissional_id,
    valor_turno_centavos: 20_000,
    vigencia: { inicio: '2026-11-01', fim: null },
    motivo_cifrado: await cifra.cifrar('Motivo fictício', aadValor),
    autor_usuario_id: usuario_id,
    registrado_em: doBanco,
  });
  const linhaDespesaDoBanco = async () =>
    linhaDespesa(await cifra.cifrar('Transporte fictício', { ...aadDespesa, campo: 'descricao' }), {
      autorizacao_cifrada: await cifra.cifrar('Autorização fictícia da coordenação', {
        ...aadDespesa,
        campo: 'autorizacao',
      }),
      registrado_em: doBanco,
    });

  it.each([
    {
      nome: 'registro do valor',
      comando: superficies[1]?.comando as ComandoFinanceiro,
      dados: linhaValor,
      saida: financeiroHttp.registrarValorAcordado.saida,
    },
    {
      nome: 'consulta dos valores',
      comando: superficies[0]?.comando as ComandoFinanceiro,
      dados: async () => [await linhaValor()],
      saida: financeiroHttp.consultarValoresAcordados.saida,
    },
    {
      nome: 'registro da despesa',
      comando: comandoDespesa,
      dados: linhaDespesaDoBanco,
      saida: financeiroHttp.registrarDespesa.saida,
    },
    {
      nome: 'consulta das despesas',
      comando: { operacao: 'consultarDespesas', paciente_id } as ComandoFinanceiro,
      dados: async () => [await linhaDespesaDoBanco()],
      saida: financeiroHttp.consultarDespesas.saida,
    },
  ])('$nome responde no contrato HTTP da tela', async ({ comando, dados, saida }) => {
    const linha = await dados();
    const { portas, request } = preparar({
      responder: (entrada) => ({ ok: true, request_id: entrada.request_id, dados: linha }),
    });
    const resultado = await operarFinanceiroNativo(request, comando, portas);
    expect(resultado).toMatchObject({ ok: true });
    if (!resultado.ok) return;
    const http = saida.parse(resultado.dados);
    const instantes = (Array.isArray(http) ? http : [http]).map(
      (item: { registrado_em: string }) => item.registrado_em,
    );
    expect(instantes).toEqual(['2026-12-05T21:59:08.840Z']);
  });
});

describe('falha de persistência na despesa (tarefa 2.7)', () => {
  it('não apresenta sucesso quando a gravação falha', async () => {
    const { portas, request } = preparar({
      responder: () => {
        throw new Error('banco indisponível');
      },
    });
    const resultado = await operarFinanceiroNativo(request, comandoDespesa, portas);
    // Escrita já iniciada: pendência, nunca sucesso e nunca "falhou, pode repetir à vontade".
    expect(resultado).toMatchObject({ ok: false, erro: { codigo: 'pendencia_externa' } });
    expect(resultado).not.toHaveProperty('dados');
  });

  it('a repetição com a mesma chave não duplica: o banco devolve conflito_idempotencia', async () => {
    const { portas, request, executar } = preparar({
      responder: (entrada) => ({
        ok: false,
        erro: { codigo: 'conflito_idempotencia' },
        request_id: entrada.request_id,
      }),
    });
    const resultado = await operarFinanceiroNativo(request, comandoDespesa, portas);
    expect(resultado).toMatchObject({ ok: false, erro: { codigo: 'conflito_idempotencia' } });
    expect(resultado).not.toHaveProperty('dados');
    expect(executar).toHaveBeenCalledTimes(1);
  });

  it('o digest de idempotência é o mesmo em duas tentativas do mesmo lançamento', async () => {
    const digests: unknown[] = [];
    const responder: RespostaFalsa = (entrada) => {
      digests.push(entrada.digest_idempotencia);
      return { ok: false, erro: { codigo: 'conflito' }, request_id: entrada.request_id };
    };
    const primeira = preparar({ responder });
    await operarFinanceiroNativo(primeira.request, comandoDespesa, primeira.portas);
    const segunda = preparar({ responder });
    await operarFinanceiroNativo(segunda.request, comandoDespesa, segunda.portas);
    expect(digests).toHaveLength(2);
    expect(digests[0]).toBe(digests[1]);
    // E o objeto do comprovante é o mesmo, então repetir não cria segundo arquivo.
    expect(nomeObjetoComprovante(despesa_id)).toBe(nomeObjetoComprovante(despesa_id.toUpperCase()));
  });

  it('recusa sem tocar no banco quando falta a chave de idempotência', async () => {
    const { portas, executar } = preparar({ responder: () => ({}) });
    const semChave = new Request('https://exemplo.test/', {
      headers: { 'x-sessao': session_id },
    });
    const resultado = await operarFinanceiroNativo(semChave, comandoDespesa, portas);
    expect(resultado).toMatchObject({ ok: false, erro: { codigo: 'entrada_invalida' } });
    expect(executar).not.toHaveBeenCalled();
  });
});

describe('entrega do comprovante por fluxo autorizado (tarefa 2.4)', () => {
  const cifra = cifraDeTeste();
  const comprovante = async (
    situacao: 'permitido' | 'negado' | 'revogado' | 'alterado' | 'ausente',
  ) => {
    const aad = {
      tabela: 'financeiro.despesa_lancamento',
      registro_id: despesa_id,
      campo: 'descricao',
      formato: 1,
    } as const;
    const descricao = await cifra.cifrar('Transporte fictício', aad);
    const autorizacao = await cifra.cifrar('Transporte fictício', {
      ...aad,
      campo: 'autorizacao',
    });
    return preparar({
      responder: (entrada, chamada) => {
        if (situacao === 'negado' || (situacao === 'revogado' && chamada === 2))
          return {
            ok: false,
            erro: { codigo: 'sem_permissao' },
            request_id: entrada.request_id,
          };
        const linha = linhaDespesa(descricao, {
          autorizacao_cifrada: autorizacao,
          ...(situacao === 'alterado' && chamada === 2
            ? { registrado_em: '2026-11-11T12:00:00.000Z' }
            : {}),
          ...(situacao === 'ausente' ? { comprovante_objeto_nome: null } : {}),
        });
        return { ok: true, request_id: entrada.request_id, dados: [linha] };
      },
    });
  };

  it('entrega os bytes só depois de duas leituras atestadas, com o I/O no meio', async () => {
    const { portas, request, executar, obter } = await comprovante('permitido');
    const resultado = await operarFinanceiroNativo(
      request,
      { operacao: 'lerComprovante', paciente_id, despesa_id },
      portas,
    );
    expect(resultado.ok).toBe(true);
    if (!resultado.ok) throw new Error('entrega ausente');
    expect([...(resultado.dados as Uint8Array)]).toEqual([0x25, 0x50, 0x44, 0x46, 1]);
    expect(executar).toHaveBeenCalledTimes(2);
    expect(obter).toHaveBeenCalledExactlyOnceWith(nomeObjetoComprovante(despesa_id));
    expect(executar.mock.invocationCallOrder[0]).toBeLessThan(
      obter.mock.invocationCallOrder[0] ?? 0,
    );
    expect(obter.mock.invocationCallOrder[0]).toBeLessThan(
      executar.mock.invocationCallOrder[1] ?? 0,
    );
  });

  it('leitura negada não chega ao repositório nem devolve bytes', async () => {
    const { portas, request, obter } = await comprovante('negado');
    const resultado = await operarFinanceiroNativo(
      request,
      { operacao: 'lerComprovante', paciente_id, despesa_id },
      portas,
    );
    expect(resultado).toMatchObject({ ok: false, erro: { codigo: 'sem_permissao' } });
    expect(obter).not.toHaveBeenCalled();
  });

  it('revogação da concessão durante o I/O nega a leitura e descarta os bytes', async () => {
    const { portas, request, executar, obter } = await comprovante('revogado');
    const resultado = await operarFinanceiroNativo(
      request,
      { operacao: 'lerComprovante', paciente_id, despesa_id },
      portas,
    );
    expect(resultado).toMatchObject({ ok: false, erro: { codigo: 'sem_permissao' } });
    expect(resultado).not.toHaveProperty('dados');
    expect(executar).toHaveBeenCalledTimes(2);
    expect(obter).toHaveBeenCalledTimes(1);
  });

  it('lançamento alterado entre as duas leituras não entrega bytes antigos', async () => {
    const { portas, request } = await comprovante('alterado');
    const resultado = await operarFinanceiroNativo(
      request,
      { operacao: 'lerComprovante', paciente_id, despesa_id },
      portas,
    );
    expect(resultado).toMatchObject({ ok: false, erro: { codigo: 'sem_permissao' } });
    expect(resultado).not.toHaveProperty('dados');
  });

  it('despesa sem comprovante responde nao_encontrado, sem ir ao repositório', async () => {
    const { portas, request, obter } = await comprovante('ausente');
    const resultado = await operarFinanceiroNativo(
      request,
      { operacao: 'lerComprovante', paciente_id, despesa_id },
      portas,
    );
    expect(resultado).toMatchObject({ ok: false, erro: { codigo: 'nao_encontrado' } });
    expect(obter).not.toHaveBeenCalled();
  });

  it('nenhuma URL é emitida em qualquer caminho da entrega', async () => {
    const { portas, request } = await comprovante('permitido');
    const resultado = await operarFinanceiroNativo(
      request,
      { operacao: 'lerComprovante', paciente_id, despesa_id },
      portas,
    );
    expect(JSON.stringify(resultado)).not.toMatch(/https?:|signedUrl|publicUrl|token=/i);
  });
});

describe('a cifra do financeiro falha fechada (FR-069)', () => {
  // A cifra é a de produção; aqui ela é forçada a falhar. O que precisa valer é que a falha
  // vire recusa, não gravação em claro: a composição nem chega ao banco, e nenhum texto
  // pessoal ou de autorização aparece em qualquer lugar da resposta.
  const comandoValor: ComandoFinanceiro = {
    operacao: 'registrarValor',
    valor_id,
    profissional_usuario_id: profissional_id,
    valor_turno_centavos: 20_000,
    motivo: 'Motivo fictício do reajuste',
    vigencia: { inicio: '2026-11-01', fim: null },
  };

  it.each([
    { nome: 'despesa', comando: comandoDespesa, claros: ['Transporte fictício', 'Autorização'] },
    { nome: 'valor acordado', comando: comandoValor, claros: ['Motivo fictício do reajuste'] },
  ])('não grava nada em claro quando a cifra falha: $nome', async ({ comando, claros }) => {
    const { portas, request, executar } = preparar({
      cifraQuebrada: true,
      responder: () => {
        throw new Error('não deveria chegar ao banco');
      },
    });
    const resultado = await operarFinanceiroNativo(request, comando, portas);
    expect(resultado).toMatchObject({ ok: false, erro: { codigo: 'pendencia_externa' } });
    expect(resultado).not.toHaveProperty('dados');
    // Nenhuma chamada ao banco: não existe caminho em que o campo `_cifrado` receba texto.
    expect(executar).not.toHaveBeenCalled();
    for (const claro of claros) expect(JSON.stringify(resultado)).not.toContain(claro);
  });
});

describe('despesa e comprovante no mesmo pedido (item 35, A4)', () => {
  // Caderno v2, FIN-05: com um `.exe` renomeado para `.pdf`, a despesa era gravada, o envio
  // separado do comprovante recusava (422), a tela dizia que nada fora salvo e repetir dava
  // 409. Agora os bytes vão com o lançamento e são conferidos antes de qualquer gravação.
  const cifra = cifraDeTeste();
  const aad = {
    tabela: 'financeiro.despesa_lancamento',
    registro_id: despesa_id,
    formato: 1,
  } as const;
  const linha = async () =>
    linhaDespesa(await cifra.cifrar('Transporte fictício', { ...aad, campo: 'descricao' }), {
      autorizacao_cifrada: await cifra.cifrar('Autorização fictícia da coordenação', {
        ...aad,
        campo: 'autorizacao',
      }),
    });
  const hex = async (bytes: Uint8Array) =>
    [...new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes)))]
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
  const comBytes = async (bytes: Uint8Array, declarado = bytes): Promise<ComandoFinanceiro> => ({
    ...(comandoDespesa as Extract<ComandoFinanceiro, { operacao: 'registrarDespesa' }>),
    comprovante: {
      objeto_nome: nomeObjetoComprovante(despesa_id),
      mime_type: 'application/pdf',
      tamanho_bytes: declarado.byteLength,
      digest: await hex(declarado),
    },
    bytes,
  });
  const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);
  const programa = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]);

  it.each([
    ['programa com rótulo de PDF', () => comBytes(programa)],
    ['bytes diferentes do comprovante declarado', () => comBytes(pdf, pdf.slice(0, 5))],
  ])('%s é recusado sem gravar nada', async (_nome, montar) => {
    const { portas, request, executar, enviar } = preparar({
      responder: async (entrada) => ({
        ok: true,
        request_id: entrada.request_id,
        dados: await linha(),
      }),
    });
    const resultado = await operarFinanceiroNativo(request, await montar(), portas);
    expect(resultado).toMatchObject({ ok: false, erro: { codigo: 'entrada_invalida' } });
    expect(executar).not.toHaveBeenCalled();
    expect(enviar).not.toHaveBeenCalled();
  });

  it('arquivo válido grava o lançamento e guarda os bytes no mesmo pedido', async () => {
    const { portas, request, executar, enviar } = preparar({
      responder: async (entrada) => ({
        ok: true,
        request_id: entrada.request_id,
        dados: await linha(),
      }),
    });
    const resultado = await operarFinanceiroNativo(request, await comBytes(pdf), portas);
    expect(resultado).toMatchObject({ ok: true });
    expect(executar).toHaveBeenCalledTimes(1);
    expect(enviar).toHaveBeenCalledWith(nomeObjetoComprovante(despesa_id), pdf, 'application/pdf');
  });

  it('falha no repositório vira pendência e repetir o mesmo pedido conclui sem conflito', async () => {
    let falhar = true;
    const { portas, request, executar } = preparar({
      responder: async (entrada) => ({
        ok: true,
        repeticao: !falhar,
        request_id: entrada.request_id,
        dados: await linha(),
      }),
      enviar: async () => {
        if (falhar) throw new Error('repositório indisponível');
        return 'existente';
      },
      obter: async () => pdf,
    });
    const comando = await comBytes(pdf);
    expect(await operarFinanceiroNativo(request, comando, portas)).toMatchObject({
      ok: false,
      erro: { codigo: 'pendencia_externa' },
    });
    falhar = false;
    expect(await operarFinanceiroNativo(request, comando, portas)).toMatchObject({ ok: true });
    expect(executar).toHaveBeenCalledTimes(2);
  });
});
