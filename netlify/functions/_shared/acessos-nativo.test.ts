import { beforeEach, expect, it, vi } from 'vitest';
import type { AdminUserAttributes, User } from '@supabase/supabase-js';
import { criarCifraAutenticada } from '../../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarAtestadorOperacao } from '../../../supabase/functions/_shared/atestado-operacao.ts';
import { operarAcessosNativo, type PortasAcessos } from './acessos-nativo.ts';
import type { z } from 'zod';
import type { acessoPrivadoSchema } from '../../../packages/contracts/src/acessos.ts';

const operacaoId = '11111111-1111-4111-8111-111111111111';
const ator = '22222222-2222-4222-8222-222222222222';
const sessao = '33333333-3333-4333-8333-333333333333';
const entrada = {
  operacao_id: operacaoId,
  nome: 'Pessoa fictícia',
  email: 'ficticio@example.test',
  funcao: 'profissional',
  metodo: 'interno',
  senha: 'senha-ficticia-apenas-auth',
  motivo: 'Cadastro fictício',
};
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'teste',
  chavesDeCifra: { teste: new Uint8Array(32).fill(1) },
  chaveHmac: new Uint8Array(32).fill(2),
});
const atestador = criarAtestadorOperacao({ keyId: 'teste', chave: new Uint8Array(32).fill(3) });
let portas: PortasAcessos;
let registro: z.infer<typeof acessoPrivadoSchema>;
let repeticao: boolean;
let tramas: unknown[];
let usuario: User;
function pedido() {
  return new Request('https://app.example.test/api/acessos', {
    method: 'POST',
    headers: { 'x-sessao': sessao, 'x-chave-idempotencia': operacaoId },
  });
}
beforeEach(async () => {
  repeticao = false;
  tramas = [];
  const aad = {
    tabela: 'identidade.acesso_gerenciado' as const,
    registro_id: operacaoId,
    formato: 1 as const,
  };
  registro = {
    operacao_id: operacaoId,
    usuario_id: '44444444-4444-4444-8444-444444444444',
    nome_cifrado: await cifra.cifrar(entrada.nome, { ...aad, campo: 'nome' }),
    email_cifrado: await cifra.cifrar(entrada.email, { ...aad, campo: 'email' }),
    funcao: 'profissional',
    metodo: 'interno',
    estado: 'reservado',
    criado_em: '2026-11-18T10:00:00Z',
    criado_por_usuario_id: ator,
  };
  usuario = {
    id: registro.usuario_id ?? '',
    email: entrada.email,
    app_metadata: { ffcm_provisionamento_id: operacaoId },
    user_metadata: {},
    aud: 'authenticated',
    created_at: '2026-11-18T10:00:00Z',
  };
  portas = {
    autorizar: vi.fn(async () => ({
      estado: 'autorizado' as const,
      identidade: { usuario_id: ator, session_id: sessao, perfil: 'administrador' },
    })),
    cifra,
    hmacEmail: vi.fn(async (_email: string) => 'e'.repeat(43)),
    atestador,
    metadados: (requestId) => ({
      key_id: 'teste',
      request_id: requestId,
      emitido_em: new Date().toISOString(),
      expira_em: new Date(Date.now() + 30_000).toISOString(),
    }),
    executar: vi.fn(async (transporte) => {
      tramas.push(transporte);
      const dados = transporte.entrada;
      const operacao = (dados.atestado as { operacao: string }).operacao;
      if (operacao === 'api.confirmar_acesso_gerenciado')
        registro = {
          ...registro,
          estado:
            dados.resultado_auth === 'conflito'
              ? 'conflito'
              : dados.resultado_auth === 'recusado'
                ? 'falha_confirmada'
                : 'aguardando_confirmacao_email',
        };
      return { ok: true, repeticao, dados: registro, request_id: dados.request_id };
    }),
    auth: {
      criar: vi.fn(async (_atributos: AdminUserAttributes) => ({ user: usuario, conflito: false })),
      consultar: vi.fn(async (_id: string) => usuario),
    },
  };
});
it('reserva auditada antecede Auth e senha só cruza fronteira Auth, sem derivados SQL/recibo', async () => {
  const resposta = await operarAcessosNativo(pedido(), { operacao: 'criar', entrada }, portas);
  expect(resposta.status).toBe(200);
  expect(portas.auth.criar).toHaveBeenCalledWith(
    expect.objectContaining({
      id: registro.usuario_id,
      password: entrada.senha,
      email_confirm: true,
      app_metadata: { ffcm_provisionamento_id: operacaoId },
    }),
  );
  expect(JSON.stringify(tramas)).not.toContain(entrada.senha);
  const texto = await resposta.text();
  expect(texto).not.toContain(entrada.senha);
  expect(texto).toContain('aguardando_confirmacao_email');
  expect(vi.mocked(portas.executar).mock.invocationCallOrder[0]).toBeLessThan(
    vi.mocked(portas.auth.criar).mock.invocationCallOrder[0] ?? 0,
  );
});
it('replay da reserva só consulta UUID e não repete criação nem redefinição', async () => {
  repeticao = true;
  expect((await operarAcessosNativo(pedido(), { operacao: 'criar', entrada }, portas)).status).toBe(
    200,
  );
  expect(portas.auth.criar).not.toHaveBeenCalled();
  expect(portas.auth.consultar).toHaveBeenCalledWith(registro.usuario_id);
});
it('timeout de criação fica incerto; consulta subsequente reconcilia marcador sem senha', async () => {
  vi.mocked(portas.auth.criar).mockRejectedValueOnce(new Error('erro privado'));
  const primeira = await operarAcessosNativo(pedido(), { operacao: 'criar', entrada }, portas);
  expect((await primeira.json()).erro.codigo).toBe('pendencia_externa');
  const segunda = await operarAcessosNativo(
    pedido(),
    { operacao: 'consultar', operacao_id: operacaoId },
    portas,
  );
  expect(segunda.status).toBe(200);
  expect(portas.auth.criar).toHaveBeenCalledTimes(1);
  expect(portas.auth.consultar).toHaveBeenCalledOnce();
});
it('UUID com marcador alheio nunca confirma operação nem adota conta por email', async () => {
  repeticao = true;
  usuario = { ...usuario, app_metadata: { ffcm_provisionamento_id: sessao } };
  expect((await operarAcessosNativo(pedido(), { operacao: 'criar', entrada }, portas)).status).toBe(
    503,
  );
  expect(tramas).toHaveLength(1);
  expect(portas.auth.criar).not.toHaveBeenCalled();
});
it('marcador e função em user_metadata não substituem marcador Authadmin', async () => {
  repeticao = true;
  usuario = {
    ...usuario,
    app_metadata: {},
    user_metadata: { ffcm_provisionamento_id: operacaoId, funcao: 'administrador' },
  };
  expect((await operarAcessosNativo(pedido(), { operacao: 'criar', entrada }, portas)).status).toBe(
    503,
  );
  expect(tramas).toHaveLength(1);
  expect(portas.auth.criar).not.toHaveBeenCalled();
});
it('colisão registra conflito e jamais atualiza conta existente', async () => {
  vi.mocked(portas.auth.criar).mockResolvedValueOnce({ user: null, conflito: true });
  const resposta = await operarAcessosNativo(pedido(), { operacao: 'criar', entrada }, portas);
  expect((await resposta.json()).dados.estado).toBe('conflito');
  expect(portas.auth.consultar).not.toHaveBeenCalled();
});
it('R-07: recusa definitiva só vira terminal após confirmação SQL e replay nunca repete Auth', async () => {
  vi.mocked(portas.auth.criar).mockResolvedValueOnce({
    user: null,
    conflito: false,
    recusado: true,
  });
  const resposta = await operarAcessosNativo(pedido(), { operacao: 'criar', entrada }, portas);
  expect((await resposta.json()).dados.estado).toBe('falha_confirmada');
  expect(JSON.stringify(tramas)).toContain('"resultado_auth":"recusado"');
  expect(JSON.stringify(tramas)).not.toContain(entrada.senha);
  repeticao = true;
  await operarAcessosNativo(pedido(), { operacao: 'consultar', operacao_id: operacaoId }, portas);
  await operarAcessosNativo(pedido(), { operacao: 'criar', entrada }, portas);
  expect(portas.auth.criar).toHaveBeenCalledTimes(1);
  expect(portas.auth.consultar).not.toHaveBeenCalled();
});
it('R-07: confirmação da recusa perdida preserva incerteza sem repetir criação', async () => {
  vi.mocked(portas.auth.criar).mockResolvedValueOnce({
    user: null,
    conflito: false,
    recusado: true,
  });
  const executar = portas.executar;
  portas.executar = vi.fn(async (transporte, funcao) => {
    if (
      (transporte.entrada.atestado as { operacao: string }).operacao ===
      'api.confirmar_acesso_gerenciado'
    )
      throw new Error('resposta perdida');
    return executar(transporte, funcao);
  });
  const resposta = await operarAcessosNativo(pedido(), { operacao: 'criar', entrada }, portas);
  expect((await resposta.json()).erro.codigo).toBe('pendencia_externa');
  expect(registro.estado).toBe('reservado');
  expect(portas.auth.criar).toHaveBeenCalledTimes(1);
});
it('email_hmac da reserva usa a chave de e-mail conferida pelo banco, não a chave HMAC geral', async () => {
  const resposta = await operarAcessosNativo(
    pedido(),
    { operacao: 'criar', entrada: { ...entrada, email: ' Ficticio@Example.TEST ' } },
    portas,
  );
  expect(resposta.status).toBe(200);
  expect(portas.hmacEmail).toHaveBeenCalledWith('ficticio@example.test');
  const reserva = tramas[0] as { entrada: { email_hmac: string } };
  expect(reserva.entrada.email_hmac).toBe('e'.repeat(43));
  expect(reserva.entrada.email_hmac).not.toBe(
    await cifra.calcularHmac('email-concessao:ficticio@example.test'),
  );
});
it('nega perfil não administrativo antes de cifra, banco e Auth', async () => {
  portas.autorizar = vi.fn(async () => ({
    estado: 'autorizado' as const,
    identidade: { usuario_id: ator, session_id: sessao, perfil: 'profissional' },
  }));
  expect((await operarAcessosNativo(pedido(), { operacao: 'criar', entrada }, portas)).status).toBe(
    403,
  );
  expect(portas.executar).not.toHaveBeenCalled();
  expect(portas.hmacEmail).not.toHaveBeenCalled();
  expect(portas.auth.criar).not.toHaveBeenCalled();
});
it('Google não depende de Authadmin e não recebe senha', async () => {
  registro = {
    ...registro,
    metodo: 'google_workspace',
    usuario_id: null,
    estado: 'aguardando_google',
  };
  const { senha: _senha, ...google } = entrada;
  const resposta = await operarAcessosNativo(
    pedido(),
    { operacao: 'criar', entrada: { ...google, metodo: 'google_workspace' } },
    portas,
  );
  expect(resposta.status).toBe(200);
  expect(portas.auth.criar).not.toHaveBeenCalled();
  expect(portas.auth.consultar).not.toHaveBeenCalled();
});
it('revogação após reserva impede efeito Auth', async () => {
  let chamadas = 0;
  portas.autorizar = vi.fn(async () =>
    ++chamadas < 3
      ? {
          estado: 'autorizado' as const,
          identidade: { usuario_id: ator, session_id: sessao, perfil: 'administrador' },
        }
      : { estado: 'nao_autenticado' as const },
  );
  expect((await operarAcessosNativo(pedido(), { operacao: 'criar', entrada }, portas)).status).toBe(
    503,
  );
  expect(portas.auth.criar).not.toHaveBeenCalled();
});

