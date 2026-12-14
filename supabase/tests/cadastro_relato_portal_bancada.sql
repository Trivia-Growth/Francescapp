-- [TESTE] Sentinela exclusiva do ensaio 2A, criada após restaurar a referência sem dados.
\set ON_ERROR_STOP on
\c - supabase_admin

do $$
begin
  if current_database() <> 'postgres'
    or not coalesce(inet_server_addr() <<= inet '127.0.0.0/8' or inet_server_addr() = inet '::1', false)
    or exists (select 1 from auth.users)
    or exists (select 1 from cadastro.paciente) then
    raise exception 'CADASTRO_RELATO_PORTAL_EXIGE_CLONE_DESCARTAVEL';
  end if;
end $$;

create schema cadastro_relato_portal_bancada;
revoke all on schema cadastro_relato_portal_bancada from public;
create table cadastro_relato_portal_bancada.sentinela (marcador text primary key);
insert into cadastro_relato_portal_bancada.sentinela values ('ffcmapp-59-2a-referencia-sem-dados');
grant usage on schema cadastro_relato_portal_bancada to postgres;
grant select on cadastro_relato_portal_bancada.sentinela to postgres;

create function cadastro_relato_portal_bancada.exigir_clone()
returns void language plpgsql set search_path = '' as $$
begin
  if current_database() <> 'postgres'
    or not coalesce(inet_server_addr() <<= inet '127.0.0.0/8' or inet_server_addr() = inet '::1', false)
    or not exists (select 1 from cadastro_relato_portal_bancada.sentinela
      where marcador = 'ffcmapp-59-2a-referencia-sem-dados') then
    raise exception 'CADASTRO_RELATO_PORTAL_EXIGE_CLONE_DESCARTAVEL';
  end if;
end $$;

revoke all on function cadastro_relato_portal_bancada.exigir_clone() from public;
grant execute on function cadastro_relato_portal_bancada.exigir_clone() to postgres;
