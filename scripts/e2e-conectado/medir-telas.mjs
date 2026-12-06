// Medição local por tela (plano de arquitetura de 06/12/2026, etapa a, M1/M2 com cronômetro).
// Roda dentro de `scripts/e2e-conectado/medir-telas.sh`, que sobe a pilha descartável, a Edge
// `api` com FFCM_SERVER_TIMING=cabecalho e o servidor local. Só a pilha LOCAL: recusa outro host.
//
// Por tela (Central, Lista, Ficha) e por rodada: pedidos `/api/*`, níveis em série, status, o
// `Server-Timing` de cada pedido (etapas e contagens), e os deltas do banco — transações
// (`xact_commit`), chamadas de funções (`pg_stat_user_functions`, com `track_functions = pl`).
// Grava `medida.json` e `medida.md` em FFCM_MEDIDA_SAIDA. Nenhum dado pessoal: fixture fictícia.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

const {
  FFCM_SUPABASE_URL: supabaseUrl,
  FFCM_SUPABASE_ANON_KEY: anon,
  FFCM_PROVA_JWT_SECRET: segredoJwt,
  FFCM_SERVIDOR_LOCAL_PORTA: portaServidor,
  FFCM_MEDIDA_SAIDA: saida,
  FFCM_MEDIDA_RODADAS: rodadasTexto,
} = process.env;
assert.ok(supabaseUrl && anon && segredoJwt && portaServidor && saida);
assert.equal(new URL(supabaseUrl).hostname, '127.0.0.1');
const banco = `supabase_db_${process.env.FFCM_PILHA_PROJETO || 'ffcmapp'}`;
const origem = `http://localhost:${portaServidor}`;
const rodadas = Number(rodadasTexto ?? 3);
mkdirSync(saida, { recursive: true });

const caso = '40000000-0000-4000-8000-000000000031';
const outroCaso = '40000000-0000-4000-8000-000000000032';
const fluxo = 'AAAAAAAAAAAAAAAAAAAAAA';
const todasAsTelas = [
  ['central', '#home'],
  ['lista', '#carteira'],
  ['ficha', `#paciente/${caso}/visao`],
];
// FFCM_MEDIDA_TELAS=lista,ficha escolhe as telas (padrão: todas).
const escolhidas = (process.env.FFCM_MEDIDA_TELAS ?? '').split(',').filter(Boolean);
const telas = escolhidas.length
  ? todasAsTelas.filter(([nome]) => escolhidas.includes(nome))
  : todasAsTelas;

const sql = (entrada) =>
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      banco,
      'psql',
      '-XAtq',
      '-U',
      'supabase_admin',
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    { input: entrada, encoding: 'utf8' },
  ).trim();
const textoSql = (valor) => `'${valor.replaceAll("'", "''")}'`;
const chave = (nome) =>
  new Uint8Array(
    Buffer.from(
      sql(`select decrypted_secret from vault.decrypted_secrets where name=${textoSql(nome)}`),
      'base64',
    ),
  );

// Nomes cifrados de verdade, para a tela não medir falhas de decifra da fixture.
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'fixture-v1',
  chavesDeCifra: { 'fixture-v1': chave('ffcmapp.cifra.fixture-v1') },
  chaveHmac: chave('ffcmapp.cifra.fixture-hmac'),
});
const aad = (id) => ({ tabela: 'cadastro.paciente', registro_id: id, campo: 'nome', formato: 1 });
const [nome, outroNome] = await Promise.all([
  cifra.cifrar('Gabriel fictício', aad(caso)),
  cifra.cifrar('Marina fictícia', aad(outroCaso)),
]);
sql(`begin; set local session_replication_role=replica;
update cadastro.paciente set nome_cifrado=${textoSql(JSON.stringify(nome))} where id='${caso}';
update cadastro.paciente set nome_cifrado=${textoSql(JSON.stringify(outroNome))} where id='${outroCaso}';
commit;
alter system set track_functions = 'pl'; select pg_reload_conf();`);