// ── Orca 27: revogar e reativar conta ─────────────────────────────────────────────────────
const revogador = '55555555-5555-4555-8555-555555555555';
/** Banco de mentira só para revogação: guarda o histórico com o motivo cifrado recebido. */
function bancoRevogacao(opcoes: { erro?: string } = {}) {
  const historico: { evento_id: string; motivo_cifrado: unknown }[] = [];
  const funcoes: string[] = [];
  portas.executar = vi.fn(async (transporte, funcao) => {
    tramas.push(transporte);
    funcoes.push(funcao);
    const dados = transporte.entrada;
    const operacao = (dados.atestado as { operacao: string }).operacao;
    const req = dados.request_id;
    if (opcoes.erro) return { ok: false, erro: { codigo: opcoes.erro }, request_id: req };
    if (
      operacao === 'api.revogar_acesso_gerenciado' ||
      operacao === 'api.reativar_acesso_gerenciado'
    ) {
      const revogar = operacao === 'api.revogar_acesso_gerenciado';
      registro = { ...registro, estado: revogar ? 'revogado' : 'ativo' };
      if (revogar)
        historico.push({
          evento_id: dados.evento_id as string,
          motivo_cifrado: dados.motivo_cifrado,
        });
      return {
        ok: true,
        repeticao: false,
        dados: { ...registro, ...(revogar ? { sessoes_encerradas: 2 } : {}) },
        request_id: req,
      };
    }
    if (operacao === 'api.consultar_revogacoes_acesso') {
      const ultimo = historico.at(-1);
      return {
        ok: true,
        repeticao: false,
        dados: {
          itens:
            registro.estado === 'revogado' && ultimo
              ? [
                  {
                    operacao_id: operacaoId,
                    evento_id: ultimo.evento_id,
                    revogado_em: '2026-12-05T10:00:00Z',
                    revogado_por_usuario_id: revogador,
                    motivo_cifrado: ultimo.motivo_cifrado,
                  },
                ]
              : [],
        },
        request_id: req,
      };
    }
    return {
      ok: true,
      repeticao: false,
      dados: { itens: [registro], proximo_cursor: null },
      request_id: req,
    };
  });
  return { historico, funcoes };
}
const mudar = (entradaMudanca: unknown) =>
  operarAcessosNativo(
    pedido(),
    { operacao: 'mudar_situacao', operacao_id: operacaoId, entrada: entradaMudanca },
    portas,
  );

