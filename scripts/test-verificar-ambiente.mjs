// Contraprovas do verificar:ambiente com os escapes reais de 01/12/2026. Cada caso monta um
// repositório mínimo em diretório temporário, sem rede e sem valores de variáveis.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, test } from 'node:test';
import { verificarAmbiente } from './verificar-ambiente.mjs';

const REF = 'ndbzhtraromokxjjmoav';
const ANTIGO = 'drdpuxcllpymtoskmuqv';
const csp = (host) =>
  `<html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; form-action 'self' ${host} https://accounts.google.com"></head></html>`;

const BASE = {
  'config/ambientes.json': JSON.stringify({
    supabase: { ref: REF, regiao: 'sa-east-1' },
    netlify: { regiaoFunctions: 'gru' },
    refsAposentados: [ANTIGO],
    refsFicticios: ['abcdefghijklmnopqrst'],
    variaveis: { supabase: ['FFCM_SUPABASE_URL', 'FFCM_SUPABASE_AUTH_SECRET_KEY'] },
  }),
  'netlify/functions/auth.ts':
    'export const url = fonte.FFCM_SUPABASE_URL;\nexport const segredo = fonte.FFCM_SUPABASE_AUTH_SECRET_KEY;\n',
  'netlify/functions/auth.test.ts': 'const socket = process.env.FFCM_PG_SOCKET;\n',
  '.env.example': 'FFCM_SUPABASE_URL=\nFFCM_SUPABASE_AUTH_SECRET_KEY=\n',
  'netlify.toml':
    '[build]\n  functions = "netlify/functions"\n\n[functions."*"]\n  region = "gru"\n',
  'web/index.html': csp(`https://${REF}.supabase.co`),
  'scripts/teste-fixture.test.mjs': 'const url = "https://abcdefghijklmnopqrst.supabase.co";\n',
  'docs/historico.md': `O projeto antigo era ${ANTIGO}.\n`,
};

const temporarios = [];
afterEach(() => {
  for (const dir of temporarios.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function verificar(alteracoes = {}) {
  const raiz = mkdtempSync(join(tmpdir(), 'ffcm-ambiente-'));
  temporarios.push(raiz);
  const arquivos = { ...BASE, ...alteracoes };
  for (const [caminho, conteudo] of Object.entries(arquivos)) {
    if (conteudo === null) continue;
    mkdirSync(dirname(join(raiz, caminho)), { recursive: true });
    writeFileSync(join(raiz, caminho), conteudo);
  }
  const versionados = Object.keys(arquivos).filter(
    (caminho) => arquivos[caminho] !== null && !caminho.startsWith('web/dist/'),
  );
  return verificarAmbiente({ raiz, arquivos: versionados });
}

test('ambiente coerente passa; docs e fixture fictícia não acusam', () => {
  assert.deepEqual(verificar(), []);
});

test('contraprova #116: CSP com form-action no projeto antigo', () => {
  const erros = verificar({ 'web/index.html': csp(`https://${ANTIGO}.supabase.co`) });
  assert.ok(erros.some((erro) => erro.startsWith('web/index.html: form-action da CSP não inclui')));
  assert.ok(erros.some((erro) => erro.includes(`${ANTIGO}.supabase.co não é o projeto`)));
});

test('CSP da build também é conferida', () => {
  const erros = verificar({
    'web/dist/index.html': csp('https://drdpuxcllpymtoskmuqv.supabase.co'),
  });
  assert.deepEqual(erros, [
    `web/dist/index.html: form-action da CSP não inclui https://${REF}.supabase.co.`,
  ]);
});

test('ref aposentado sem .supabase.co em script ou draft é recusado', () => {
  const erros = verificar({
    'supabase/drafts/x.sql': `if p_projeto is distinct from '${ANTIGO}' then`,
  });
  assert.equal(erros.length, 1);
  assert.match(erros[0], /^supabase\/drafts\/x\.sql: cita o projeto aposentado/);
});

test('contraprova: .env.example sem variável lida pelo código', () => {
  const erros = verificar({ '.env.example': 'FFCM_SUPABASE_URL=\n' });
  assert.deepEqual(erros, ['.env.example: falta FFCM_SUPABASE_AUTH_SECRET_KEY, lida pelo código.']);
});

test('.env.example com variável que ninguém lê é recusado', () => {
  const erros = verificar({ '.env.example': `${BASE['.env.example']}FFCM_VAULT_KEY_REFERENCE=\n` });
  assert.deepEqual(erros, ['.env.example: FFCM_VAULT_KEY_REFERENCE não é lida pelo código.']);
});

test('variável nova no código sem declaração no manifesto é recusada', () => {
  const erros = verificar({
    'netlify/functions/novo.ts': 'const ligado = fonte.FFCM_NOVO_ATIVO;\n',
    '.env.example': `${BASE['.env.example']}FFCM_NOVO_ATIVO=\n`,
  });
  assert.deepEqual(erros, [
    'config/ambientes.json: FFCM_NOVO_ATIVO é lida pelo código e não está declarada.',
  ]);
});

test('contraprova: netlify.toml do ensaio marcado "não mesclar"', () => {
  const erros = verificar({
    'netlify.toml': '# ENSAIO da migração (não mesclar)\n[functions."*"]\n  region = "gru"\n',
  });
  assert.deepEqual(erros, ['netlify.toml: contém marcador de ensaio ("ENSAIO" ou "não mesclar").']);
});

test('região das Functions fora da região do Supabase é recusada', () => {
  const semRegiao = verificar({ 'netlify.toml': '[build]\n  functions = "netlify/functions"\n' });
  assert.deepEqual(semRegiao, [
    'netlify.toml: [functions."*"] region é ausente; o manifesto pede gru.',
  ]);
  const outra = verificar({ 'netlify.toml': '[functions."*"]\n  region = "pdx"\n' });
  assert.deepEqual(outra, ['netlify.toml: [functions."*"] region é pdx; o manifesto pede gru.']);
});
