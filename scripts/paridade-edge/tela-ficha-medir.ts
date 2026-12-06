import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { tabelaEncaminhamentoApi } from '../../netlify/functions/_shared/encaminhamento-api.ts';
import { blocosFichaSchema, telaFichaSchema } from '../../packages/contracts/src/tela-ficha.ts';
import { casarCaminho } from '../../supabase/functions/_shared/edge/caminho-edge.ts';
import { assinarCaminhoLocal } from './assinatura-local.ts';
import { paciente } from './clinico-casos.ts';
import { criarSessaoFicticia } from './sessao-ficticia.ts';
import { sessao } from './tipos.ts';

// bff-ficha: prova local ponta a ponta (Edge `api` sob Deno + pilha Supabase) da tela da ficha.
// Mede, por abertura completa da Visão, os pedidos, o tempo e as transações no banco (todas as
// roles: GoTrue, PostgREST e cofre) pelas rotas por bloco e pela tela; confere os negativos.
const exigir = (nome: string) => {
  const valor = process.env[nome];
  assert.ok(valor, `${nome} ausente`);
  return valor;
};
const supabaseUrl = exigir('FFCM_SUPABASE_URL');
const anon = exigir('FFCM_SUPABASE_ANON_KEY');
const segredoJwt = exigir('FFCM_PROVA_JWT_SECRET');
const edgeBase = exigir('FFCM_PROVA_EDGE_BASE');
const mestra = exigir('FFCM_PROXY_ASSINATURA_MESTRA');
const origem = new URL(exigir('FFCM_APP_ORIGIN')).origin;
const banco = exigir('FFCM_PILHA_DB_CONTEINER');
for (const local of [supabaseUrl, edgeBase])
  assert.match(local, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
const rodadas = Number(process.env.FFCM_TELA_RODADAS ?? 10);

const sql = (consulta: string) =>
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      banco,
      'psql',
      '-X',
      '-q',
      '-At',
      '-U',
      'supabase_admin',
      '-d',
      'postgres',
      '-c',
      consulta,
    ],
    {
      encoding: 'utf8',
    },
  ).trim();
const transacoes = () =>
  Number(
    sql("select sum(xact_commit + xact_rollback) from pg_stat_database where datname = 'postgres'"),
  );

const cookies = new Map<number, string>();
async function cookie(n: number) {
  if (!cookies.has(n))
    cookies.set(
      n,
      (await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, n)).cabecalhoCookie,
    );
  return cookies.get(n) as string;
}

async function pedir(n: number | null, caminho: string) {
  const url = new URL(`${origem}${caminho}`);
  const padroes = tabelaEncaminhamentoApi.map((rota) => rota.padrao);
  const regra = casarCaminho(padroes, url.pathname);
  assert.ok(regra, `sem rota: ${caminho}`);
  const funcao = tabelaEncaminhamentoApi.find((rota) => rota.padrao === regra.padrao)
    ?.funcao as string;
  const cabecalhos = new Headers({ 'x-sessao': sessao(n ?? 1) });
  if (n !== null) cabecalhos.set('cookie', await cookie(n));
  const assinatura = await assinarCaminhoLocal(funcao, url, mestra);
  if (assinatura) cabecalhos.set('x-nf-sign', assinatura);
  const resposta = await fetch(`${edgeBase}/api${caminho}`, {
    headers: cabecalhos,
    redirect: 'manual',
  });
  const corpo = await resposta.json().catch(() => null);
  return { status: resposta.status, corpo };
}

const p1 = paciente(1);
const antigas = (perfil: 'administrador' | 'profissional') => [
  `/api/pacientes/${p1}/retrato-equipe`,
  `/api/casos/${p1}/etapa`,
  `/api/casos/${p1}/andamento`,
  `/api/pacientes/${p1}/pendencias`,
  `/api/pacientes/${p1}/linha-tempo?limite=5`,
  `/api/pacientes/${p1}/documentos`,
  ...(perfil === 'administrador' ? [`/api/pacientes/${p1}`] : []),
  `/api/pacientes/${p1}/plano?limite=20`,
  `/api/pacientes/${p1}/rede-cuidado`,
  ...(perfil === 'profissional' ? [`/api/pacientes/${p1}/tarefas`] : []),
  `/api/pacientes/${p1}/anamnese`,
  `/api/pacientes/${p1}/previa-relatos`,
];
const blocos = (perfil: 'administrador' | 'profissional') =>
  `/api/telas/ficha/${p1}/blocos?nomes=plano,rede,anamnese,relatos,documentos${perfil === 'profissional' ? ',tarefas' : ''}`;

const mediana = (xs: number[], q = 0.5) =>
  [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))];

