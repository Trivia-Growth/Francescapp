-- Dentro de BEGIN como supabase_admin. Mesma fixture da ficha e do cadastro familiar.
-- As chamadas de produto usam as RPCs reais, claims, sessão e atestado como authenticated.
\ir tela_ficha_fixture.sql
do $$ begin
 if current_setting('session_replication_role') <> 'origin' then raise exception 'TRIGGERS_INATIVOS'; end if;
end $$;
alter table auth.users
  add column if not exists banned_until timestamptz,
  add column if not exists deleted_at timestamptz,
  add column if not exists is_sso_user boolean not null default false,
  add column if not exists is_anonymous boolean not null default false,
  add column if not exists encrypted_password text,
  add column if not exists raw_user_meta_data jsonb,
  add column if not exists raw_app_meta_data jsonb,
  add column if not exists invited_at timestamptz;
insert into tf_ator select 'M'||i,gen_random_uuid(),gen_random_uuid(),'familia' from generate_series(2,6) i;
insert into tf_ator values
  ('D',gen_random_uuid(),gen_random_uuid(),'familia');
insert into auth.users(id,email,email_confirmed_at,aud,role,encrypted_password)
  select id,lower(rotulo)||'@example.test',clock_timestamp(),'authenticated','authenticated','fixture'
  from tf_ator where (rotulo ~ '^M[2-6]$' or rotulo='D');
insert into auth.sessions(id,user_id) select sid,id from tf_ator where (rotulo ~ '^M[2-6]$' or rotulo='D');
insert into public.usuario(id,perfil) select id,perfil from tf_ator where (rotulo ~ '^M[2-6]$' or rotulo='D');
insert into identidade.sessao(session_id,usuario_id,metodo) select sid,id,'familia' from tf_ator where rotulo ~ '^M[2-6]$';

create function pg_temp.pf_id(rot text) returns uuid language sql as $$
 select id from tf_ator where rotulo=rot $$;
create function pg_temp.pf_ok(ok boolean,etapa text) returns void language plpgsql as $$
begin
 if ok is distinct from true then raise exception 'PEDIDO_FAMILIAR: %',etapa; end if;
end $$;

-- C e S têm a função gerenciada real de CM. P continua profissional comum.
do $$
declare rot text;
begin
 foreach rot in array array['C','S'] loop
   perform pg_temp.tf_claims(rot);
   insert into identidade.acesso_gerenciado(operacao_id,usuario_id,nome_cifrado,email_cifrado,motivo_cifrado,
     email_hmac,funcao,metodo,estado,subject_google,concessao_id,criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
   select gen_random_uuid(),id,pg_temp.tf_env(),pg_temp.tf_env(),pg_temp.tf_env(),
     identidade.email_google_hmac_nativo(),'case_manager','google_workspace','ativo','g-'||id,
     ('7f200000'||substr(id::text,9))::uuid,pg_temp.pf_id('A'),'fixture-pedido-117-'||rot,repeat('x',43)
     from tf_ator where rotulo=rot;
 end loop;
end $$;
create function pg_temp.pf_conceder(rot text,caso uuid) returns void language sql as $$
 insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
 values(gen_random_uuid(),caso,pg_temp.pf_id(rot),pg_temp.pf_id('A'),pg_temp.tf_env()) $$;
create function pg_temp.pf_revogar(rot text,caso uuid) returns void language plpgsql as $$
begin
 update cadastro.acesso_paciente set revogada_em=clock_timestamp(),revogado_por_usuario_id=pg_temp.pf_id('A'),
   motivo_revogacao_cifrado=pg_temp.tf_env() where usuario_id=pg_temp.pf_id(rot) and paciente_id=caso and revogada_em is null;
 if not found then raise exception 'VINCULO_A_REVOGAR_AUSENTE'; end if;
end $$;
select pg_temp.pf_conceder('M'||i,'7f300000-0000-4000-8000-000000000001') from generate_series(2,6) i;
select pg_temp.pf_conceder('S','7f300000-0000-4000-8000-000000000002');

create function pg_temp.pf_retrato(caso uuid,rot text,sit text) returns void language plpgsql as $$
declare ev uuid:=gen_random_uuid();
begin
 insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
 values(ev,pg_temp.pf_id('A'),'fixture','acompanhamento_caso',caso,'permitido',gen_random_uuid());
 insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
 select gen_random_uuid(),caso,coalesce(max(versao),0)+1,sit,pg_temp.pf_id(rot),ev,pg_temp.pf_id('A')
 from cadastro.acompanhamento_caso where paciente_id=caso;
end $$;
select pg_temp.pf_retrato('7f300000-0000-4000-8000-000000000002','S','ativo');

create function pg_temp.pf_entrada(caso uuid,acao text,extra jsonb default '{}') returns jsonb language sql as $$
 select jsonb_build_object('paciente_id',caso,'acao',acao,'request_id',gen_random_uuid())||extra $$;
create function pg_temp.pf_dados(h text) returns jsonb language sql as $$
 select jsonb_build_object('id',gen_random_uuid(),'acesso_id',gen_random_uuid(),'email_hmac',h,
   'email_cifrado',pg_temp.tf_env(),'motivo_cifrado',pg_temp.tf_env(),'motivo_acesso',pg_temp.tf_env(),
   'digest_entrada',repeat('k',43),'digest_autorizacao',repeat('z',43)) $$;
create function pg_temp.pf_rpc(rot text,caso uuid,acao text,extra jsonb default '{}') returns jsonb language plpgsql as $$
declare r jsonb; t jsonb;
begin
 perform pg_temp.tf_claims(rot);
 t:=pg_temp.tf_assinar(pg_temp.pf_entrada(caso,acao,extra),'pedido_familiar.'||acao);
 set local role authenticated;
 r:=api.pedido_familiar(t);
 reset role;
 return r;
end $$;
create function pg_temp.pf_negado(r jsonb) returns boolean language sql as $$
 select coalesce(r#>>'{erro,codigo}' in ('sem_permissao','nao_autenticado'),false) $$;
update identidade.configuracao_sistema set valor='true'
 where chave in ('ffcm.pedido_familiar.ativo','ffcm.portal_familia.ativo','ffcm.convite_familiar.link_ativo');

-- Endereços fictícios já representados pelo HMAC na fronteira da RPC.
create function pg_temp.pf_pedir(rot text,numero integer,
  caso uuid default '7f300000-0000-4000-8000-000000000001') returns jsonb language sql as $$
 select pg_temp.pf_rpc(rot,caso,'pedir',pg_temp.pf_dados(lpad(numero::text,43,'0'))) $$;
create function pg_temp.pf_preencher(rot text,inicio integer,fim integer) returns void language plpgsql as $$
begin
 for i in inicio..fim loop
   perform pg_temp.pf_ok(pg_temp.pf_pedir(rot,i)?'itens','preencher '||rot||' '||i);
 end loop;
end $$;