it('revogar: motivo só cifrado (histórico e evento, AAD distintos) e a resposta traz quem, quando e motivo', async () => {
  registro = { ...registro, estado: 'ativo' };
  const { historico, funcoes } = bancoRevogacao();
  const resposta = await mudar({ acao: 'revogar', motivo: 'Desligamento fictício' });
  expect(resposta.status).toBe(200);
  const corpo = await resposta.json();
  expect(corpo.dados).toMatchObject({
    estado: 'revogado',
    sessoes_encerradas: 2,
    revogacao: { por_usuario_id: revogador, motivo: 'Desligamento fictício' },
  });
  expect(funcoes).toEqual([
    'revogacao_acesso_gerenciado_privado',
    'revogacao_acesso_gerenciado_privado',
  ]);
  expect(JSON.stringify(tramas)).not.toContain('Desligamento fictício');
  const pedidoRevogar = (tramas[0] as { entrada: Record<string, unknown> }).entrada;
  const evento = pedidoRevogar.evento_id as string;
  // O envelope do evento não abre como motivo do histórico (e vice-versa).
  await expect(
    cifra.decifrar(pedidoRevogar.motivo_evento_cifrado as never, {
      tabela: 'identidade.revogacao_acesso_gerenciado',
      registro_id: evento,
      campo: 'motivo',
      formato: 1,
    }),
  ).rejects.toThrow();
  expect(
    await cifra.decifrar(pedidoRevogar.motivo_evento_cifrado as never, {
      tabela: 'auditoria.evento',
      registro_id: evento,
      campo: 'motivo',
      formato: 1,
    }),
  ).toBe('Desligamento fictício');
  expect(historico).toHaveLength(1);
});
it('revogar: perfil não administrativo (CM é profissional) recebe 403 antes de cifra e banco', async () => {
  bancoRevogacao();
  portas.autorizar = vi.fn(async () => ({
    estado: 'autorizado' as const,
    identidade: { usuario_id: ator, session_id: sessao, perfil: 'profissional' },
  }));
  expect((await mudar({ acao: 'revogar', motivo: 'Tentativa do CM' })).status).toBe(403);
  expect(portas.executar).not.toHaveBeenCalled();
});
it('revogar: corpo inválido não chega ao banco', async () => {
  bancoRevogacao();
  for (const corpo of [
    { acao: 'revogar', motivo: '   ' },
    { acao: 'apagar', motivo: 'x' },
    { acao: 'revogar', motivo: 'x', usuario_id: ator },
  ])
    expect((await mudar(corpo)).status).toBe(422);
  expect(portas.executar).not.toHaveBeenCalled();
});
it('revogar: última Administradora e conta técnica viram conflito, sem detalhe', async () => {
  for (const codigo of ['ultima_administradora', 'conta_protegida', 'conflito']) {
    bancoRevogacao({ erro: codigo });
    const resposta = await mudar({ acao: 'revogar', motivo: 'Fictício' });
    expect(resposta.status).toBe(409);
    expect((await resposta.json()).erro.codigo).toBe('conflito');
  }
});
it('revogar a própria conta: a sessão cai na mesma transação e a resposta é 401', async () => {
  registro = { ...registro, estado: 'ativo' };
  bancoRevogacao();
  let chamadas = 0;
  portas.autorizar = vi.fn(async () =>
    ++chamadas <= 2
      ? {
          estado: 'autorizado' as const,
          identidade: { usuario_id: ator, session_id: sessao, perfil: 'administrador' },
        }
      : { estado: 'nao_autenticado' as const },
  );
  const resposta = await mudar({ acao: 'revogar', motivo: 'Saída fictícia' });
  expect(resposta.status).toBe(401);
  expect(registro.estado).toBe('revogado');
});
it('reativar: devolve a conta sem revogação e a lista só consulta revogações quando há revogada', async () => {
  registro = { ...registro, estado: 'ativo' };
  const { funcoes } = bancoRevogacao();
  await mudar({ acao: 'revogar', motivo: 'Fictício' });
  const lista = await operarAcessosNativo(pedido(), { operacao: 'listar' }, portas);
  const itens = (await lista.json()).dados.itens;
  expect(itens[0]).toMatchObject({ estado: 'revogado', revogacao: { motivo: 'Fictício' } });
  const reativada = await mudar({ acao: 'reativar', motivo: 'Retorno fictício' });
  expect((await reativada.json()).dados).toMatchObject({ estado: 'ativo' });
  funcoes.length = 0;
  await operarAcessosNativo(pedido(), { operacao: 'listar' }, portas);
  expect(funcoes).toEqual(['acesso_gerenciado_privado']);
});

