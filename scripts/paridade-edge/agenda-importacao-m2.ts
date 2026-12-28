import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import pg from 'pg';
import { carregarCofreNativo } from '../../netlify/functions/_shared/cofre-nativo.ts';
import { configurarDependenciasEdge } from '../../supabase/functions/_shared/edge/dependencias-edge.ts';
import { pessoa, sessao } from './tipos.ts';

type Prova = {
  conferirIsolamento?: (inscricao: string) => void;
  sql: (texto: string) => string;
  operar: (dados: object, n?: 2 | 4) => Promise<Response>;
  conectar: () => Promise<Response>;
  chamadas: () => number;
  periodo: { inicio: string; fim: string };
  ajustesD8: Record<string, string>;
};

const id = '70000000-0000-4000-8000-000000000062';
const titulo = 'Manutenção fictícia';
const origem = 'https://agenda.example.test';
const ref = 'z'.repeat(20);
const revisaoDeploy = 'm2_1';

type InscricaoIsolada = Readonly<{ usuarioId: string; concessaoId: string; inscricaoId: string }>;

export async function conferirFonteAntesDaBaixa(
  consultar: (acao: 'credencial' | 'evidencias') => Promise<unknown>,
  trio?: InscricaoIsolada,
) {
  if (!trio) {
    await assert.rejects(consultar('credencial'), {
      code: '42501',
      message: 'AGENDA_IMPORTACAO_SEM_EXCLUSAO',
    });
    return;
  }

  const subject = `google-${trio.usuarioId}`;
  const esperado = {
    ref,
    revisaoDeploy,
    rpc: 'agenda_importacao_piloto',
    originalExecutavel: false,
    inscricoesAtivas: 1,
    titular: {
      inscricao: { ...trio, ativa: true, origem, subject },
      sessao: {
        usuarioId: trio.usuarioId,
        concessaoId: trio.concessaoId,
        sessaoId: sessao(0),
        perfil: 'profissional',
        vigente: true,
        vinculada: true,
      },
      conta: { subject, geracao: '1' },
    },
    exclusaoEspelho: {
      ...trio,
      selecao: true,
      fila: true,
      gatilhos: true,
      cron: true,
      retomada: true,
    },
    identidadeDedicada: { ...trio, subjectVerificado: subject, exclusivaParaTeste: true },
  };
  // O caso com marca prova somente evidências, sem obter o refresh da conta.
  const evidencia = await consultar('evidencias');
  assert.ok(isDeepStrictEqual(evidencia, esperado), 'evidências da inscrição isolada divergentes');
}

