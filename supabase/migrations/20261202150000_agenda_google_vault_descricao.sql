-- Conectar a agenda Google falhava no último passo: `identidade.agenda_google_vault` gravava o
-- refresh token com `vault.create_secret(p_refresh, null, null, null)`, e o supabase_vault 0.3.2
-- (a versão de produção, supabase/referencia/producao) tem `vault.secrets.description NOT NULL`:
-- "null value in column description". Achado no e2e:conectado (#157), confirmado no esquema de
-- produção, onde o corpo da função é byte a byte o de 20261125050000.
--
-- Única mudança: a descrição passa a ser um texto fixo, sem segredo nem dado da pessoa. O resto
-- do corpo, a assinatura, `security definer`, `search_path`, o dono e as permissões ficam como
-- estão (`create or replace` preserva dono e ACL). Nenhum outro chamador do Vault passa
-- descrição nula (os de segredos de integração já usam texto).
--
-- Mesma dança de 20261128100000: o dono da função não tem login e o migrador não é
-- superusuário, então a adesão ao papel e o CREATE no schema entram só para a substituição e
-- saem logo depois, preservando o que já existia.
-- Reversão (testada no ensaio sobre a base de produção): reaplicar este arquivo com a linha
-- `v_novo := vault.create_secret(p_refresh,null,null,null);`. Não recomendado: conectar a
-- agenda volta a falhar.
-- Tudo numa transação, com os parâmetros locais a ela: falha no meio não deixa membership,
-- CREATE no schema nem papel corrente pendurados.
begin;
select set_config(
  'ffcmapp.agenda_vault_tinha_set',
  pg_has_role(current_user, 'ffcmapp_agenda_vault_owner', 'SET')::text, true);
select set_config(
  'ffcmapp.agenda_vault_tinha_create',
  has_schema_privilege('ffcmapp_agenda_vault_owner', 'identidade', 'CREATE')::text, true);
select set_config('ffcmapp.agenda_vault_migrador', current_user, true);
do $$ begin
  if current_setting('ffcmapp.agenda_vault_tinha_set') = 'false' then
    execute format(
      'grant ffcmapp_agenda_vault_owner to %I with inherit false, set true granted by %I',
      current_user, current_user);
  end if;
  if current_setting('ffcmapp.agenda_vault_tinha_create') = 'false' then
    grant create on schema identidade to ffcmapp_agenda_vault_owner;
  end if;
end $$;

set role ffcmapp_agenda_vault_owner;
create or replace function identidade.agenda_google_vault(p_transporte jsonb, p_acao text, p_refresh text)
returns text language plpgsql security definer set search_path = '' as $$
declare e jsonb := p_transporte->'entrada'; a jsonb := e->'atestado';
 v_usuario uuid; v_sessao uuid; v_req uuid; v_inicio timestamptz; v_fim timestamptz;
 v_operacao text; v_segredo uuid; v_novo uuid; v_valor text; v_hash text; v_subject text; v_geracao bigint; v_recibo record;
begin
 begin
  v_usuario := (a->>'usuario_id')::uuid; v_sessao := (a->>'session_id')::uuid;
  v_req := (e->>'request_id')::uuid; v_inicio := (a->>'emitido_em')::timestamptz;
  v_fim := (a->>'expira_em')::timestamptz; v_operacao := a->>'operacao';
 exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
  raise exception using errcode='42501',message='SEM_PERMISSAO';
 end;
 if v_usuario is null or v_sessao is null or v_req is null or v_inicio is null or v_fim is null
  or a->>'usuario_id' is distinct from v_usuario::text or a->>'session_id' is distinct from v_sessao::text
  or a->>'request_id' is distinct from v_req::text or v_inicio>clock_timestamp() or v_fim<=clock_timestamp()
  or v_fim<=v_inicio or v_fim-v_inicio>interval '30 seconds'
  or not coalesce((p_acao='salvar' and v_operacao='agenda.salvar') or (p_acao='ler' and v_operacao='agenda.ler')
   or (p_acao='cancelar' and v_operacao='agenda.cancelar_desconexao')
   or (p_acao='excluir' and v_operacao in ('agenda.revogar','agenda.desconectar')),false)
  or identidade.verificar_assinatura_atestado(p_transporte->>'entrada_canonica',p_transporte->>'dados_canonicos',e-'atestado',a-'mac',a->>'mac') is distinct from true then
  raise exception using errcode='42501',message='SEM_PERMISSAO';
 end if;
 if p_acao='salvar' then
  if p_refresh is null or octet_length(p_refresh) not between 1 and 4096 then raise exception using errcode='42501',message='SEM_PERMISSAO'; end if;
  v_hash := pg_catalog.encode(extensions.digest(pg_catalog.convert_to(p_refresh,'UTF8'),'sha256'),'hex');
  if e->>'valor_hash' is distinct from v_hash then raise exception using errcode='42501',message='SEM_PERMISSAO'; end if;
 elsif p_refresh is not null or e->>'valor_hash' is not null then raise exception using errcode='42501',message='SEM_PERMISSAO'; end if;
  perform set_config('ffcmapp.agenda_usuario',v_usuario::text,true);
  perform set_config('ffcmapp.agenda_sessao',v_sessao::text,true);
  -- Mesma ordem das operações privadas: concessão, usuário, sessão.
  perform 1 from identidade.concessao_equipe c where c.usuario_id=v_usuario and c.estado='vinculada' for share;
  if not found then raise exception using errcode='42501',message='SEM_PERMISSAO'; end if;
  perform 1 from public.usuario u where u.id=v_usuario and u.ativo for share;
  if not found then raise exception using errcode='42501',message='SEM_PERMISSAO'; end if;
  perform 1 from identidade.sessao s where s.usuario_id=v_usuario and s.session_id=v_sessao
    and s.revogada_em is null and s.encerrada_em is null for share;
  if not found then raise exception using errcode='42501',message='SEM_PERMISSAO'; end if;
  if not exists (
    select 1 from identidade.sessao s
    join public.usuario u on u.id=s.usuario_id and u.ativo
    join identidade.concessao_equipe c on c.id=s.concessao_id and c.usuario_id=u.id
      and c.estado='vinculada' and c.metodo='google_workspace' and c.perfil=u.perfil
      and c.perfil in ('administrador','profissional')
    join auth_privado.sessoes() auth_s on auth_s.id=s.session_id and auth_s.user_id=u.id
      and (auth_s.not_after is null or auth_s.not_after>clock_timestamp())
    join auth_privado.identidades() i on i.user_id=u.id and i.provider='google'
      and i.provider_id=c.subject_google and i.identity_data->>'sub'=i.provider_id
      and i.identity_data->>'email_verified'='true'
    join identidade.configuracao_auth_nativo conf on conf.google_unico_oauth_confirmado
      and i.identity_data#>>'{custom_claims,hd}'=conf.dominio_workspace
    where s.usuario_id=v_usuario and s.session_id=v_sessao and s.metodo='google_workspace'
      and s.revogada_em is null and s.encerrada_em is null
      and (select count(*) from auth_privado.identidades() j where j.user_id=u.id and j.provider='google')=1
  ) then raise exception using errcode='42501',message='SEM_PERMISSAO'; end if;

 insert into identidade.agenda_google_vault_requisicao values(v_req,v_fim) on conflict do nothing;
 if not found then raise exception using errcode='42501',message='SEM_PERMISSAO'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_usuario::text,0));
 if p_acao='cancelar' or v_operacao='agenda.desconectar' then
  if coalesce(e->>'operacao_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
   or coalesce(e->>'geracao','') !~ '^(0|[1-9][0-9]{0,17})$' or coalesce(e->>'subject','')=''
   or not exists(select 1 from identidade.sessao s join identidade.concessao_equipe c on c.id=s.concessao_id where s.usuario_id=v_usuario and s.session_id=v_sessao and c.subject_google=e->>'subject') then
   raise exception using errcode='42501',message='SEM_PERMISSAO';
  end if;
  select * into v_recibo from identidade.agenda_google_vault_desconexao where usuario_id=v_usuario and operacao_id=(e->>'operacao_id')::uuid;
  if found and (v_recibo.subject_google is distinct from e->>'subject' or v_recibo.geracao is distinct from e->>'geracao' or (p_acao='excluir' and v_recibo.cancelada)) then
   raise exception using errcode='42501',message='SEM_PERMISSAO';
  end if;
  insert into identidade.agenda_google_vault_desconexao values(v_usuario,(e->>'operacao_id')::uuid,e->>'subject',e->>'geracao',p_acao='cancelar') on conflict do nothing;
  if p_acao='cancelar' then return null; end if;
 end if;
 insert into identidade.agenda_google_vault_vinculo(usuario_id) values(v_usuario) on conflict do nothing;
 select segredo_id,subject_google,geracao into v_segredo,v_subject,v_geracao from identidade.agenda_google_vault_vinculo where usuario_id=v_usuario for update;
 if p_acao='salvar' then
  if coalesce(e->>'geracao','') !~ '^(0|[1-9][0-9]{0,17})$' or coalesce(e->>'subject','')='' or v_geracao::text is distinct from e->>'geracao' then raise exception using errcode='42501',message='SEM_PERMISSAO'; end if;
  if not exists(select 1 from identidade.sessao s join identidade.concessao_equipe c on c.id=s.concessao_id where s.usuario_id=v_usuario and s.session_id=v_sessao and c.subject_google=e->>'subject') then raise exception using errcode='42501',message='SEM_PERMISSAO'; end if;
  v_novo := vault.create_secret(p_refresh,null,'Credencial da agenda Google (FFCMApp)',null);
  if v_segredo is not null then delete from vault.secrets where id=v_segredo; end if;
  update identidade.agenda_google_vault_vinculo set segredo_id=v_novo,subject_google=e->>'subject',geracao=v_geracao+1 where usuario_id=v_usuario;
 elsif p_acao='excluir' then
  if coalesce(e->>'geracao','') !~ '^(0|[1-9][0-9]{0,17})$' or coalesce(e->>'subject','')='' or v_geracao::text is distinct from e->>'geracao' or (v_segredo is not null and v_subject is distinct from e->>'subject') or not exists(select 1 from identidade.sessao s join identidade.concessao_equipe c on c.id=s.concessao_id where s.usuario_id=v_usuario and s.session_id=v_sessao and c.subject_google=e->>'subject') then raise exception using errcode='42501',message='SEM_PERMISSAO'; end if;
  update identidade.agenda_google_vault_vinculo set segredo_id=null,subject_google=null,geracao=v_geracao+1 where usuario_id=v_usuario;
  if v_segredo is not null then delete from vault.secrets where id=v_segredo; end if;
 else
  if v_segredo is not null and not exists(select 1 from identidade.sessao s
    join identidade.concessao_equipe c on c.id=s.concessao_id
    where s.usuario_id=v_usuario and s.session_id=v_sessao and c.subject_google=v_subject) then
   raise exception using errcode='42501',message='SEM_PERMISSAO';
  end if;
  select decrypted_secret into v_valor from vault.decrypted_secrets where id=v_segredo;
 end if;
 if v_fim<=clock_timestamp() or not exists(select 1 from auth_privado.sessoes() t where t.id=v_sessao and t.user_id=v_usuario and (t.not_after is null or t.not_after>clock_timestamp())) then raise exception using errcode='42501',message='SEM_PERMISSAO'; end if;
 return v_valor;
end $$;

reset role;
select set_config('role', current_setting('ffcmapp.agenda_vault_migrador'), true);

do $$ begin
  if current_setting('ffcmapp.agenda_vault_tinha_create') = 'false' then
    revoke create on schema identidade from ffcmapp_agenda_vault_owner;
  end if;
  if current_setting('ffcmapp.agenda_vault_tinha_set') = 'false' then
    execute format('revoke ffcmapp_agenda_vault_owner from %I granted by %I',
      current_user, current_user);
  end if;
end $$;
commit;
