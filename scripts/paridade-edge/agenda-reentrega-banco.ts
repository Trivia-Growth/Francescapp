import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import type pg from 'pg';
import { candidato, comando, sha256 } from './agenda-reentrega-artefato.ts';
import { pessoa, sessao } from './tipos.ts';

export type SqlLocal = (sql: string) => string;
const maximo = 'supabase/referencia/producao/versao-maxima.txt';

export function aplicarManifesto(sql: SqlLocal, registrar: (dados: unknown) => void) {
  const corte = readFileSync(maximo, 'utf8').trim();
  assert.match(corte, /^\d{14}$/);
  assert.equal(comando('git', ['show', `${candidato}:${maximo}`]), corte);
  const lista = readdirSync('supabase/migrations')
    .filter((nome) => nome.endsWith('.sql'))
    .sort()
    .map((nome) => {
      const versao = nome.match(/^(\d{14})_[a-zA-Z0-9_-]+\.sql$/)?.[1];
      assert.ok(versao, 'nome de migration inválido');
      return { versao, arquivo: `supabase/migrations/${nome}` };
    });
  assert.equal(new Set(lista.map(({ versao }) => versao)).size, lista.length);
  const previstos = comando('git', [
    'ls-tree',
    '-r',
    '--name-only',
    candidato,
    '--',
    'supabase/migrations',
  ])
    .split('\n')
    .sort();
  assert.deepEqual(
    lista.map(({ arquivo }) => arquivo),
    previstos,
  );
  const manifesto = lista
    .filter(({ versao }) => versao > corte)
    .map((entrada) => {
      const conteudo = readFileSync(entrada.arquivo, 'utf8');
      const blob = comando('git', ['rev-parse', `${candidato}:${entrada.arquivo}`]);
      assert.equal(comando('git', ['hash-object', entrada.arquivo]), blob);
      return { ...entrada, conteudo, digest: sha256(conteudo) };
    });
  assert.equal(manifesto.length, 101);
  for (const { conteudo, ...entrada } of manifesto) {
    sql(conteudo);
    registrar({ migrationAplicada: entrada });
  }
  sql("notify pgrst, 'reload schema';");
}

type Funcao = { assinatura: string; executor: boolean; login: boolean };
type Tabela = { objeto: string; executor: boolean; colunas_executor: boolean };
type Compromisso = { linha: string; camposPreservados: string; retirado: boolean };
export type Snapshot = {
  banco: string;
  postmaster: string;
  cronAtivo: number;
  pgNet: number;
  inscricoesAtivas: number;
  estadosOAuth: number;
  filaConhecida: number;
  marca: {
    usuarioId: string;
    concessaoId: string;
    inscricaoId: string;
    xmin: string;
    baixada: boolean;
  };
  privado: {
    compromissos: Record<string, Compromisso>;
    contas: Record<string, string>;
    refresh: Record<string, string>;
    inscricoes: Record<string, string>;
  };
  flags: Record<string, unknown>;
  funcoes: Funcao[];
  tabelas: Tabela[];
  institucional: Record<string, string>;
};
export function lerSnapshot(sql: SqlLocal, banco: string): Snapshot {
  const valor = JSON.parse(
    sql(readFileSync(new URL('./agenda-reentrega-snapshot.sql', import.meta.url), 'utf8')),
  );
  return { ...valor, banco };
}

export function conferirSnapshot(snapshot: Snapshot, inscricao: string) {
  assert.equal(snapshot.cronAtivo, 0);
  assert.equal(snapshot.pgNet, 0);
  assert.equal(snapshot.inscricoesAtivas, 0);
  assert.equal(snapshot.estadosOAuth, 0);
  assert.equal(snapshot.filaConhecida, 1);
  assert.equal(snapshot.flags['ffcm.agenda_google.espelho_ativo'], false);
  assert.equal(snapshot.marca.usuarioId, pessoa(0));
  assert.equal(snapshot.marca.inscricaoId, inscricao);
  assert.equal(snapshot.marca.baixada, true);
  assert.match(snapshot.marca.xmin, /^\d+$/);
  assert.deepEqual(
    snapshot.funcoes.filter((item) => item.executor).map((item) => item.assinatura),
    ['identidade.agenda_importacao_piloto(uuid,uuid,text,jsonb)'],
  );
  assert.equal(
    snapshot.funcoes.some((item) => item.login),
    false,
  );
  for (const objeto of [
    'identidade.agenda_importacao_inscricao',
    'identidade.agenda_importacao_trilha',
    'identidade.agenda_importacao_conta',
    'operacao.agenda_espelho_profissional',
  ]) {
    const tabela = snapshot.tabelas.find((linha) => linha.objeto === objeto);
    assert.ok(tabela && !tabela.executor && !tabela.colunas_executor, `acesso direto em ${objeto}`);
  }
}