// Apenas estado anterior fictício. Nenhum aceite ou consentimento hospedado.
async function preparar({
  sql,
  ajustesD8,
  conferirIsolamento,
}: Pick<Prova, 'sql' | 'ajustesD8' | 'conferirIsolamento'>) {
  const n = conferirIsolamento ? 0 : 2;
  const u = pessoa(n);
  const { pool, referencias, keyIdAtestado } = configurarDependenciasEdge({
    ...process.env,
    ...ajustesD8,
  });
  const { cifra } = await carregarCofreNativo(pool, referencias, keyIdAtestado);
  const envelope = await cifra.cifrar(titulo, {
    tabela: 'identidade.agenda_importacao_compromisso',
    registro_id: id,
    campo: 'titulo',
    formato: 1,
  });
  const hex = Buffer.from(JSON.stringify(envelope)).toString('hex');
  const inscricaoSql = `begin isolation level read committed;
    select concessao_id as concessao from identidade.sessao
      where usuario_id='${u}' and session_id='${sessao(n)}' \\gset
    set local role ffcmapp_agenda_importacao_operador;
    select identidade.agenda_importacao_inscrever_teste('${u}',:'concessao','${origem}','${ref}','${revisaoDeploy}') as inscricao \\gset
    ${conferirIsolamento ? `select identidade.agenda_importacao_isolar_teste('${u}',:'concessao',:'inscricao') as isolou \\gset` : ''}
    reset role;`;
  const semear = `insert into identidade.agenda_importacao_conta(usuario_id,subject,geracao,inscricao_id)
      select usuario_id,subject,1,id from identidade.agenda_importacao_inscricao where id=:'inscricao';
    insert into identidade.agenda_importacao_compromisso(id,usuario_id,subject,evento_id,revisao,titulo_cifrado,inicio,fim)
      select '${id}',usuario_id,subject,'m2','evento_v1',convert_from(decode('${hex}','hex'),'utf8')::jsonb,
        '2026-12-11T14:00:00Z','2026-12-11T15:00:00Z'
      from identidade.agenda_importacao_inscricao where id=:'inscricao';
    do $$ begin
      perform identidade.agenda_importacao_token('${u}','gravar',gen_random_uuid()::text);
    end $$;
    commit;`;
  if (!conferirIsolamento) {
    sql(inscricaoSql + semear);
    return;
  }
  const [inscricao, concessao] = sql(
    `${inscricaoSql} commit; select :'inscricao', :'concessao';`,
  ).split('|');
  assert.ok(inscricao && concessao, 'trio da inscrição fictícia ausente no preparo');
  assert.match(inscricao, /^[a-f0-9-]{36}$/);
  assert.match(concessao, /^[a-f0-9-]{36}$/);
  conferirIsolamento(inscricao);
  sql(`begin;
    \\set inscricao '${inscricao}'
    insert into identidade.agenda_importacao_conta(usuario_id,subject,geracao)
      values ('${pessoa(4)}','google-${pessoa(4)}',1);
    do $$ begin
      perform identidade.agenda_importacao_token('${pessoa(4)}','gravar',gen_random_uuid()::text);
    end $$;
    ${semear}`);
  return { usuarioId: u, concessaoId: concessao, inscricaoId: inscricao };
}

// O ID fica no psql. Uma nova conexão confere o commit e a trilha na mesma transação da baixa.
function revogar(sql: Prova['sql'], u: string) {
  sql(`begin;
    select id as inscricao from identidade.agenda_importacao_inscricao
      where usuario_id='${u}' and origem='${origem}' and alvo_ref='${ref}'
        and revisao='${revisaoDeploy}' and revogada_em is null for update \\gset
    set local role ffcmapp_agenda_importacao_operador;
    select identidade.agenda_importacao_revogar_teste(:'inscricao','interrupcao');
    commit;`);
  assert.equal(
    sql(`select not exists(select from identidade.agenda_importacao_inscricao where revogada_em is null)
    and exists(select from identidade.agenda_importacao_inscricao i
      join identidade.agenda_importacao_trilha t on t.inscricao_id=i.id
      join identidade.agenda_importacao_conta c on c.inscricao_id=i.id
      where i.usuario_id='${u}' and i.revogada_em is not null and t.acao='revogar'
        and t.motivo='interrupcao' and t.operador=session_user::regrole::oid and t.xmin=i.xmin
        and exists(select from identidade.agenda_importacao_trilha a
          where a.inscricao_id=i.id and a.acao='inscrever' and a.motivo='prova_ficticia'
            and a.operador=t.operador))`),
    't',
  );
  console.log('AGENDA_M2_REVOGACAO_AUDITADA_OK');
}

