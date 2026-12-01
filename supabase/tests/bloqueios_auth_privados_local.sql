-- O experimento instala fixture isolada e prova conflito das operações de Auth.
\ir bloqueios_auth_fixture_local.sql
\ir ../migrations/20261106180000_bloqueios_auth.sql

-- A ponte exige o usuário e a sessão do JWT: as provas rodam como o usuário 01 na sessão 02,
-- inclusive nas conexões dblink abertas adiante (padrão do banco).
do $$ begin
  execute format('alter database %I set ffcm_fixture.usuario = %L', current_database(), '00000000-0000-0000-0000-000000000001');
  execute format('alter database %I set ffcm_fixture.sessao = %L', current_database(), '00000000-0000-0000-0000-000000000002');
end $$;
set ffcm_fixture.usuario = '00000000-0000-0000-0000-000000000001';
set ffcm_fixture.sessao = '00000000-0000-0000-0000-000000000002';

create role ffcm_teste_chamador nologin noinherit;
grant usage on schema bloqueios_auth to ffcm_teste_chamador;
grant execute on function bloqueios_auth.travar(uuid, uuid) to ffcm_teste_chamador;
do $$
begin
  if has_function_privilege('public', 'bloqueios_auth.travar(uuid,uuid)', 'execute')
     or has_schema_privilege('public', 'bloqueios_auth', 'usage')
     or has_table_privilege('ffcm_teste_chamador', 'auth.sessions', 'select')
     or has_table_privilege('ffcm_teste_chamador', 'auth.users', 'select')
     or has_column_privilege('ffcm_teste_chamador', 'auth.sessions', 'id', 'update')
     or has_column_privilege('ffcm_teste_chamador', 'auth.identities', 'id', 'update') then
    raise exception 'Privilégio indevido';
  end if;
end $$;
set role ffcm_teste_chamador;
do $$
begin
  if not bloqueios_auth.travar('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002') then
    raise exception 'Vínculo válido recusado';
  end if;
  if bloqueios_auth.travar('00000000-0000-0000-0000-000000000099', '00000000-0000-0000-0000-000000000002')
     or bloqueios_auth.travar('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000099') then
    raise exception 'Vínculo inválido aceito';
  end if;
end $$;
-- Negativo: usuário e sessão existem, mas o JWT é de outra pessoa ou de outra sessão.
set ffcm_fixture.usuario = '00000000-0000-0000-0000-000000000099';
do $$ begin
  if bloqueios_auth.travar('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002') then
    raise exception 'Vínculo aceito com JWT de outro usuário';
  end if;
end $$;
set ffcm_fixture.usuario = '00000000-0000-0000-0000-000000000001';
set ffcm_fixture.sessao = '00000000-0000-0000-0000-000000000099';
do $$ begin
  if bloqueios_auth.travar('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002') then
    raise exception 'Vínculo aceito com JWT de outra sessão';
  end if;
end $$;
set ffcm_fixture.sessao = '00000000-0000-0000-0000-000000000002';
reset role;

select dblink_connect('privado', format('host=%L port=%L dbname=%L', current_setting('unix_socket_directories'), current_setting('port'), current_database()));
select dblink_connect('alteracao', format('host=%L port=%L dbname=%L', current_setting('unix_socket_directories'), current_setting('port'), current_database()));
-- Alterações externas não aguardam a transação já autorizada.
select dblink_exec('privado', 'begin');
select dblink_exec('privado', 'set local role ffcm_teste_chamador');
do $$ begin
  if not (select valido from dblink('privado', $q$select bloqueios_auth.travar('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002')$q$) as t(valido boolean)) then
    raise exception 'Vínculo válido recusado';
  end if;
end $$;
select dblink_exec('alteracao', 'begin');
select dblink_exec('alteracao', 'set local statement_timeout = ''2s''');
select dblink_exec('alteracao', 'delete from auth.identities where id=''00000000-0000-0000-0000-000000000003''');
select dblink_exec('alteracao', 'commit');
select dblink_exec('privado', 'commit');
-- Logout externo não deve esperar o fim da transação que verificou a sessão.
select dblink_exec('privado', 'begin');
select dblink_exec('privado', 'set local role ffcm_teste_chamador');
do $$ begin
  if not (select valido from dblink('privado', $q$select bloqueios_auth.travar('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002')$q$) as t(valido boolean)) then
    raise exception 'Vínculo válido recusado antes do logout';
  end if;
end $$;
select dblink_exec('alteracao', 'begin');
select dblink_exec('alteracao', 'set local statement_timeout = ''2s''');
do $$ begin
  if dblink_exec('alteracao', 'delete from auth.sessions where id=''00000000-0000-0000-0000-000000000002''') <> 'DELETE 1' then
    raise exception 'Logout externo não excluiu sessão';
  end if;
end $$;
select dblink_exec('alteracao', 'rollback');
select dblink_exec('privado', 'rollback');
select dblink_disconnect('privado');
select dblink_disconnect('alteracao');