const contadores = () => {
  const linha = sql(`select coalesce(sum(xact_commit),0)||'|'||coalesce(sum(xact_rollback),0)
    from pg_stat_database where datname='postgres'`);
  const [commits, rollbacks] = linha.split('|').map(Number);
  const funcoes = Object.fromEntries(
    sql(`select schemaname||'.'||funcname||'='||calls||'='||round(self_time::numeric,1)
      from pg_stat_user_functions where schemaname in ('api','identidade','auth_privado','operacao','cadastro')`)
      .split('\n')
      .filter(Boolean)
      .map((par) => {
        const [nomeFuncao, chamadas, proprio] = par.split('=');
        return [nomeFuncao, { n: Number(chamadas), ms: Number(proprio) }];
      }),
  );
  return { commits, rollbacks, funcoes };
};
const delta = (antes, depois) => {
  const funcoes = {};
  for (const [nomeFuncao, { n, ms }] of Object.entries(depois.funcoes)) {
    const anterior = antes.funcoes[nomeFuncao] ?? { n: 0, ms: 0 };
    if (n - anterior.n > 0)
      funcoes[nomeFuncao] = { n: n - anterior.n, ms: Math.round((ms - anterior.ms) * 10) / 10 };
  }
  return {
    commits: depois.commits - antes.commits,
    rollbacks: depois.rollbacks - antes.rollbacks,
    funcoes,
  };
};
const lerServerTiming = (valor) =>
  Object.fromEntries(
    (valor ?? '')
      .split(',')
      .map((parte) => parte.trim())
      .filter(Boolean)
      .map((parte) => {
        const [etapa, ...atributos] = parte.split(';');
        const dur = Number(/dur=([\d.]+)/.exec(atributos.join(';'))?.[1] ?? 0);
        const n = Number(/desc="(\d+)"/.exec(atributos.join(';'))?.[1] ?? 1);
        return [etapa, { n, dur }];
      }),
  );

const navegador = await chromium.launch();
const resultado = { rodadas, telas: {} };
try {
  const conta = await criarSessaoFicticia({ supabaseUrl, anon, segredoJwt }, 1, { fluxo });
  const contexto = await navegador.newContext({
    locale: 'pt-BR',
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block',
  });
  await contexto.route('**/*', (rota) =>
    new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort(),
  );
  await contexto.addCookies(
    [...conta.cookies].map(([name, value]) => ({ name, value, url: origem })),
  );
  await contexto.addInitScript(
    ({ fluxo: f, sid }) => {
      sessionStorage.setItem('modo-acesso', 'google');
      sessionStorage.setItem('fluxo-google', f);
      sessionStorage.setItem('sessao-google', sid);
    },
    { fluxo, sid: sessao(1) },
  );
  const pagina = await contexto.newPage();
  let pedidos = [];
  pagina.on('requestfinished', async (pedido) => {
    const url = new URL(pedido.url());
    if (!url.pathname.startsWith('/api/')) return;
    const resposta = await pedido.response();
    const tempo = pedido.timing();
    pedidos.push({
      rota: `${pedido.method()} ${url.pathname.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id')}`,
      status: resposta?.status(),
      inicio: tempo.startTime,
      fim: tempo.startTime + tempo.responseEnd,
      etapas: lerServerTiming(await resposta?.headerValue('server-timing')),
    });
  });
  // Aquecimento: a primeira abertura importa domínios e abre conexões; não entra na medida.
  for (const [, hash] of telas) {
    await pagina.goto(`${origem}/${hash}`);
    await pagina.waitForLoadState('networkidle');
  }
  for (const [nomeTela, hash] of telas) {
    sql('select extensions.pg_stat_statements_reset()');
    const medidas = [];
    for (let rodada = 0; rodada < rodadas; rodada += 1) {
      await pagina.goto(`${origem}/#ajuda`);
      await pagina.waitForLoadState('networkidle');
      pedidos = [];
      const antes = contadores();
      const inicio = Date.now();
      await pagina.goto(`${origem}/${hash}`);
      await pagina.reload();
      await pagina.waitForLoadState('networkidle');
      const tempo = Date.now() - inicio;
      await new Promise((resolver) => setTimeout(resolver, 300));
      const banco = delta(antes, contadores());
      const ordenados = [...pedidos].sort((a, b) => a.inicio - b.inicio);
      const niveis = [];
      for (const [i, p] of ordenados.entries()) {
        let nivel = 1;
        for (let j = 0; j < i; j += 1)
          if (ordenados[j].fim <= p.inicio + 5) nivel = Math.max(nivel, niveis[j] + 1);
        niveis.push(nivel);
      }
      medidas.push({ tempo, pedidos: ordenados, niveis: Math.max(0, ...niveis), banco });
    }
    resultado.telas[nomeTela] = medidas;
    // Instruções mais caras da tela (track = all inclui as internas das funções), por abertura:
    // chamadas | execução total | execução média | planejamento total | planos | texto.
    writeFileSync(
      join(saida, `instrucoes-${nomeTela}.tsv`),
      sql(`select calls, round(total_exec_time::numeric, 1), round(mean_exec_time::numeric, 2),
          round(total_plan_time::numeric, 1), plans,
          regexp_replace(left(query, 160), '[[:space:]]+', ' ', 'g')
        from extensions.pg_stat_statements
        where query not ilike '%pg_stat%' and query not ilike '%track_functions%'
        order by total_exec_time + total_plan_time desc limit 40`),
    );
  }
} finally {
  await navegador.close();
}

