import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import pg from 'pg';
import { carregarCofreNativo } from '../../netlify/functions/_shared/cofre-nativo.ts';
import { configurarDependenciasEdge } from '../../supabase/functions/_shared/edge/dependencias-edge.ts';
import { dispararCronLocal, type SqlLocal } from './agenda-espelho-cron-local.ts';
import {
  agendaFicticia,
  type iniciarStubEspelho,
  leitorFicticio,
} from './agenda-espelho-stub-local.ts';
import { pessoa } from './tipos.ts';

const titular = pessoa(0);
const controle = pessoa(2);
const semCaso = pessoa(4);
const inativo = pessoa(5);
const concessaoTitular = '30000000-0000-4000-8000-000000000000';
const concessaoControle = '30000000-0000-4000-8000-000000000002';
const novaConcessao = '30000000-0000-4000-8000-000000000060';
const executor = 'ffcmapp_agenda_espelho_executor';
const login = 'ffcmapp_vault_login';
const fila = 'operacao.agenda_espelho_profissional';
const semResiduos = (u: string) =>
  ['item', 'limpeza', 'mutacao', 'retirada_acl', 'criacao_abandonada']
    .map(
      (sufixo) =>
        `not exists(select from operacao.agenda_espelho_${sufixo} where usuario_id='${u}')`,
    )
    .join(' and ');

export function conferirTitularAntesDeIsolar(sql: SqlLocal) {
  assert.equal(
    sql(`select exists(select from operacao.agenda_espelho_concessoes where usuario_id='${titular}'
      and id='${concessaoTitular}')
    and not exists(select from cadastro.acesso_paciente where usuario_id='${titular}')
    and not exists(select from ${fila} where usuario_id='${titular}' and
      (agenda_id is not null or concessao_compartilhada is not null or suspender
        or revogacao_desde is not null or tentativas<>0 or piloto_inscricao is not null))
    and ${semResiduos(titular)}`),
    't',
    'T elegível e sem histórico institucional',
  );
}

export function lerExclusao(sql: SqlLocal, inscricao: string, baixada: boolean) {
  assert.match(inscricao, /^[a-f0-9-]{36}$/);
  const xmin = sql(`select p.xmin::text from ${fila} p
    join identidade.agenda_importacao_inscricao i on i.id=p.piloto_inscricao
    join public.usuario u on u.id=p.usuario_id
    where p.usuario_id='${titular}' and i.usuario_id=p.usuario_id and i.id='${inscricao}'
      and p.piloto_concessao='${concessaoTitular}' and i.concessao_id=p.piloto_concessao
      and (i.revogada_em is not null)=${baixada} and u.ativo and u.perfil='profissional'
      and p.pendente_em is null and p.agenda_id is null and p.concessao_compartilhada is null
      and not p.suspender and p.revogacao_desde is null
      and not exists(select from operacao.agenda_espelho_concessoes where usuario_id=p.usuario_id)
      and not exists(select from cadastro.acesso_paciente where usuario_id=p.usuario_id)
      and ${semResiduos(titular)}
      ${
        baixada
          ? `and not exists(select from identidade.agenda_importacao_conta where usuario_id=p.usuario_id)
        and not exists(select from vault.secrets where name='ffcmapp.agenda_importacao.refresh.'||p.usuario_id)
        and exists(select from identidade.agenda_importacao_compromisso where usuario_id=p.usuario_id
          and evento_id='m2' and cancelado and titulo_cifrado is null and inicio is null and fim is null)`
          : ''
      }`);
  assert.match(xmin, /^\d+$/, 'trio original de T, fila isolada e sem resíduos');
  return xmin;
}

