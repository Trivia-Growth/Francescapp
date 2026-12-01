// O seletor decide quais provas de autorização/RLS rodam antes do push: suíte esquecida aqui é
// prova de RLS que não roda. Usa o repositório real, sem banco.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { listarSuites, selecionarSuites } from './selecionar-banco.mjs';

const raiz = fileURLToPath(new URL('../..', import.meta.url));

test('migration incluída por \\ir num SQL de teste seleciona a suíte que roda esse SQL', () => {
  const selecionadas = selecionarSuites(raiz, [
    'supabase/migrations/20261126300000_avisos_no_app.sql',
  ]);
  assert.ok(selecionadas.includes('scripts/testar-avisos-local.sh'), selecionadas.join(', '));
});

test('SQL de teste incluído indiretamente também seleciona', () => {
  // avisos_no_app_local.sql inclui pendencia_operacoes_local.sql.
  const selecionadas = selecionarSuites(raiz, ['supabase/tests/pendencia_operacoes_local.sql']);
  assert.ok(selecionadas.includes('scripts/testar-avisos-local.sh'));
});

test('migration nova sem suíte cai nas cadeias completas', () => {
  assert.deepEqual(selecionarSuites(raiz, ['supabase/migrations/29991231000000_nova.sql']), [
    'scripts/testar-cadeia-migrations-local.sh',
    'scripts/testar-cadeia-migrations-sem-superusuario-local.sh',
  ]);
});

test('arquivo fora do banco não seleciona nada', () => {
  assert.deepEqual(selecionarSuites(raiz, ['web/index.html', 'AGENTS.md']), []);
});

test('suítes que exigem stack Supabase ou Deno ficam listadas como puladas', () => {
  const { suites, puladas } = listarSuites(raiz);
  assert.ok(puladas.includes('scripts/testar-regras-atendimento-supabase-local.sh'));
  assert.ok(!suites.includes('scripts/testar-regras-atendimento-supabase-local.sh'));
  assert.ok(suites.length > 100);
});