// Resumo por tela: medianas das rodadas e somas de etapas por abertura.
const mediana = (valores) => {
  const ordenados = [...valores].sort((a, b) => a - b);
  return ordenados[Math.floor(ordenados.length / 2)];
};
const linhas = [
  '| Tela | Tempo (mediana) | Pedidos | Níveis | Não-2xx | Transações | Etapas por abertura (chamadas · ms) | Funções mais chamadas |',
  '|---|---|---|---|---|---|---|---|',
];
for (const [nomeTela, medidas] of Object.entries(resultado.telas)) {
  const etapas = {};
  for (const medida of medidas)
    for (const p of medida.pedidos)
      for (const [etapa, { n, dur }] of Object.entries(p.etapas)) {
        if (etapa === 'total') continue;
        etapas[etapa] ??= { n: 0, dur: 0 };
        etapas[etapa].n += n;
        etapas[etapa].dur += dur;
      }
  const funcoes = {};
  for (const medida of medidas)
    for (const [f, { n }] of Object.entries(medida.banco.funcoes))
      funcoes[f] = (funcoes[f] ?? 0) + n;
  const k = medidas.length;
  const naoOk = medidas.flatMap((m) =>
    m.pedidos.filter((p) => !(p.status >= 200 && p.status < 300)),
  );
  linhas.push(
    `| ${nomeTela} | ${mediana(medidas.map((m) => m.tempo))} ms | ${mediana(medidas.map((m) => m.pedidos.length))} | ${mediana(medidas.map((m) => m.niveis))} | ${naoOk.length ? [...new Set(naoOk.map((p) => `${p.status} ${p.rota}`))].join('; ') : '—'} | ${mediana(medidas.map((m) => m.banco.commits))} | ${Object.entries(
      etapas,
    )
      .map(([etapa, { n, dur }]) => `${etapa} ${(n / k).toFixed(1)} · ${(dur / k).toFixed(0)}`)
      .join('; ')} | ${Object.entries(funcoes)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([f, n]) => `${f.replace(/^\w+\./, '')} ${(n / k).toFixed(1)}`)
      .join('; ')} |`,
  );
}
writeFileSync(join(saida, 'medida.json'), JSON.stringify(resultado, null, 1));
writeFileSync(join(saida, 'medida.md'), `${linhas.join('\n')}\n`);
console.log(linhas.join('\n'));
assert.ok(pessoa(1));