async function abrir(
  modo: 'rotas' | 'tela',
  n: number,
  perfil: 'administrador' | 'profissional',
  conferir = true,
) {
  const antes = transacoes();
  const inicio = performance.now();
  let pedidos: { status: number; corpo: unknown }[];
  if (modo === 'rotas') pedidos = await Promise.all(antigas(perfil).map((c) => pedir(n, c)));
  else pedidos = [await pedir(n, `/api/telas/ficha/${p1}`), await pedir(n, blocos(perfil))];
  const ms = performance.now() - inicio;
  const xacts = transacoes() - antes - 1; // a própria leitura do contador
  if (!conferir) return { ms, pedidos: pedidos.length, xacts };
  for (const [i, p] of pedidos.entries())
    assert.equal(
      p.status,
      200,
      `${modo} ${perfil} ${modo === 'rotas' ? antigas(perfil)[i] : i}: ${JSON.stringify(p.corpo)}`,
    );
  if (modo === 'tela') {
    const tela = telaFichaSchema.parse((pedidos[0]?.corpo as { dados: unknown }).dados);
    const demanda = blocosFichaSchema.parse((pedidos[1]?.corpo as { dados: unknown }).dados);
    // Todos os interruptores estão ligados na prova: qualquer bloco fora de `ok` é falha.
    for (const [nome, bloco] of Object.entries({ ...tela.blocos, ...demanda.blocos }))
      assert.equal(bloco?.estado, 'ok', `${perfil} ${nome}: ${JSON.stringify(bloco)}`);
    assert.equal(tela.cabecalho.nome, 'Pessoa Fictícia 1');
    assert.deepEqual(tela.blocos.andamento, {
      estado: 'ok',
      dados: { andamento: { concluidos: 1, total: 2 } },
    });
    assert.equal(
      tela.blocos.documentos.estado === 'ok' && tela.blocos.documentos.dados[0]?.compartilhamento,
      'carregando',
    );
  }
  return { ms, pedidos: pedidos.length, xacts };
}

// FFCM_TELA_DIAGNOSTICO=1: um pedido de cada rota, com o status, sem medir.
if (process.env.FFCM_TELA_DIAGNOSTICO) {
  for (const [n, perfil] of [
    [1, 'administrador'],
    [2, 'profissional'],
  ] as const)
    for (const caminho of [...antigas(perfil), `/api/telas/ficha/${p1}`, blocos(perfil)]) {
      const { status, corpo } = await pedir(n, caminho);
      console.log(
        perfil,
        status,
        caminho,
        status === 200 ? '' : JSON.stringify(corpo).slice(0, 160),
      );
    }
  process.exit(0);
}

const resultado: Record<string, unknown> = {};
for (const [n, perfil] of [
  [1, 'administrador'],
  [2, 'profissional'],
] as const) {
  for (const modo of ['rotas', 'tela'] as const) {
    // Aquecimento (isolate, cofre e cache de esquema): a primeira rajada fria das rotas antigas
    // pode falhar com 503 na pilha local; não entra na medida.
    await abrir(modo, n, perfil, false);
    await abrir(modo, n, perfil, false);
    const medidas = [];
    for (let i = 0; i < rodadas; i += 1) medidas.push(await abrir(modo, n, perfil));
    resultado[`${perfil}/${modo}`] = {
      pedidos: medidas[0]?.pedidos,
      ms_p50: Math.round(mediana(medidas.map((m) => m.ms))),
      ms_p95: Math.round(
        mediana(
          medidas.map((m) => m.ms),
          0.95,
        ),
      ),
      transacoes_p50: mediana(medidas.map((m) => m.xacts)),
    };
  }
}

// Negativos ponta a ponta.
const p2 = paciente(2);
const negativos: [string, number | null, string, number][] = [
  ['profissional sem vínculo (P2)', 2, `/api/telas/ficha/${p2}`, 403],
  ['profissional sem vínculo, blocos', 2, `/api/telas/ficha/${p2}/blocos?nomes=anamnese`, 403],
  ['sem concessão (U3)', 3, `/api/telas/ficha/${p1}`, 401],
  ['sessão encerrada (U4)', 4, `/api/telas/ficha/${p1}`, 401],
  ['usuário inativo (U5)', 5, `/api/telas/ficha/${p1}`, 401],
  ['sem cookie', null, `/api/telas/ficha/${p1}`, 401],
  ['nomes inválidos', 1, `/api/telas/ficha/${p1}/blocos?nomes=etapa`, 422],
];
for (const [nome, n, caminho, esperado] of negativos) {
  const { status, corpo } = await pedir(n, caminho);
  assert.equal(status, esperado, `${nome}: ${JSON.stringify(corpo)}`);
  assert.ok(!(corpo && typeof corpo === 'object' && 'dados' in corpo), `${nome} trouxe dados`);
}
const perfis = sql(
  "select valor from identidade.configuracao_sistema where chave='ffcm.telas.ficha.perfis'",
);
sql("update identidade.configuracao_sistema set valor='[]' where chave='ffcm.telas.ficha.perfis'");
try {
  assert.equal((await pedir(1, `/api/telas/ficha/${p1}`)).status, 404, 'interruptor desligado');
} finally {
  sql(
    `update identidade.configuracao_sistema set valor='${perfis}' where chave='ffcm.telas.ficha.perfis'`,
  );
}
console.log(JSON.stringify(resultado, null, 1));
console.log(`TELA_FICHA_PILHA_OK (${negativos.length + 1} negativos)`);