export function trocarConcessaoTitular(sql: SqlLocal) {
  sql(`begin isolation level read committed;
    update identidade.concessao_equipe set estado='revogada',revogada_em=clock_timestamp(),
      revogada_por_usuario_id='${pessoa(1)}',motivo_revogacao_cifrado=motivo_cifrado
      where id='${concessaoTitular}' and usuario_id='${titular}' and estado='vinculada';
    insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,
      usuario_id,subject_google,motivo_cifrado,criada_em,vinculada_em)
    select '${novaConcessao}',email_cifrado,email_hmac,perfil,metodo,'vinculada',
      usuario_id,subject_google,motivo_cifrado,now(),now()
    from identidade.concessao_equipe where id='${concessaoTitular}' and estado='revogada';
    commit;`);
  assert.equal(
    sql(`select exists(select from identidade.concessao_equipe nova
      join identidade.concessao_equipe antiga using(usuario_id,subject_google)
      where nova.usuario_id='${titular}' and nova.id='${novaConcessao}' and nova.estado='vinculada'
      and nova.metodo='google_workspace' and nova.perfil='profissional'
      and antiga.id='${concessaoTitular}' and antiga.estado='revogada')`),
    't',
    'nova concessão vinculada ao mesmo titular e subject',
  );
  sql(`begin isolation level read committed;
    select operacao.agenda_espelho_iniciar();
    select operacao.agenda_espelho_enfileirar('${titular}',true);
    commit;`);
}

export function observarDiario(sql: SqlLocal, acao: string, marca?: string) {
  if (acao === 'retirar_acl') {
    assert.equal(
      sql(
        `select count(*) from operacao.agenda_espelho_retirada_acl where usuario_id='${controle}'`,
      ),
      '1',
      'retirada registrada antes do DELETE',
    );
  } else {
    const tentativa = sql(`select tentativa from operacao.agenda_espelho_mutacao
      where usuario_id='${controle}' and tarefa->>'usuario'='${controle}'
      and tarefa->>'acao'='${acao}' and iniciada_em is not null
      ${acao === 'compartilhar' ? `and tarefa->>'concessao'='${concessaoControle}'` : ''}`);
    assert.match(tentativa, /^[a-f0-9-]{36}$/, 'intenção de C+ já confirmada e iniciada');
    if (acao === 'criar_agenda')
      assert.equal(
        marca,
        `ffcmapp:agenda:${createHash('sha256').update(`${controle}:${tentativa}`).digest('hex')}`,
      );
  }
  assert.equal(
    sql(`begin isolation level read committed;
      do $$ begin
        perform from ${fila} where usuario_id='${controle}' for update nowait;
        raise exception 'AGENDA_FIXTURE_FILA_CONTROLE_DESTRAVADA';
      exception when sqlstate '55P03' then null;
      end $$;
      select true;
      rollback;`),
    't',
    'linha de despacho ocupada durante a mutação observada',
  );
}

async function provarBarreiraDoPool(senha: string, inscricaoTitular: string) {
  const pool = new pg.Pool({
    host: '127.0.0.1',
    port: 55465,
    user: `${login}.pooler-dev`,
    database: 'postgres',
    password: senha,
    ssl: false,
    max: 1,
    connectionTimeoutMillis: 5000,
  });
  try {
    const cliente = await pool.connect();
    async function transacao(provar: () => Promise<void>) {
      // Mesma abertura do runtime Edge. Conferir o default efetivo, sem corrigi-lo na prova.
      await cliente.query('BEGIN');
      try {
        assert.equal(
          (await cliente.query('show transaction_isolation')).rows[0]?.transaction_isolation,
          'read committed',
        );
        await provar();
      } finally {
        await cliente.query('ROLLBACK');
      }
    }
    try {
      for (const papel of [
        'ffcmapp_agenda_importacao_operador',
        'ffcmapp_agenda_importacao_owner',
        'ffcmapp_agenda_espelho_owner',
      ]) {
        await transacao(async () => {
          await assert.rejects(cliente.query(`set local role ${papel}`), { code: '42501' });
        });
      }
      for (const papel of [login, executor]) {
        await transacao(async () => {
          if (papel === executor) await cliente.query(`set local role ${executor}`);
          // Consultar por OID permite verificar EXECUTE mesmo sem USAGE no schema.
          const r = await cliente.query(`select current_user as papel, session_user as login,
            has_schema_privilege(current_user, n.oid, 'USAGE') as uso_schema,
            has_function_privilege(current_user, p.oid, 'EXECUTE') as executavel
            from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
            where n.nspname='identidade' and p.proname='agenda_importacao_isolar_teste'
              and pg_catalog.oidvectortypes(p.proargtypes)='uuid, uuid, uuid'`);
          assert.equal(r.rowCount, 1, 'assinatura exata da RPC de isolamento');
          const acl = r.rows[0];
          assert.equal(acl.papel, papel);
          assert.equal(acl.login, login);
          assert.equal(acl.executavel, false, 'RPC de isolamento sem EXECUTE para o runtime');
          await assert.rejects(
            cliente.query(
              'select identidade.agenda_importacao_isolar_teste($1::uuid,$2::uuid,$3::uuid)',
              [titular, concessaoTitular, inscricaoTitular],
            ),
            {
              code: '42501',
              message: acl.uso_schema
                ? 'permission denied for function agenda_importacao_isolar_teste'
                : 'permission denied for schema identidade',
            },
          );
        });
      }
      for (const registrar of [
        "select operacao.agenda_espelho_reservar($1::uuid,gen_random_uuid(),jsonb_build_object('acao','criar_agenda'))",
        'select operacao.agenda_espelho_iniciar_retirada_acl($1::uuid,gen_random_uuid())',
      ]) {
        await transacao(async () => {
          await cliente.query(`set local role ${executor}`);
          assert.deepEqual(
            (await cliente.query('select current_user as papel, session_user as login')).rows[0],
            { papel: executor, login },
          );
          await assert.rejects(cliente.query(registrar, [titular]), {
            code: '42501',
            message: 'AGENDA_PILOTO_SEM_DESPACHO',
          });
        });
      }
    } finally {
      cliente.release();
    }
  } finally {
    await pool.end();
  }
  console.log('Agenda local: READ COMMITTED, login D8 e executor do espelho conferidos.');
}

