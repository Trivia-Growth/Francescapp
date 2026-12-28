import { expect, it, vi } from 'vitest';
import {
  assinarComoNetlify,
  fonteComSegredoProxy,
  origemFicticia,
} from '../../../supabase/functions/_shared/edge/assinatura-proxy.teste-apoio.ts';
import {
  conferirInscricaoHospedada,
  destinoD8Confere,
  prepararImportacaoHospedada,
  revisoesEscritaHospedada,
} from './agenda-google-importacao-hospedada.ts';
import type { OperacaoImportacao } from './agenda-google-importacao-restricao.ts';

const origem = origemFicticia;
const ref = 'z'.repeat(20);
const revisaoDeploy = 'revisao-ficticia-restrita';
const hostPooler = 'teste.pooler.supabase.com';
const alvo = { origem, ref, revisaoDeploy, hostPooler };
const destinoEfetivo = {
  host: hostPooler,
  port: 6543,
  user: `ffcmapp_vault_login.${ref}`,
  database: 'postgres',
  tlsComCa: true,
};
const fonte = {
  ...fonteComSegredoProxy,
  FFCM_AGENDA_IMPORTACAO_HOSPEDADA: 'true',
  DENO_DEPLOYMENT_ID: revisaoDeploy,
  SUPABASE_URL: `https://${ref}.supabase.co`,
  FFCM_SUPABASE_URL: `https://${ref}.supabase.co`,
  FFCM_VAULT_DB_HOST: hostPooler,
  FFCM_VAULT_DB_PORT: '6543',
  FFCM_VAULT_DB_NAME: 'postgres',
  FFCM_VAULT_DB_USER: destinoEfetivo.user,
  FFCM_VAULT_DB_CA: '-----BEGIN CERTIFICATE-----\nYQ==\n-----END CERTIFICATE-----',
};
const usuarioId = crypto.randomUUID();
const concessaoId = crypto.randomUUID();
const inscricaoId = crypto.randomUUID();
const sessaoId = crypto.randomUUID();
const vinculo = { usuarioId, concessaoId, inscricaoId };
const subject = 'subject-da-fixture';
const inscricao = { ...vinculo, origem, subject, ativa: true };
const sessao = {
  usuarioId,
  concessaoId,
  sessaoId,
  perfil: 'profissional',
  vigente: true,
  vinculada: true,
};
const conta = { subject, geracao: '1' };
const titular = { inscricao, sessao, conta };
const exclusaoEspelho = {
  ...vinculo,
  selecao: true,
  fila: true,
  gatilhos: true,
  cron: true,
  retomada: true,
};
const identidadeDedicada = { ...vinculo, subjectVerificado: subject, exclusivaParaTeste: true };
const registro = {
  ref,
  revisaoDeploy,
  originalExecutavel: false,
  rpc: 'agenda_importacao_piloto',
  inscricoesAtivas: 1,
  titular,
  identidadeDedicada,
  exclusaoEspelho,
};
const contexto = { usuarioId, sessaoId, inscricaoId };
const inicio = { ...contexto, etapa: 'inicio' } as const;
const retorno = { ...contexto, etapa: 'retorno', subjectVerificado: subject } as const;
const lista = { ...contexto, etapa: 'listar', geracao: '1' } as const;
const aceite = { ...lista, etapa: 'aceitar' } as const;

async function pedido(etapa: string, carga = {}, legada = false) {
  const acao =
    etapa === 'inicio'
      ? 'conectar'
      : ['retorno', 'callback'].includes(etapa)
        ? 'callback'
        : 'importacao';
  const padrao = `/api/agenda/google/${acao}`;
  const regra = { funcao: 'agenda-google', padrao };
  const headers = new Headers({
    origin: origem,
    'x-nf-sign': await assinarComoNetlify(carga, { regra, legada }),
  });
  if (acao === 'conectar') headers.set('x-ffcm-agenda-importacao', '1');
  const query = acao === 'callback' ? `?state=importar_${'A'.repeat(43)}` : '';
  return new Request(`${fonte.SUPABASE_URL}/functions/v1/agenda-google${padrao}${query}`, {
    method: query ? 'GET' : 'POST',
    headers,
  });
}

async function autorizarImportacaoHospedada(
  ambiente: import('../../../supabase/functions/_shared/configuracao.ts').FonteDeConfiguracao,
  req: Request,
  ponto: OperacaoImportacao & { usuarioId: string; sessaoId: string; inscricaoId?: string },
  fonteInterna?: {
    alvo: typeof alvo;
    destinoEfetivo: typeof destinoEfetivo;
    ler: () => Promise<unknown>;
  },
) {
  if (!fonteInterna || ambiente.FFCM_AGENDA_IMPORTACAO_HOSPEDADA !== 'true') return false;
  const ingresso = await prepararImportacaoHospedada(ambiente, req, {
    alvo: fonteInterna.alvo,
    conferirAuth: async () => true,
  });
  if (
    ingresso.estado !== 'validado' ||
    !destinoD8Confere(ingresso.alvo, fonteInterna.destinoEfetivo)
  )
    return false;
  const { usuarioId, sessaoId, inscricaoId, ...operacao } = ponto;
  return Boolean(
    await conferirInscricaoHospedada(
      ingresso,
      { usuarioId, sessaoId },
      operacao,
      fonteInterna.ler,
      inscricaoId,
    ),
  );
}

