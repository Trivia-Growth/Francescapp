import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type pg from 'pg';
import {
  candidato,
  conferirBytes,
  conferirExtracao,
  entradas,
  fixarArtefato,
  sha256,
} from './agenda-reentrega-artefato.ts';
import {
  aplicarManifesto,
  conferirExecutor,
  conferirSnapshot,
  type Snapshot,
} from './agenda-reentrega-banco.ts';
import { conferirIntervalo } from './agenda-reentrega-runtime.ts';

test('fixa o candidato e recusa TAR diferente mesmo com manifesto recalculado', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'agenda-manifesto-unitario.'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const bytes = execFileSync('git', ['archive', '--format=tar', candidato, '--', ...entradas], {
    maxBuffer: 20 * 1024 * 1024,
  });
  const publicar = (conteudo: Buffer) => {
    writeFileSync(join(dir, 'agenda-google.tar'), conteudo);
    writeFileSync(
      join(dir, 'agenda-google.tar.sha256'),
      `${sha256(conteudo)}  agenda-google.tar\n`,
    );
  };
  publicar(bytes);
  const fixo = fixarArtefato(dir);
  conferirBytes(bytes, fixo.digest);
  const adulterado = Buffer.concat([bytes, Buffer.from('alterado')]);
  publicar(adulterado);
  assert.throws(() => conferirBytes(adulterado, fixo.digest), /digest do artefato divergiu/);
  assert.throws(() => fixarArtefato(dir), /digest do artefato divergiu/);
});

test('recusa extração com arquivo faltante, estranho ou alterado', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'agenda-extracao-unitaria.'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const hash = 'ce013625030ba8dba906f756967f9e9ca394464a';
  const blobs = new Map([['arquivo', hash]]);
  assert.throws(() => conferirExtracao(dir, blobs), /inventário/);
  writeFileSync(join(dir, 'arquivo'), 'hello\n');
  conferirExtracao(dir, blobs);
  writeFileSync(join(dir, 'estranho'), '');
  assert.throws(() => conferirExtracao(dir, blobs), /inventário/);
  rmSync(join(dir, 'estranho'));
  writeFileSync(join(dir, 'arquivo'), 'mundo\n');
  assert.throws(() => conferirExtracao(dir, blobs), /blob extraído divergente/);
});

test('o intervalo só é aprovado por recusa de conexão e não por timeout ou resposta HTTP', () => {
  assert.equal(conferirIntervalo(Object.assign(new Error(), { code: 'ECONNREFUSED' })), true);
  assert.equal(conferirIntervalo(Object.assign(new Error(), { code: 'ETIMEDOUT' })), false);
  assert.equal(conferirIntervalo(new Response(null, { status: 503 })), false);
});

test('aplica a sequência fixada uma vez e registra o digest correspondente ao SQL recebido', () => {
  const sqlRecebido: string[] = [];
  const recibos: { migrationAplicada: { versao: string; digest: string } }[] = [];
  aplicarManifesto(
    (sql) => {
      sqlRecebido.push(sql);
      return '';
    },
    (recibo) => recibos.push(recibo as (typeof recibos)[number]),
  );
  assert.equal(recibos.length, 101);
  assert.equal(sqlRecebido.pop(), "notify pgrst, 'reload schema';");
  const versoes = recibos.map(({ migrationAplicada }) => migrationAplicada.versao);
  assert.deepEqual(versoes, [...new Set(versoes)].sort());
  assert.deepEqual(
    recibos.map(({ migrationAplicada }) => migrationAplicada.digest),
    sqlRecebido.map(sha256),
  );
});

test('o inventário exige fila conhecida, marca baixada e menor privilégio', () => {
  const snapshot: Snapshot = {
    banco: 'clone-ficticio',
    postmaster: 'inicio-ficticio',
    cronAtivo: 0,
    pgNet: 0,
    inscricoesAtivas: 0,
    estadosOAuth: 0,
    filaConhecida: 1,
    privado: { compromissos: 'a', contas: 'b', refresh: true },
    flags: { 'ffcm.agenda_google.espelho_ativo': false },
    marca: {
      usuarioId: '10000000-0000-4000-8000-000000000000',
      concessaoId: 'concessao',
      inscricaoId: 'inscricao',
      xmin: '12',
      baixada: true,
    },
    funcoes: [
      {
        assinatura: 'identidade.agenda_importacao_piloto(uuid,uuid,text,jsonb)',
        executor: true,
        login: false,
      },
    ],
    tabelas: [
      'identidade.agenda_importacao_inscricao',
      'identidade.agenda_importacao_trilha',
      'identidade.agenda_importacao_conta',
      'operacao.agenda_espelho_profissional',
    ].map((objeto) => ({ objeto, executor: false, colunas_executor: false })),
    institucional: { fila: 'a' },
  };
  conferirSnapshot(snapshot, 'inscricao');
  assert.throws(() => conferirSnapshot({ ...snapshot, pgNet: 1 }, 'inscricao'));
  assert.throws(() => conferirSnapshot({ ...snapshot, filaConhecida: 0 }, 'inscricao'));
  assert.throws(() =>
    conferirSnapshot({ ...snapshot, marca: { ...snapshot.marca, baixada: false } }, 'inscricao'),
  );
  assert.throws(
    () =>
      conferirSnapshot(
        {
          ...snapshot,
          tabelas: snapshot.tabelas.map((valor) => ({ ...valor, colunas_executor: true })),
        },
        'inscricao',
      ),
    /acesso direto/,
  );
});

test('o sentinela usa a estável, exige erro específico e devolve todas as transações', async () => {
  const comandos: string[] = [];
  const cliente = {
    async query(sql: string) {
      comandos.push(sql);
      if (sql.includes('current_setting'))
        return {
          rows: [
            {
              login: 'ffcmapp_vault_login',
              executor: 'ffcmapp_agenda_importacao_executor',
              isolamento: 'read committed',
            },
          ],
        };
      if (sql.includes("'lista_local'")) return { rows: [{ itens: [{ id: 'item' }] }] };
      if (sql.includes("'evidencias'"))
        throw Object.assign(new Error('AGENDA_IMPORTACAO_FONTE_RECUSADA'), { code: '42501' });
      if (sql.startsWith('select')) throw Object.assign(new Error('restrito'), { code: '42501' });
      return { rows: [] };
    },
  };
  await conferirExecutor(cliente as unknown as pg.Client, 'item', {});
  assert.equal(comandos.filter((sql) => sql === 'BEGIN ISOLATION LEVEL READ COMMITTED').length, 5);
  assert.equal(comandos.filter((sql) => sql === 'ROLLBACK').length, 5);
  assert.ok(comandos.every((sql) => !sql.includes('credencial')));
});