it('lista a contagem em lote só com opt-in, inclusive quando o total é zero', async () => {
  registro = { ...registro, estado: 'ativo' };
  portas.executar = vi.fn<PortasAcessos['executar']>(async ({ entrada }) => ({
    ok: true,
    repeticao: false,
    dados: { itens: [{ ...registro, casos_vigentes: 0 }], proximo_cursor: null },
    request_id: entrada.request_id,
  }));
  const legada = await operarAcessosNativo(pedido(), { operacao: 'listar' }, portas);
  expect((await legada.json()).dados.itens[0]).not.toHaveProperty('casos_vigentes');
  const lista = await operarAcessosNativo(
    pedido(),
    { operacao: 'listar', incluir_casos_vigentes: true },
    portas,
  );
  expect((await lista.json()).dados.itens[0].casos_vigentes).toBe(0);
  expect(portas.executar).toHaveBeenCalledTimes(2);
  expect(vi.mocked(portas.executar).mock.calls[1]?.[0].entrada.incluir_casos_vigentes).toBe(true);
});

it('recusa contagem enviada para conta ainda reservada', async () => {
  portas.executar = vi.fn<PortasAcessos['executar']>(async ({ entrada }) => ({
    ok: true,
    repeticao: false,
    request_id: entrada.request_id,
    dados: { itens: [{ ...registro, casos_vigentes: 3 }], proximo_cursor: null },
  }));
  const resposta = await operarAcessosNativo(
    pedido(),
    { operacao: 'listar', incluir_casos_vigentes: true },
    portas,
  );
  expect(resposta.status).toBe(503);
});

it('preserva a recusa do opt-in pelo banco anterior sem confundir bloqueio de acesso', async () => {
  for (const codigo of ['entrada_invalida', 'sem_permissao'] as const) {
    portas.executar = vi.fn<PortasAcessos['executar']>(async ({ entrada }) => ({
      ok: false,
      erro: { codigo },
      request_id: entrada.request_id,
    }));
    const resp = await operarAcessosNativo(
      pedido(),
      { operacao: 'listar', incluir_casos_vigentes: true },
      portas,
    );
    expect(resp.status).toBe(codigo === 'entrada_invalida' ? 422 : 403);
    expect((await resp.json()).erro.codigo).toBe(codigo);
    expect(portas.executar).toHaveBeenCalledTimes(1);
  }
});
