// Contraprovas do verificar:migrations, incluindo as migrations gêmeas reais de 25/11/2026.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verificarMigrations } from './verificar-migrations.mjs';

const BASE = ['20261125020000_audio.sql', '20261125030000_audio_expurgo_privado.sql'];

test('migrations em ordem e com versão única passam', () => {
  assert.deepEqual(
    verificarMigrations({ atuais: [...BASE, '20261201100000_nova.sql'], base: BASE }),
    [],
  );
});

test('contraprova #88: duas migrations com o mesmo prefixo', () => {
  const erros = verificarMigrations({
    atuais: [...BASE, '20261125030000_plano_crise_case_manager_atual.sql'],
  });
  assert.deepEqual(erros, [
    'versão 20261125030000 repetida: 20261125030000_audio_expurgo_privado.sql, 20261125030000_plano_crise_case_manager_atual.sql.',
  ]);
});

test('migration nova abaixo da maior versão de origin/main é recusada', () => {
  const erros = verificarMigrations({
    atuais: [...BASE, '20261125025000_fora_de_ordem.sql'],
    base: BASE,
  });
  assert.equal(erros.length, 1);
  assert.match(
    erros[0],
    /20261125025000_fora_de_ordem\.sql: migration nova com versão ≤ 20261125030000/,
  );
});

test('nome fora do formato é recusado', () => {
  for (const nome of [
    '2026112503000_curto.sql',
    '20261201100000-Nova.sql',
    '20261201100000_nova.SQL',
  ]) {
    assert.equal(verificarMigrations({ atuais: [nome] }).length, 1, nome);
  }
});

test('sem origin/main, só formato e unicidade valem', () => {
  assert.deepEqual(verificarMigrations({ atuais: ['20261101000000_antiga.sql'] }), []);
});
