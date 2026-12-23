import { expect, it } from 'vitest';
import ambientes from '../../../config/ambientes.json' with { type: 'json' };
import { autorizarPilotoLocal } from './agenda-google-importacao-restricao.ts';

const origem = 'https://localhost:55467';
const fonte = {
  FFCM_APP_ORIGIN: origem,
  FFCM_AGENDA_IMPORTACAO_PILOTO: JSON.stringify({ ativo: true, origem, ref: 'local' }),
  FFCM_PILHA_SLOT: '3',
  FFCM_SUPABASE_URL: 'http://127.0.0.1:55461',
  SUPABASE_URL: 'http://127.0.0.1:55461',
  FFCM_INTEGRACOES_STUB_URL: 'http://127.0.0.1:55468',
  FFCM_VAULT_DB_HOST: '127.0.0.1',
  FFCM_VAULT_DB_PORT: '55465',
  FFCM_VAULT_DB_USER: 'ffcmapp_vault_login.pooler-dev',
  FFCM_VAULT_DB_NAME: 'postgres',
};
const usuarioId = '11111111-1111-4111-8111-111111111111';
const concessaoId = '22222222-2222-4222-8222-222222222222';
const sessaoId = '33333333-3333-4333-8333-333333333333';
const outro = '44444444-4444-4444-8444-444444444444';
const subject = 'google-ficticio-1';
const inscricaoId = '55555555-5555-4555-8555-555555555555';
const inscricao = { ativa: true, inscricaoId, origem, usuarioId, concessaoId, subject };
const sessao = {
  usuarioId,
  concessaoId,
  sessaoId,
  perfil: 'profissional',
  vigente: true,
  vinculada: true,
};
const inicio = { etapa: 'inicio', sessaoId, usuarioId, inscricaoId } as const;
const atual = { inscricao, sessao, conta: null };

it('admite a combinação inscrita e nega a mesma sessão quando a concessão é trocada', async () => {
  let registro = atual;
  const ler = async () => registro;
  expect(await autorizarPilotoLocal(fonte, inicio, ler)).toBe(true);
  registro = { ...atual, sessao: { ...sessao, concessaoId: outro } };
  expect(await autorizarPilotoLocal(fonte, inicio, ler)).toBe(false);
});

const conta = { subject, geracao: '7' };
const conectada = { ...atual, conta };
const retorno = { ...inicio, etapa: 'retorno', subjectVerificado: subject } as const;
const lista = { ...inicio, etapa: 'listar', geracao: '7' } as const;
const previa = { ...lista, etapa: 'previa' } as const;
const conferir = { ...lista, etapa: 'conferir' } as const;
const aceitar = { ...lista, etapa: 'aceitar' } as const;

it('distingue a oferta sem conexão de uma leitura e descarta a lista após reconexão', async () => {
  expect(await autorizarPilotoLocal(fonte, { ...lista, geracao: null }, async () => atual)).toBe(
    true,
  );
  expect(await autorizarPilotoLocal(fonte, previa, async () => atual)).toBe(false);
  expect(await autorizarPilotoLocal(fonte, lista, async () => conectada)).toBe(true);
  expect(
    await autorizarPilotoLocal(fonte, lista, async () => ({
      ...atual,
      conta: { ...conta, geracao: '8' },
    })),
  ).toBe(false);
});

it('só aceita o subject verificado esperado no retorno da mesma sessão e inscrição', async () => {
  const ler = async () => atual;
  expect(await autorizarPilotoLocal(fonte, retorno, ler)).toBe(true);
  for (const troca of [
    { subjectVerificado: 'outra-conta' },
    { subjectVerificado: '' },
    { sessaoId: outro },
    { inscricaoId: outro },
    { usuarioId: outro },
  ]) {
    expect(await autorizarPilotoLocal(fonte, { ...retorno, ...troca }, ler)).toBe(false);
  }
});

it.each([inicio, retorno, lista, previa, conferir, aceitar])(
  'relê e nega em $etapa se perdeu autorização ou mudou de titular',
  async (operacao) => {
    let registro: unknown = conectada;
    const ler = async () => registro;
    expect(await autorizarPilotoLocal(fonte, operacao, ler)).toBe(true);
    for (registro of [
      undefined,
      { ...conectada, inscricao: null },
      { ...conectada, inscricao: [inscricao, inscricao] },
      { ...conectada, inscricao: { rotulo: '[TESTE]' } },
      { ...conectada, inscricao: { ...inscricao, ativa: false } },
      { ...conectada, inscricao: { ...inscricao, origem: 'https://localhost:55447' } },
      { ...conectada, inscricao: { ...inscricao, usuarioId: outro } },
      { ...conectada, conta: { ...conta, subject: 'outra-conta' } },
      ...[
        { vigente: false },
        { vinculada: false },
        { perfil: 'administrador' },
        { sessaoId: outro },
        { usuarioId: outro },
        { concessaoId: outro },
      ].map((mudanca) => ({ ...conectada, sessao: { ...sessao, ...mudanca } })),
    ]) {
      expect(await autorizarPilotoLocal(fonte, operacao, ler)).toBe(false);
    }
    expect(
      await autorizarPilotoLocal(fonte, operacao, async () => {
        throw new Error();
      }),
    ).toBe(false);
  },
);

it.each([previa, conferir, aceitar])(
  'nega $etapa após desconexão ou mudança da geração',
  async (operacao) => {
    expect(await autorizarPilotoLocal(fonte, operacao, async () => atual)).toBe(false);
    expect(
      await autorizarPilotoLocal(fonte, operacao, async () => ({
        ...atual,
        conta: { ...conta, geracao: '8' },
      })),
    ).toBe(false);
  },
);

it('mantém o alvo fechado antes de consultar a fonte fora da bancada com dublê', async () => {
  let leituras = 0;
  const ler = async () => {
    leituras++;
    return atual;
  };
  for (const mudanca of [
    { FFCM_AGENDA_IMPORTACAO_PILOTO: undefined },
    { FFCM_PILHA_SLOT: '2' },
    { FFCM_INTEGRACOES_REAIS_LOCAL: '1' },
    { SUPABASE_URL: 'http://127.0.0.1:55441' },
    { FFCM_INTEGRACOES_STUB_URL: undefined },
    {
      FFCM_APP_ORIGIN: ambientes.contextos.production.origem,
      FFCM_AGENDA_IMPORTACAO_PILOTO: JSON.stringify({
        ativo: true,
        ref: 'local',
        origem: ambientes.contextos.production.origem,
      }),
    },
  ])
    expect(await autorizarPilotoLocal({ ...fonte, ...mudanca }, inicio, ler)).toBe(false);
  expect(leituras).toBe(0);
});
