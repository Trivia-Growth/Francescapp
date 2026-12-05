-- Reversão funcional de B5, para ensaio. Preserva o histórico cifrado, a auditoria
-- e os ajustes dos pesos. A Central volta à carga anterior a B5 e a RPC privada de
-- classificação é desativada. Executar com autorização de release; a transação termina desfeita.
begin;
set local lock_timeout = '5s';

do $$
begin
  if not pg_has_role(current_user, 'ffcmapp_central_atencao_owner', 'SET') then
    if exists (select 1 from pg_auth_members where roleid = 'ffcmapp_central_atencao_owner'::regrole
      and member = current_user::regrole and grantor = current_user::regrole) then
      raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET';
    end if;
    execute format('grant ffcmapp_central_atencao_owner to %I with inherit false, set true granted by %I',
      current_user, current_user);
    perform set_config('ffcmapp.b5_rollback_membro', 'true', true);
  end if;
  if not has_schema_privilege('ffcmapp_central_atencao_owner', 'operacao', 'CREATE') then
    grant create on schema operacao to ffcmapp_central_atencao_owner;
    perform set_config('ffcmapp.b5_rollback_create', 'true', true);
  end if;
end $$;
set local role ffcmapp_central_atencao_owner;
do $$
declare
  alvo constant regprocedure := 'operacao.indicadores_operacao(uuid,uuid,jsonb)'::regprocedure;
  corpo text := (select prosrc from pg_proc where oid = alvo);
  novo text := corpo;
  trecho record;
begin
  for trecho in select * from (values
    ($antes$      from jsonb_array_elements(atencao) m
    ), pesos as (
      select padrao.nivel, coalesce((c.valor #>> '{}')::numeric, padrao.peso) as peso
      from (values ('baixa', 1), ('moderada', 2), ('intensiva', 3)) as padrao(nivel, peso)
      left join identidade.configuracao_sistema c
        on c.chave = 'ffcm.complexidade.pesos.' || padrao.nivel
    ), responsaveis_ponderados as (
      select r.*, p.peso
      from responsaveis r
      left join lateral (select c.nivel from cadastro.complexidade_caso c where c.paciente_id = r.id
        order by c.versao desc limit 1) atual on true
      join pesos p on p.nivel = coalesce(atual.nivel, 'baixa')
    ), carga as (
      select r.responsavel, count(*) as casos, count(k.paciente_id) as em_atencao,
        count(*) filter (where k.pendencia) as com_pendencia_vencida, sum(r.peso) as carga_ponderada
      from responsaveis_ponderados r left join marcados k on k.paciente_id = r.id$antes$,
     $depois$      from jsonb_array_elements(atencao) m
    ), carga as (
      select r.responsavel, count(*) as casos, count(k.paciente_id) as em_atencao,
        count(*) filter (where k.pendencia) as com_pendencia_vencida
      from responsaveis r left join marcados k on k.paciente_id = r.id$depois$),
    ($antes$      'carteira', jsonb_build_object(
        'pesos_complexidade', (select jsonb_object_agg(nivel, peso) from pesos),
        'casos_sem_responsavel', (select count(*) from responsaveis r where r.responsavel is null),
        'carga_sem_responsavel', (select coalesce(sum(r.peso), 0) from responsaveis_ponderados r
          where r.responsavel is null),
        'sem_responsavel_em_atencao', (select count(*) from responsaveis r$antes$,
     $depois$      'carteira', jsonb_build_object(
        'casos_sem_responsavel', (select count(*) from responsaveis r where r.responsavel is null),
        'sem_responsavel_em_atencao', (select count(*) from responsaveis r$depois$),
    ($antes$            'com_pendencia_vencida', c.com_pendencia_vencida, 'carga_ponderada', c.carga_ponderada,$antes$,
     $depois$            'com_pendencia_vencida', c.com_pendencia_vencida,$depois$)
  ) as trechos(antes, depois) loop
    if length(novo) - length(replace(novo, trecho.antes, '')) <> length(trecho.antes) then
      raise exception 'ANCORA_NAO_UNICA_INDICADORES_OPERACAO';
    end if;
    novo := replace(novo, trecho.antes, trecho.depois);
  end loop;
  execute replace(pg_get_functiondef(alvo), corpo, novo);
end $$;

reset role;
do $$
declare
  dono constant text := 'ffcmapp_complexidade_owner';
  migrador text := current_user;
  tinha_set boolean := pg_has_role(migrador, dono, 'SET');
begin
  if not tinha_set then
    if exists (select 1 from pg_auth_members where roleid = dono::regrole
      and member = migrador::regrole and grantor = migrador::regrole) then
      raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET';
    end if;
    execute format('grant %I to %I with inherit false, set true granted by %I', dono, migrador, migrador);
  end if;

  perform set_config('role', dono, true);
  revoke execute on function api.complexidade_caso(uuid,uuid,text,jsonb) from authenticated;
  perform set_config('role', migrador, true);

  if not tinha_set then
    execute format('revoke %I from %I granted by %I', dono, migrador, migrador);
  end if;
  if current_setting('ffcmapp.b5_rollback_create', true) = 'true' then
    revoke create on schema operacao from ffcmapp_central_atencao_owner;
  end if;
  if current_setting('ffcmapp.b5_rollback_membro', true) = 'true' then
    execute format('revoke ffcmapp_central_atencao_owner from %I granted by %I', migrador, migrador);
  end if;
end $$;

rollback;
