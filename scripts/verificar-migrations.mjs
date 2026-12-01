// Checagem estática das migrations antes do push. Pega o escape de 25/11/2026 (#88): duas
// migrations com o mesmo prefixo (20261125030000, 20261125040000) davam 23505 em banco limpo e
// apareciam como pendentes no remoto. Regras:
//   1. nome no formato <14 dígitos>_<minúsculas, dígitos e _>.sql;
//   2. prefixo (versão) único;
//   3. migration que não existe em origin/main precisa ter versão maior que a maior versão de
//      origin/main, porque o `supabase db push` recusa migration fora de ordem sem --include-all.
// Sem origin/main local (clone raso), a regra 3 é pulada com aviso.
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PASTA = 'supabase/migrations';
const FORMATO = /^(\d{14})_[a-z0-9_]+\.sql$/;

/**
 * @param {{ atuais: string[], base?: string[] }} migrations nomes dos arquivos (sem pasta)
 * @returns {string[]} erros
 */
export function verificarMigrations({ atuais, base }) {
  const erros = [];
  const porVersao = new Map();
  for (const nome of atuais) {
    const formato = nome.match(FORMATO);
    if (!formato) {
      erros.push(`${PASTA}/${nome}: nome fora do formato <14 dígitos>_<a-z0-9_>.sql.`);
      continue;
    }
    porVersao.set(formato[1], [...(porVersao.get(formato[1]) ?? []), nome]);
  }
  for (const [versao, nomes] of porVersao) {
    if (nomes.length > 1) erros.push(`versão ${versao} repetida: ${nomes.join(', ')}.`);
  }
  if (base) {
    const existentes = new Set(base);
    const maior =
      base
        .map((nome) => nome.slice(0, 14))
        .filter((v) => /^\d{14}$/.test(v))
        .sort()
        .at(-1) ?? '';
    for (const nome of atuais) {
      if (existentes.has(nome) || !FORMATO.test(nome)) continue;
      if (nome.slice(0, 14) <= maior) {
        erros.push(
          `${PASTA}/${nome}: migration nova com versão ≤ ${maior}, a maior de origin/main; renumere acima dela.`,
        );
      }
    }
  }
  return erros;
}

function migrationsDeOrigemMain(raiz) {
  try {
    return execFileSync('git', ['ls-tree', '--name-only', 'origin/main', `${PASTA}/`], {
      cwd: raiz,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .split('\n')
      .filter((linha) => linha.endsWith('.sql'))
      .map((linha) => linha.slice(PASTA.length + 1));
  } catch {
    return undefined;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const raiz = process.cwd();
  const atuais = readdirSync(join(raiz, PASTA)).filter((nome) => !nome.startsWith('.'));
  const base = migrationsDeOrigemMain(raiz);
  if (!base) console.warn('verificar:migrations: sem origin/main local; regra de ordem pulada.');
  const erros = verificarMigrations({ atuais, base });
  if (erros.length > 0) {
    console.error(`verificar:migrations encontrou ${erros.length} problema(s):`);
    for (const erro of erros) console.error(`- ${erro}`);
    process.exit(1);
  }
  console.log(`Migrations coerentes: ${atuais.length} arquivos, versões únicas e em ordem.`);
}
