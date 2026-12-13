\set ON_ERROR_STOP on
\c - supabase_admin
-- [TESTE] Executar só na referência descartável, depois da 3A. As marcas e
-- concessões são mantidas no cluster durante a reversão e a reaplicação.
create temp table estado_3a as
select gen_random_uuid() as prof, gen_random_uuid() as familia, gen_random_uuid() as caso,
  gen_random_uuid() as acesso,
  '{"formato":1,"key_id":"teste","nonce":"n","ciphertext":"c","tag":"t"}'::jsonb as envelope,
  to_regclass('cadastro.primeiro_plano_familiar') is not null as com_plano,
  obj_description(c.oid, 'pg_constraint')::jsonb->>'expressao_anterior' as check_original
from pg_constraint c where c.conrelid = 'cadastro.aviso_leitura'::regclass
  and c.conname = 'aviso_leitura_tipo_check';

insert into auth.users(id) select prof from estado_3a union all select familia from estado_3a;
insert into public.usuario(id, perfil)
  select prof, 'profissional' from estado_3a union all select familia, 'familia' from estado_3a;
set session_replication_role = replica;
insert into cadastro.paciente(id, nome_cifrado, criado_por_usuario_id)
  select caso, envelope, prof from estado_3a;
reset session_replication_role;
insert into cadastro.acesso_paciente(id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
  select acesso, caso, prof, prof, envelope from estado_3a;
insert into cadastro.aviso_leitura(usuario_id, tipo, chave_origem, paciente_id)
  select prof, 'vinculo_profissional', 'vinculo:' || acesso, caso from estado_3a
  union all
  select familia, 'plano_compartilhado', 'plano:' || caso, caso from estado_3a where com_plano;

create function pg_temp.verificar_estado_3a(ativa boolean) returns void language plpgsql as $$
declare
  fixture estado_3a%rowtype;
  check_atual text;
  validado boolean;
begin
  select * into strict fixture from estado_3a;
  select pg_get_expr(c.conbin, c.conrelid), c.convalidated into strict check_atual, validado
    from pg_constraint c where c.conrelid = 'cadastro.aviso_leitura'::regclass
      and c.conname = 'aviso_leitura_tipo_check';
  if fixture.check_original is null
    or (ativa and (not validado or position('vinculo_profissional' in check_atual) = 0))
    or (not ativa and (validado or check_atual is distinct from fixture.check_original))
    or (position('plano_compartilhado' in check_atual) > 0) is distinct from fixture.com_plano then
    raise exception 'CHECK_REVERSAO_3A';
  end if;
  if (to_regprocedure('cadastro.avisos_pessoa(uuid,boolean)') is not null) is distinct from ativa
    or has_column_privilege('ffcmapp_avisos_owner', 'cadastro.acesso_paciente',
      'projetar_aviso_vinculo', 'select') is distinct from ativa
    or has_column_privilege('ffcmapp_avisos_owner', 'cadastro.tarefa_atribuicao',
      'responsavel_usuario_id', 'select') is distinct from ativa
    or exists (select 1 from pg_policies where schemaname = 'cadastro'
      and tablename = 'tarefa_atribuicao' and policyname = 'avisos_vinculo_atribuicao')
      is distinct from ativa then
    raise exception 'ACL_REVERSAO_3A';
  end if;
  if ativa then
    if not has_function_privilege('ffcmapp_avisos_owner', 'cadastro.avisos_pessoa(uuid,boolean)', 'execute')
      or has_function_privilege('authenticated', 'cadastro.avisos_pessoa(uuid,boolean)', 'execute') then
      raise exception 'ACL_PROJECAO_3A';
    end if;
  end if;
  if (select count(*) from pg_policies where schemaname = 'cadastro' and tablename = 'aviso_leitura'
      and policyname in ('primeiro_plano_aviso_ler', 'primeiro_plano_aviso_marcar'))
      <> case when fixture.com_plano then 2 else 0 end
    or not exists (select 1 from cadastro.acesso_paciente where id = fixture.acesso and projetar_aviso_vinculo)
    or not exists (select 1 from cadastro.aviso_leitura where usuario_id = fixture.prof
      and tipo = 'vinculo_profissional' and paciente_id = fixture.caso)
    or exists (select 1 from cadastro.aviso_leitura where usuario_id = fixture.familia
      and tipo = 'plano_compartilhado' and paciente_id = fixture.caso) is distinct from fixture.com_plano then
    raise exception 'MARCAS_OU_POLITICAS_PERDIDAS_3A';
  end if;
  if not ativa then
    begin
      insert into cadastro.aviso_leitura(usuario_id, tipo, chave_origem, paciente_id)
        values(fixture.prof, 'vinculo_profissional', 'nova-marca-apos-reversao', fixture.caso);
      raise exception 'CHECK_ACEITOU_NOVA_MARCA_3A';
    exception when check_violation then null;
    end;
  end if;
end $$;

select pg_temp.verificar_estado_3a(true);
set role postgres;
\ir ../drafts/rollback_aviso_vinculo_profissional.sql
reset role;
select pg_temp.verificar_estado_3a(false);
set role postgres;
\ir ../migrations/20261219400000_aviso_vinculo_profissional.sql
reset role;
select pg_temp.verificar_estado_3a(true);
do $$ begin raise notice 'REVERSAO_AVISO_VINCULO_PROFISSIONAL_OK'; end $$;