it('fecha antes da leitura administrativa se faltar autoridade, destino ou proxy atual', async () => {
  const req = await pedido('inicio');
  const ler = vi.fn(async () => registro);
  const fonteInterna = { alvo, destinoEfetivo, ler };
  expect(await autorizarImportacaoHospedada(fonte, req, inicio)).toBe(false);
  for (const delta of [
    { FFCM_AGENDA_IMPORTACAO_HOSPEDADA: undefined },
    { FFCM_AGENDA_IMPORTACAO_HOSPEDADA: '1' },
    { FFCM_APP_ORIGIN: 'https://preview.example.test' },
    { FFCM_SUPABASE_URL: 'https://outro.example.test' },
    { SUPABASE_URL: 'https://outro.example.test' },
    { DENO_DEPLOYMENT_ID: 'anterior' },
    { FFCM_VAULT_DB_CA: 'invalida' },
    { FFCM_INTEGRACOES_STUB_URL: 'http://localhost' },
    { FFCM_AGENDA_IMPORTACAO_PILOTO: '{}' },
  ])
    expect(
      await autorizarImportacaoHospedada({ ...fonte, ...delta }, req, inicio, fonteInterna),
    ).toBe(false);
  expect(
    await autorizarImportacaoHospedada(fonte, req, inicio, {
      ...fonteInterna,
      destinoEfetivo: { ...destinoEfetivo, host: 'outro.pooler.supabase.com' },
    }),
  ).toBe(false);
  for (const proibido of [
    new Request(req.url.replace(fonte.SUPABASE_URL, 'https://outro.example.test'), {
      method: 'POST',
      headers: req.headers,
    }),
    new Request(req.url.replace('agenda-google/', 'api/'), {
      method: 'POST',
      headers: req.headers,
    }),
    await pedido('inicio', { deploy_context: 'deploy-preview' }),
    await pedido('inicio', { site_url: 'https://outro.example.test' }),
    await pedido('inicio', {}, true),
    await pedido('aceitar'),
  ]) {
    expect(await autorizarImportacaoHospedada(fonte, proibido, inicio, fonteInterna)).toBe(false);
  }
  req.headers.set('x-ffcm-agenda-institucional', '1');
  expect(await autorizarImportacaoHospedada(fonte, req, inicio, fonteInterna)).toBe(false);
  req.headers.delete('x-ffcm-agenda-institucional');
  req.headers.delete('x-nf-sign');
  expect(await autorizarImportacaoHospedada(fonte, req, inicio, fonteInterna)).toBe(false);
  expect(ler).not.toHaveBeenCalled();
});

it.each([
  inicio,
  retorno,
  { ...contexto, etapa: 'callback' } as const,
  lista,
  { ...lista, etapa: 'previa' } as const,
  { ...lista, etapa: 'conferir' } as const,
  aceite,
])('revalida a prova conjunta em $etapa', async (ponto) => {
  const req = await pedido(ponto.etapa);
  let dado: unknown = registro;
  const decidir = () =>
    autorizarImportacaoHospedada(fonte, req, ponto, {
      alvo,
      destinoEfetivo,
      ler: async () => dado,
    });
  expect(await decidir()).toBe(true);
  const outro = crypto.randomUUID();
  for (dado of [
    undefined,
    { ...registro, inscricoesAtivas: 2 },
    { ...registro, originalExecutavel: true },
    { ...registro, rpc: 'agenda_importacao_comando' },
    { ...registro, revisaoDeploy: 'anterior' },
    { ...registro, revisaoDeploy: undefined, revisao: revisaoDeploy },
    { ...registro, ref: 'outro' },
    { ...registro, exclusaoEspelho: null },
    ...['selecao', 'fila', 'gatilhos', 'cron', 'retomada'].map((campo) => ({
      ...registro,
      exclusaoEspelho: { ...exclusaoEspelho, [campo]: false },
    })),
    { ...registro, exclusaoEspelho: { ...exclusaoEspelho, concessaoId: outro } },
    { ...registro, identidadeDedicada: { ...identidadeDedicada, subjectVerificado: 'outro' } },
    { ...registro, identidadeDedicada: { ...identidadeDedicada, exclusivaParaTeste: false } },
    ...[
      { sessao: { ...sessao, vigente: false } },
      { sessao: { ...sessao, vinculada: false } },
      { sessao: { ...sessao, usuarioId: outro } },
      { sessao: { ...sessao, concessaoId: outro } },
      { inscricao: { ...inscricao, ativa: false } },
      { inscricao: { ...inscricao, inscricaoId: outro } },
      { conta: { ...conta, subject: 'outro' } },
    ].map((delta) => ({ ...registro, titular: { ...titular, ...delta } })),
  ])
    expect(await decidir()).toBe(false);
});