export function conferirSnapshotFinal(
  antes: Snapshot,
  fim: Snapshot,
  titular: string,
  item: string,
) {
  const { privado: anterior, ...base } = antes;
  const { privado: atual, ...preservado } = fim;
  assert.deepEqual(preservado, base, 'escritas privadas alteraram o snapshot institucional ou ACL');

  const { [titular]: conta, ...outrasContas } = anterior.contas;
  const { [titular]: refresh, ...outrosRefresh } = anterior.refresh;
  const { [item]: compromisso, ...outrosItens } = anterior.compromissos;
  const { [item]: retirado, ...itensAtuais } = atual.compromissos;
  assert.ok(conta && refresh && compromisso, 'fixture privada original ausente');
  assert.equal(compromisso.retirado, false);
  assert.ok(retirado?.retirado, 'item deve permanecer com conteúdo privado retirado');
  assert.equal(
    retirado.camposPreservados,
    compromisso.camposPreservados,
    'metadados do item mudaram',
  );
  assert.deepEqual(atual.contas, outrasContas, 'só a conta titular pode ser removida');
  assert.deepEqual(atual.refresh, outrosRefresh, 'só o refresh titular pode ser removido');
  assert.deepEqual(atual.inscricoes, anterior.inscricoes, 'inscrição privada mudou');
  assert.deepEqual(itensAtuais, outrosItens, 'compromisso fora da retirada mudou');
}

export function conferirGuardaConsentimento(sql: SqlLocal) {
  sql(`begin;
    set local role ffcmapp_agenda_espelho_oauth_executor;
    do $$ begin
      if (identidade.agenda_espelho_status('${pessoa(1)}','${sessao(1)}')->>'conectada') is distinct from 'false' then
        raise exception 'controle positivo de Administradora indisponível';
      end if;
      begin
        perform identidade.agenda_espelho_registrar_state('${pessoa(1)}','${sessao(1)}',repeat('a',64),'fixture');
        raise exception 'consentimento institucional aceito com oferta fechada';
      exception when sqlstate '42501' then
        if sqlerrm <> 'CONSENTIMENTO_ESPELHO_RECUSADO' then raise; end if;
      end;
    end $$;
    rollback;`);
}

export async function conferirExecutor(cliente: pg.Client, item: string, periodo: object) {
  const titular = [pessoa(0), sessao(0)];
  async function transacao<T>(executar: () => Promise<T>): Promise<T> {
    await cliente.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    try {
      await cliente.query("SET LOCAL statement_timeout = '4s'");
      await cliente.query('SET LOCAL ROLE ffcmapp_agenda_importacao_executor');
      return await executar();
    } finally {
      await cliente.query('ROLLBACK');
    }
  }

  await transacao(async () => {
    const papeis = await cliente.query(`select session_user as login, current_user as executor,
      current_setting('transaction_isolation') as isolamento`);
    assert.deepEqual(papeis.rows[0], {
      login: 'ffcmapp_vault_login',
      executor: 'ffcmapp_agenda_importacao_executor',
      isolamento: 'read committed',
    });
    const resultado = await cliente.query(
      `select identidade.agenda_importacao_piloto(
      $1::uuid,$2::uuid,'lista_local',$3::jsonb) #> '{lista,itens}' as itens`,
      [...titular, JSON.stringify(periodo)],
    );
    assert.ok(resultado.rows[0]?.itens.some((atual: { id: string }) => atual.id === item));
  });

  for (const rpc of ['comando', 'piloto_interno']) {
    await assert.rejects(
      transacao(() =>
        cliente.query(
          `select identidade.agenda_importacao_${rpc}($1::uuid,$2::uuid,'listar',$3::jsonb)`,
          [...titular, JSON.stringify(periodo)],
        ),
      ),
      { code: '42501' },
    );
  }
  await assert.rejects(
    transacao(() =>
      cliente.query('select usuario_id from identidade.agenda_importacao_conta limit 1'),
    ),
    { code: '42501' },
  );
  await assert.rejects(
    transacao(() =>
      cliente.query(
        "select identidade.agenda_importacao_piloto($1::uuid,$2::uuid,'evidencias',$3::jsonb)",
        [
          ...titular,
          JSON.stringify({
            origem: 'https://agenda.example.test',
            ref: 'z'.repeat(20),
            revisaoDeploy: 'm2_1',
          }),
        ],
      ),
    ),
    { code: '42501', message: 'AGENDA_IMPORTACAO_FONTE_RECUSADA' },
  );
}
