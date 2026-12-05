begin;
set local lock_timeout = '5s';

-- FR-094: o catálogo identifica a existência de histórico, sem projetar dados de turno ou valores.
do $migracao$
declare
  migrador text := current_user;
  dono text;
  temporarios text[] := '{}';
  esquema text;
  pode_criar boolean;
  definicao text := pg_get_functiondef('api.financeiro_catalogo_privado(jsonb)'::regprocedure);
  anterior constant text := $trecho$'perfil', q.perfil, 'ativo', q.ativo, 'email_cifrado', q.email_cifrado)$trecho$;
  novo constant text := $trecho$'perfil', q.perfil, 'ativo', q.ativo, 'email_cifrado', q.email_cifrado)
      || case when e->'incluir_historico_profissional' = 'true'::jsonb
        then jsonb_build_object('tem_historico_profissional', case when q.perfil = 'financeiro'
          then operacao.financeiro_tem_historico_profissional(q.usuario_id) else false end)
        else '{}'::jsonb end$trecho$;
  entrada_anterior constant text := $trecho$if e - array['request_id', 'atestado'] <> '{}'::jsonb then$trecho$;
  entrada_nova constant text := $trecho$if e - array['request_id', 'atestado', 'incluir_historico_profissional'] <> '{}'::jsonb
    or (e ? 'incluir_historico_profissional'
      and jsonb_typeof(e->'incluir_historico_profissional') is distinct from 'boolean') then$trecho$;
begin
  if (length(definicao) - length(replace(definicao, anterior, ''))) <> length(anterior)
    or (length(definicao) - length(replace(definicao, entrada_anterior, ''))) <> length(entrada_anterior) then
    raise exception 'CATALOGO_FINANCEIRO_DIVERGENTE';
  end if;
  foreach dono in array array['ffcmapp_financeiro_apuracao_owner', 'ffcmapp_financeiro_catalogo_owner'] loop
    if not pg_has_role(migrador, dono, 'SET') then
      if exists (select 1 from pg_auth_members where roleid = dono::regrole
        and member = migrador::regrole and grantor = migrador::regrole) then
        raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET';
      end if;
      execute format('grant %I to %I with inherit false, set true granted by %I', dono, migrador, migrador);
      temporarios := array_append(temporarios, dono);
    end if;
    esquema := case when dono = 'ffcmapp_financeiro_apuracao_owner' then 'operacao' else 'api' end;
    pode_criar := has_schema_privilege(dono, esquema, 'CREATE');
    if not pode_criar then execute format('grant create on schema %I to %I', esquema, dono); end if;
    perform set_config('role', dono, true);
    if esquema = 'operacao' then
      -- O dono da apuração já lê essas colunas. O catálogo só pode obter um booleano.
      create function operacao.financeiro_tem_historico_profissional(p_usuario uuid)
      returns boolean language sql stable security definer set search_path = '' set row_security = on as $funcao$
        select exists (
          select 1 from cadastro.turno t
          where t.profissional_usuario_id = p_usuario and t.situacao = 'encerrado'
        ) or exists (
          select 1 from financeiro.valor_acordado_turno v where v.profissional_usuario_id = p_usuario
        );
      $funcao$;
      revoke all on function operacao.financeiro_tem_historico_profissional(uuid)
        from public, anon, authenticated, service_role;
      grant execute on function operacao.financeiro_tem_historico_profissional(uuid)
        to ffcmapp_financeiro_catalogo_owner;
    else
      execute replace(replace(definicao, anterior, novo), entrada_anterior, entrada_nova);
    end if;
    perform set_config('role', migrador, true);
    if not pode_criar then execute format('revoke create on schema %I from %I', esquema, dono); end if;
  end loop;
  foreach dono in array temporarios loop
    execute format('revoke %I from %I granted by %I', dono, migrador, migrador);
  end loop;
end $migracao$;

commit;