// Pool apenas do cliente da prova. A Edge usa uma conexão por operação ao Supavisor.
async function comPool(prova: Prova, anterior: boolean, trio?: InscricaoIsolada) {
  const n = prova.conferirIsolamento ? 0 : 2;
  const u = pessoa(n);
  const pool = new pg.Pool({
    host: '127.0.0.1',
    port: 55465,
    user: 'ffcmapp_vault_login.pooler-dev',
    database: 'postgres',
    password: process.env.FFCM_VAULT_DB_PASSWORD,
    ssl: false,
    max: 1,
    connectionTimeoutMillis: 5000,
  });
  try {
    const cliente = await pool.connect();
    async function chamar(
      rpc: 'piloto' | 'piloto_interno' | 'comando',
      acao: string,
      sid = sessao(n),
      usuario = u,
    ) {
      await cliente.query('BEGIN');
      try {
        await cliente.query('SET LOCAL ROLE ffcmapp_agenda_importacao_executor');
        if (prova.conferirIsolamento) {
          const papel = await cliente.query(`select current_user as executor, session_user as login,
            current_setting('transaction_isolation') as isolamento`);
          assert.deepEqual(papel.rows[0], {
            executor: 'ffcmapp_agenda_importacao_executor',
            login: 'ffcmapp_vault_login',
            isolamento: 'read committed',
          });
        }
        const acl = await cliente.query(
          `select has_function_privilege(current_user,
            'identidade.agenda_importacao_${rpc}(uuid,uuid,text,jsonb)','EXECUTE') as permitido`,
        );
        assert.equal(acl.rows[0]?.permitido, rpc === 'piloto');
        const chamada = `identidade.agenda_importacao_${rpc}($1::uuid,$2::uuid,$3::text,$4::jsonb)`;
        const projecao =
          acao === 'evidencias' ? chamada : `jsonb_array_length(${chamada} #> '{lista,itens}')`;
        const resultado = await cliente.query<{ resultado: unknown }>(
          `select ${projecao} as resultado`,
          [
            usuario,
            sid,
            acao,
            JSON.stringify({
              ...prova.periodo,
              id,
              origem,
              ref,
              revisaoDeploy,
            }),
          ],
        );
        return resultado.rows[0]?.resultado;
      } finally {
        // Inclusive no caso de uma negativa falhar e tentar escrever.
        await cliente.query('ROLLBACK');
      }
    }
    try {
      assert.equal(await chamar('piloto', 'lista_local'), 1);
      if (anterior) {
        await conferirFonteAntesDaBaixa((acao) => chamar('piloto', acao), trio);
        if (trio) console.log('AGENDA_M2_FONTE_COM_MARCA_OK');
        revogar(prova.sql, u);
      }
      for (const rpc of ['comando', 'piloto_interno'] as const) {
        // 'listar' é válida nos dois corpos. Uma falha de validação não serve como prova de ACL.
        await assert.rejects(chamar(rpc, 'listar'), { code: '42501' });
      }
      for (const acao of ['lista_local', 'retirar', 'desconectar']) {
        await assert.rejects(chamar('piloto', acao, sessao(4)), {
          code: '28000',
          message: 'AGENDA_IMPORTACAO_SESSAO_ENCERRADA',
        });
      }
      if (prova.conferirIsolamento)
        await assert.rejects(chamar('piloto', 'retirar', sessao(4), pessoa(4)), {
          code: '42501',
          message: 'AGENDA_IMPORTACAO_RECUSADA',
        });
      for (const acao of [
        'evidencias',
        'registrar',
        'conectar',
        'credencial',
        'importar',
        'atualizar',
      ]) {
        await assert.rejects(chamar('piloto', acao), {
          code: '42501',
          message: 'AGENDA_IMPORTACAO_FONTE_RECUSADA',
        });
      }
      assert.equal(await chamar('piloto', 'lista_local'), 1);
    } finally {
      cliente.release();
    }
    assert.equal(pool.waitingCount, 0);
    assert.equal(pool.totalCount, 1);
    assert.equal(pool.idleCount, pool.totalCount);
  } finally {
    await pool.end();
  }
  assert.equal(pool.totalCount, 0);
}