type ProvaEspelho = {
  sql: SqlLocal;
  edge: string;
  stub: Awaited<ReturnType<typeof iniciarStubEspelho>>;
  ajustesD8: Record<string, string>;
  inscricaoTitular: string;
  verificarTitular: () => void;
  consentir: () => Promise<void>;
};

export async function provarDespacho({
  sql,
  edge,
  stub,
  ajustesD8,
  inscricaoTitular,
  verificarTitular,
  consentir,
}: ProvaEspelho) {
  const { pool, referencias, keyIdAtestado } = configurarDependenciasEdge({
    ...process.env,
    ...ajustesD8,
  });
  const { cifra } = await carregarCofreNativo(pool, referencias, keyIdAtestado);
  const envelope = await cifra.cifrar(leitorFicticio, {
    tabela: 'identidade.concessao_equipe',
    campo: 'email',
    registro_id: concessaoControle,
    formato: 1,
  });
  const hex = Buffer.from(JSON.stringify(envelope)).toString('hex');
  assert.equal(
    sql(
      `select count(*) from cadastro.acesso_paciente where usuario_id='${controle}' and revogada_em is null`,
    ),
    '1',
  );
  assert.equal(
    sql(`select exists(select from operacao.agenda_espelho_concessoes where usuario_id='${controle}' and id='${concessaoControle}')
      and exists(select from operacao.agenda_espelho_concessoes where usuario_id='${semCaso}')
      and exists(select from public.usuario where id='${inativo}' and not ativo)
      and not exists(select from operacao.agenda_espelho_concessoes where usuario_id='${inativo}')
      and not exists(select from cadastro.acesso_paciente where usuario_id='${semCaso}')
      and not exists(select from operacao.agenda_espelho_origens where usuario_id in ('${controle}','${semCaso}'))
      and not exists(select from ${fila} where usuario_id='${inativo}')`),
    't',
    'C+ elegível sem eventos, C0 elegível sem caso e C− não selecionável',
  );
  sql(`update identidade.concessao_equipe set email_cifrado=convert_from(decode('${hex}','hex'),'UTF8')::jsonb
    where id='${concessaoControle}' and usuario_id='${controle}';`);
  assert.ok(process.env.FFCM_VAULT_DB_PASSWORD);
  await provarBarreiraDoPool(process.env.FFCM_VAULT_DB_PASSWORD, inscricaoTitular);
  await consentir();
  verificarTitular();

  const filaAtual = () =>
    sql(`select coalesce(json_agg(to_jsonb(p)||jsonb_build_object('xmin',p.xmin::text)
    order by usuario_id)::text,'[]') from ${fila} p`);
  const recibo = () =>
    sql(
      "select coalesce((select resultado_em::text from operacao.agenda_espelho_despacho where resultado='ok'),'')",
    );
  const filaAntes = filaAtual();
  const chamadasAntes = stub.chamadas.length;
  const estadoCron = () => sql('select row_to_json(d) from operacao.agenda_espelho_despacho d');
  const reciboAntes = estadoCron();
  assert.equal(
    sql(
      `select exists(select from ${fila} where usuario_id='${controle}' and pendente_em<=clock_timestamp())`,
    ),
    't',
  );
  for (const chave of ['ausente', 'incorreta'] as const) {
    assert.equal((await dispararCronLocal(sql, edge, chave))?.status, 404);
    assert.equal(filaAtual(), filaAntes);
    assert.equal(stub.chamadas.length, chamadasAntes);
    assert.equal(estadoCron(), reciboAntes);
    assert.equal(sql('select count(*) from net.http_request_queue'), '0');
  }

  const disparoPositivo = async () => {
    const antes = recibo();
    const resposta = await dispararCronLocal(sql, edge);
    assert.equal(stub.erros(), 0, 'rotas e observações do dublê');
    assert.equal(resposta?.status, 200);
    const { confirmadas, falhas } = await resposta.json();
    assert.ok(Number.isInteger(confirmadas) && confirmadas > 0);
    assert.equal(falhas, 0);
    const depois = recibo();
    assert.ok(depois && depois > antes, 'recibo ok posterior');
    assert.equal(sql('select count(*) from net.http_request_queue'), '0');
    console.log(`Agenda local: ${confirmadas} unidades confirmadas, zero falhas.`);
  };
  const controlesDrenados = (compartilhada: boolean) => {
    assert.equal(
      sql(`select exists(select from ${fila} where usuario_id='${controle}'
        and agenda_id='${agendaFicticia}' and ultimo_resultado='confirmado' and not suspender
        and pendente_em is null and revogacao_desde is null
        and concessao_compartilhada ${compartilhada ? `= '${concessaoControle}'` : 'is null'})
        and exists(select from ${fila} where usuario_id='${semCaso}' and ultimo_resultado='confirmado'
          and agenda_id is null and concessao_compartilhada is null and not suspender and pendente_em is null)
        and not exists(select from ${fila} where usuario_id='${inativo}' or pendente_em is not null)
        and ${semResiduos(controle)} and ${semResiduos(semCaso)}`),
      't',
      'fila e diário encerrados para C+, C0 sem materialização, C− sem seleção',
    );
    verificarTitular();
  };
  await disparoPositivo();
  assert.deepEqual(stub.mutacoes, ['criar_agenda', 'compartilhar']);
  assert.deepEqual(stub.papeis(), ['owner', 'reader']);
  controlesDrenados(true);
  const filaC0 = () => sql(`select xmin::text from ${fila} where usuario_id='${semCaso}'`);
  const xminC0 = filaC0();

  // O gatilho normal enfileira suspensão e limpeza ao baixar o único acesso de C+.
  assert.equal(
    sql(`update cadastro.acesso_paciente set revogada_em=clock_timestamp(), revogado_por_usuario_id='${pessoa(1)}',
      motivo_revogacao_cifrado=motivo_concessao_cifrado
      where id='50000000-0000-4000-8000-000000000032' and usuario_id='${controle}'
        and revogada_em is null returning 1;`),
    '1',
  );
  await disparoPositivo();
  assert.deepEqual(stub.mutacoes, ['criar_agenda', 'compartilhar', 'retirar_acl']);
  assert.deepEqual(stub.papeis(), ['owner']);
  controlesDrenados(false);
  assert.equal(filaC0(), xminC0);
  assert.equal(
    await dispararCronLocal(sql, edge),
    null,
    'sem trabalho devido, o cron não gera pedido',
  );
  console.log('AGENDA_PILOTO_DESPACHO_POOLS_OK');
}