it('registra somente eventos técnicos da fixture e nega um retorno alheio ou aceite após revogação', async () => {
  const trilha: { acao: string; id: string; operador: string; instante: string; motivo: string }[] =
    [];
  let ativa = false;
  const administrar = (acao: 'inscrever' | 'revogar') => {
    ativa = acao === 'inscrever';
    trilha.push({
      acao,
      id: inscricaoId,
      operador: 'operador-ficticio',
      instante: new Date().toISOString(),
      motivo: 'prova-local',
    });
  };
  const fonteInterna = {
    alvo,
    destinoEfetivo,
    ler: async () => ({
      ...registro,
      inscricoesAtivas: ativa ? 1 : 0,
      titular: { ...titular, inscricao: { ...inscricao, ativa } },
    }),
  };
  administrar('inscrever');
  const volta = await pedido('retorno');
  expect(
    await autorizarImportacaoHospedada(
      fonte,
      volta,
      { ...retorno, subjectVerificado: 'outra-pessoa' },
      fonteInterna,
    ),
  ).toBe(false);
  const req = await pedido('aceitar');
  expect(await autorizarImportacaoHospedada(fonte, req, aceite, fonteInterna)).toBe(true);
  administrar('revogar');
  expect(await autorizarImportacaoHospedada(fonte, req, aceite, fonteInterna)).toBe(false);
  expect(trilha.map((item) => item.acao)).toEqual(['inscrever', 'revogar']);
  expect(JSON.stringify(trilha).includes(subject)).toBe(false);
});

it('a primeira conexão depende de identidade prévia, sem autorizar Calendar ou aproveitar decisão anterior', async () => {
  const ler = vi.fn(
    async (): Promise<unknown> => ({ ...registro, titular: { ...titular, conta: null } }),
  );
  const servidor = { alvo, destinoEfetivo, ler };
  const req = await pedido('inicio');
  expect(await autorizarImportacaoHospedada(fonte, req, inicio, servidor)).toBe(true);
  expect(
    await autorizarImportacaoHospedada(fonte, await pedido('retorno'), retorno, servidor),
  ).toBe(true);
  expect(await autorizarImportacaoHospedada(fonte, await pedido('aceitar'), aceite, servidor)).toBe(
    false,
  );
  ler.mockResolvedValueOnce({ ...registro, identidadeDedicada: undefined });
  expect(await autorizarImportacaoHospedada(fonte, req, inicio, servidor)).toBe(false);
  ler.mockRejectedValueOnce(new Error('Fonte indisponível'));
  expect(await autorizarImportacaoHospedada(fonte, req, inicio, servidor)).toBe(false);
});

it('resolve a inscrição na primeira leitura e exige a mesma após o state', async () => {
  const ingresso = await prepararImportacaoHospedada(fonte, await pedido('callback'), {
    alvo,
    conferirAuth: async () => true,
  });
  if (ingresso.estado !== 'validado') throw new Error('Ingresso de teste inválido');
  const ler = vi.fn(async () => registro);
  const pessoa = { usuarioId, sessaoId };
  const operacao = { etapa: 'callback' } as const;
  expect(await conferirInscricaoHospedada(ingresso, pessoa, operacao, ler)).toBe(inscricaoId);
  expect(ler).toHaveBeenCalledTimes(1);
  expect(
    await conferirInscricaoHospedada(ingresso, pessoa, operacao, ler, crypto.randomUUID()),
  ).toBeNull();
  expect(ler).toHaveBeenCalledTimes(2);
});

it('separa a revisão do destino das versões originais na criação e atualização', () => {
  for (const evento of [
    { acao: 'importar', revisao: 'v1' },
    { acao: 'atualizar', revisaoLocal: 'v1', revisao: 'v2' },
  ]) {
    const contrato = revisoesEscritaHospedada(revisaoDeploy);
    const dados = { ...evento, revisaoDeploy };
    expect(contrato.parse(dados)).toEqual(dados);
    expect(contrato.safeParse({ ...evento, revisao: revisaoDeploy }).success).toBe(false);
    expect(contrato.safeParse({ ...dados, revisaoDeploy: 'anterior' }).success).toBe(false);
    expect(contrato.safeParse({ ...dados, revisao: undefined }).success).toBe(false);
  }
});