export async function provarRecuperacao(prova: Prova) {
  const u = pessoa(prova.conferirIsolamento ? 0 : 2);
  const { operar, sql, periodo, ajustesD8 } = prova;
  assert.equal(process.env.FFCM_PILHA_SLOT, '3');
  assert.equal(process.env.FFCM_INTEGRACOES_REAIS_LOCAL, '0');
  assert.equal(process.env.FFCM_SUPABASE_URL, 'http://127.0.0.1:55461');
  assert.equal(ajustesD8.FFCM_VAULT_DB_USER, 'ffcmapp_vault_login.pooler-dev');
  assert.equal(ajustesD8.FFCM_VAULT_DB_HOST, '127.0.0.1');
  assert.equal(ajustesD8.FFCM_VAULT_DB_PORT, '55465');
  assert.equal(ajustesD8.FFCM_AGENDA_IMPORTACAO_PILOTO, '');
  assert.ok(process.env.FFCM_VAULT_DB_PASSWORD);
  assert.equal(prova.chamadas(), 0);
  const refresh = (usuario = u) =>
    sql(
      `select exists(select from vault.secrets where name='ffcmapp.agenda_importacao.refresh.${usuario}')`,
    );
  const lista = async (n: 2 | 4, total: number, conectada: boolean) => {
    const r = await operar({ acao: 'listar', ...periodo }, n);
    assert.equal(r.status, 200);
    const dados = await r.json();
    assert.equal(dados.disponivel, false);
    assert.equal(dados.conectada, conectada);
    assert.equal(dados.itens.length, total);
    if (total) assert.ok(dados.itens[0].id === id && dados.itens[0].titulo === titulo);
  };
  const fechado = async () => {
    assert.equal((await prova.conectar()).status, 503);
    assert.equal((await operar({ acao: 'previa', ...periodo })).status, 503);
    assert.equal((await operar({ acao: 'conferir', id })).status, 503);
    assert.equal(prova.chamadas(), 0);
  };
  assert.equal(refresh(), 'f');
  const trio = await preparar(prova);
  assert.equal(Boolean(trio), Boolean(prova.conferirIsolamento));
  assert.equal(refresh(), 't');
  await lista(2, 1, true);
  await fechado();
  console.log('AGENDA_M2_OFERTA_FECHADA_OK');
  await comPool(prova, true, trio);
  await comPool(prova, false);
  console.log('AGENDA_M2_POOLS_E_RPCS_OK');
  await fechado();
  await lista(4, 0, Boolean(prova.conferirIsolamento));
  assert.equal(
    sql(
      'select not exists(select from identidade.agenda_importacao_inscricao where revogada_em is null)',
    ),
    't',
  );
  const retirar = { acao: 'retirar', id };
  assert.equal((await operar(retirar, 4)).ok, false);
  // Desconectar na sessão 4 afeta apenas a própria conta.
  if (prova.conferirIsolamento) assert.equal(refresh(pessoa(4)), 't');
  assert.equal((await operar({ acao: 'desconectar' }, 4)).status, 200);
  if (prova.conferirIsolamento) {
    assert.equal(refresh(pessoa(4)), 'f');
    await lista(4, 0, false);
  }
  await lista(2, 1, true);
  assert.equal(refresh(), 't');
  assert.equal((await operar(retirar)).status, 200);
  await lista(2, 0, true);
  assert.equal(refresh(), 't');
  assert.equal((await operar({ acao: 'desconectar' })).status, 200);
  await lista(2, 0, false);
  assert.equal(refresh(), 'f');
  assert.equal(
    sql(`select not exists(select from identidade.agenda_importacao_conta where usuario_id='${u}')
    and exists(select from identidade.agenda_importacao_compromisso where id='${id}' and usuario_id='${u}'
      and cancelado and titulo_cifrado is null and inicio is null and fim is null)`),
    't',
  );
  await fechado();
  console.log('AGENDA_M2_MANUTENCAO_PRIVADA_SEM_REFRESH_OK');
  return trio?.inscricaoId;
}

export { preparar as prepararFixtureM2, revogar as revogarFixtureM2, id as itemFixtureM2 };
