// Seleciona as suítes de banco (scripts/testar-*.sh) afetadas por um conjunto de arquivos.
// Uma suíte é afetada quando ela mesma muda ou quando muda qualquer arquivo do seu fecho: os
// SQL e testes .ts que o script cita e, recursivamente, os `\i`/`\ir` desses SQL (os testes
// incluem as migrations assim). Migration nova sem nenhuma suíte que a inclua cai nas cadeias
// completas, para que ao menos a aplicação em banco limpo seja provada.
//
// Suítes que exigem a stack Supabase local ou Deno (N2/N3) ficam fora e são listadas no stderr
// como puladas, nunca omitidas em silêncio.
//
// Uso: node scripts/local/selecionar-banco.mjs [--todos | arquivo...]   (sem argumentos: diff
//      contra origin/main mais alterações locais). Imprime um script por linha.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, normalize, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const CITACAO_NO_SCRIPT =
  /supabase\/(?:tests|migrations)\/[\w.-]+\.sql|[\w./-]+-postgres-local[\w.-]*\.test\.ts/g;
const INCLUSAO_SQL = /^\s*\\(i|ir|include|include_relative)\s+'?([^\s']+)'?/gm;
const EXIGE_STACK = /\bdeno\b|5542[1-5]|supabase (?:start|status)/;
const CADEIAS = [
  'scripts/testar-cadeia-migrations-local.sh',
  'scripts/testar-cadeia-migrations-sem-superusuario-local.sh',
];

export function fechoDoScript(raiz, script) {
  const fecho = new Set([script]);
  const pendentes = [];
  for (const [citado] of readFileSync(join(raiz, script), 'utf8').matchAll(CITACAO_NO_SCRIPT)) {
    pendentes.push(citado);
  }
  while (pendentes.length > 0) {
    const arquivo = pendentes.pop();
    if (fecho.has(arquivo) || !existsSync(join(raiz, arquivo))) continue;
    fecho.add(arquivo);
    if (!arquivo.endsWith('.sql')) continue;
    for (const [, comando, alvo] of readFileSync(join(raiz, arquivo), 'utf8').matchAll(
      INCLUSAO_SQL,
    )) {
      const base = comando === 'ir' || comando === 'include_relative' ? dirname(arquivo) : '.';
      pendentes.push(normalize(join(base, alvo)));
    }
  }
  return fecho;
}

export function listarSuites(raiz) {
  const suites = [];
  const puladas = [];
  for (const nome of readdirSync(join(raiz, 'scripts')).sort()) {
    if (!/^testar-.*\.sh$/.test(nome)) continue;
    const suite = `scripts/${nome}`;
    (EXIGE_STACK.test(readFileSync(join(raiz, suite), 'utf8')) ? puladas : suites).push(suite);
  }
  return { suites, puladas };
}

export function selecionarSuites(raiz, alterados, suites = listarSuites(raiz).suites) {
  const alteradosSet = new Set(alterados);
  const selecionadas = new Set();
  const cobertos = new Set();
  for (const suite of suites) {
    const fecho = fechoDoScript(raiz, suite);
    for (const arquivo of fecho) cobertos.add(arquivo);
    if ([...fecho].some((arquivo) => alteradosSet.has(arquivo))) selecionadas.add(suite);
  }
  const migrationSemSuite = alterados.some(
    (arquivo) => /^supabase\/migrations\/.*\.sql$/.test(arquivo) && !cobertos.has(arquivo),
  );
  if (migrationSemSuite) for (const cadeia of CADEIAS) selecionadas.add(cadeia);
  return [...selecionadas].sort();
}

function arquivosAlterados(raiz) {
  const git = (...args) => execFileSync('git', args, { cwd: raiz, encoding: 'utf8' });
  const base = git('merge-base', 'origin/main', 'HEAD').trim();
  const nomes = [
    ...git('diff', '--name-only', base).split('\n'),
    ...git('ls-files', '--others', '--exclude-standard').split('\n'),
  ];
  return [...new Set(nomes.filter(Boolean))];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const raiz = process.cwd();
  const argumentos = process.argv.slice(2);
  const { suites, puladas } = listarSuites(raiz);
  const todos = argumentos[0] === '--todos';
  const alterados = todos
    ? []
    : argumentos.length > 0
      ? argumentos.map((arquivo) => relative(raiz, arquivo))
      : arquivosAlterados(raiz);
  const afetadas = (lista) => (todos ? lista : selecionarSuites(raiz, alterados, lista));
  for (const suite of afetadas(puladas).filter((suite) => puladas.includes(suite))) {
    console.error(`PULADA (exige stack Supabase local ou Deno): ${suite}`);
  }
  for (const suite of afetadas(suites)) console.log(suite);
}
