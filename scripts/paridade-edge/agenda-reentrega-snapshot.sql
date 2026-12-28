-- Catálogo e dados da fixture. Somente fingerprints saem para o recibo.
begin isolation level repeatable read read only;
with funcoes as (
  select p.oid, p.oid::regprocedure::text as assinatura, p.proowner,
    pg_get_userbyid(p.proowner) as dono, p.proacl, p.prosecdef,
    has_function_privilege('ffcmapp_agenda_importacao_executor', p.oid, 'EXECUTE') as executor,
    has_function_privilege('ffcmapp_vault_login', p.oid, 'EXECUTE') as login
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='identidade' and p.proname in (
    'agenda_importacao_piloto','agenda_importacao_piloto_interno','agenda_importacao_comando',
    'agenda_importacao_exclusao_espelho','agenda_espelho_conferir_exclusao_piloto',
    'agenda_espelho_isolar_piloto','agenda_importacao_isolar_teste',
    'agenda_importacao_inscrever_teste','agenda_importacao_revogar_teste'
  )
), tabelas as (
  select c.oid, c.oid::regclass::text as objeto, c.relowner,
    pg_get_userbyid(c.relowner) as dono, c.relacl, c.relrowsecurity, c.relforcerowsecurity,
    has_table_privilege('ffcmapp_agenda_importacao_executor',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') as executor,
    has_any_column_privilege('ffcmapp_agenda_importacao_executor',c.oid,'SELECT,INSERT,UPDATE,REFERENCES') as colunas_executor,
    (select jsonb_agg(to_jsonb(a) order by attnum) from pg_attribute a
      where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped and a.attacl is not null) as grants_colunas
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname in ('identidade','operacao') and c.relname ~ '^agenda_(importacao|espelho)_'
    and c.relkind in ('r','v','p')
), papeis as (
  select oid, rolname, rolcanlogin, rolinherit, rolbypassrls, rolsuper, rolcreaterole
    from pg_roles where rolname like 'ffcmapp_agenda%' or rolname='ffcmapp_vault_login'
), escopo as (
  select chave, valor from identidade.configuracao_sistema
    where chave in ('ffcm.agenda_google.ativa','ffcm.agenda_google.espelho_ativo')
)
select jsonb_build_object(
  'postmaster',pg_postmaster_start_time(),
  'funcoes',(select jsonb_agg(to_jsonb(f) order by assinatura) from funcoes f),
  'tabelas',(select jsonb_agg(to_jsonb(t) order by objeto) from tabelas t),
  'papeis',(select jsonb_agg(to_jsonb(p) order by rolname) from papeis p),
  'filiacoes',(select jsonb_agg(to_jsonb(m) order by roleid,member,grantor)
    from pg_auth_members m where roleid in (select oid from papeis) or member in (select oid from papeis)),
  'flags',(select jsonb_object_agg(chave,valor) from escopo),
  'cronAtivo',(select count(*) from cron.job where jobname='ffcm-agenda-google-espelho' and active),
  'pgNet',(select count(*) from net.http_request_queue),
  'inscricoesAtivas',(select count(*) from identidade.agenda_importacao_inscricao where revogada_em is null),
  'estadosOAuth',(select count(*) from identidade.agenda_importacao_state) +
    (select count(*) from identidade.agenda_espelho_state) +
    (select count(*) from identidade.agenda_google_state),
  'filaConhecida',(select count(*) from operacao.agenda_espelho_profissional
    where usuario_id='10000000-0000-4000-8000-000000000002' and pendente_em is not null),
  'privado',jsonb_build_object(
    'compromissos',(select coalesce(jsonb_object_agg(c.id,jsonb_build_object(
      'linha',encode(sha256(convert_to(jsonb_build_array(to_jsonb(c),c.xmin::text)::text,'UTF8')),'hex'),
      'camposPreservados',encode(sha256(convert_to((to_jsonb(c) - array['cancelado','titulo_cifrado','inicio','fim','atualizado_em'])::text,'UTF8')),'hex'),
      'retirado',c.cancelado and c.titulo_cifrado is null and c.inicio is null and c.fim is null
    )),'{}'::jsonb)
      from identidade.agenda_importacao_compromisso c),
    'contas',(select coalesce(jsonb_object_agg(c.usuario_id,
      encode(sha256(convert_to(jsonb_build_array(to_jsonb(c),c.xmin::text)::text,'UTF8')),'hex')),'{}'::jsonb)
      from identidade.agenda_importacao_conta c),
    'inscricoes',(select coalesce(jsonb_object_agg(i.id,
      encode(sha256(convert_to(jsonb_build_array(to_jsonb(i),i.xmin::text)::text,'UTF8')),'hex')),'{}'::jsonb)
      from identidade.agenda_importacao_inscricao i),
    'refresh',(select coalesce(jsonb_object_agg(split_part(s.name,'.',4),
      encode(sha256(convert_to(jsonb_build_array(s.id,s.updated_at,s.xmin::text)::text,'UTF8')),'hex')),'{}'::jsonb)
      from vault.secrets s where starts_with(s.name,'ffcmapp.agenda_importacao.refresh.'))
  ),
  'marca',(select jsonb_build_object('usuarioId',f.usuario_id,'concessaoId',f.piloto_concessao,
     'inscricaoId',f.piloto_inscricao,'xmin',f.xmin::text,'baixada',i.revogada_em is not null)
    from operacao.agenda_espelho_profissional f join identidade.agenda_importacao_inscricao i on i.id=f.piloto_inscricao
    where f.usuario_id='10000000-0000-4000-8000-000000000000'),
  'institucional',(
    select jsonb_object_agg(tabela,digest) from (
      select 'fila' tabela, encode(sha256(convert_to(coalesce(string_agg(to_jsonb(p)::text||p.xmin::text,chr(10) order by usuario_id),''),'UTF8')),'hex') digest
        from operacao.agenda_espelho_profissional p
      union all
      select 'limpeza', encode(sha256(convert_to(coalesce(string_agg(to_jsonb(p)::text||p.xmin::text,chr(10) order by to_jsonb(p)::text),''),'UTF8')),'hex')
        from operacao.agenda_espelho_limpeza p
      union all
      select 'diario', encode(sha256(convert_to(coalesce(string_agg(to_jsonb(p)::text||p.xmin::text,chr(10) order by to_jsonb(p)::text),''),'UTF8')),'hex')
        from operacao.agenda_espelho_mutacao p
      union all
      select 'itens', encode(sha256(convert_to(coalesce(string_agg(to_jsonb(p)::text||p.xmin::text,chr(10) order by to_jsonb(p)::text),''),'UTF8')),'hex')
        from operacao.agenda_espelho_item p
      union all
      select 'aclPendente', encode(sha256(convert_to(coalesce(string_agg(to_jsonb(p)::text||p.xmin::text,chr(10) order by to_jsonb(p)::text),''),'UTF8')),'hex')
        from operacao.agenda_espelho_retirada_acl p
      union all
      select 'criacaoAbandonada', encode(sha256(convert_to(coalesce(string_agg(to_jsonb(p)::text||p.xmin::text,chr(10) order by to_jsonb(p)::text),''),'UTF8')),'hex')
        from operacao.agenda_espelho_criacao_abandonada p
      union all
      select 'despacho', encode(sha256(convert_to(coalesce(string_agg(to_jsonb(p)::text||p.xmin::text,chr(10) order by to_jsonb(p)::text),''),'UTF8')),'hex')
        from operacao.agenda_espelho_despacho p
      union all
      select 'recibos', encode(sha256(convert_to(coalesce(string_agg(to_jsonb(p)::text||p.xmin::text,chr(10) order by to_jsonb(p)::text),''),'UTF8')),'hex')
        from identidade.agenda_google_desconexao_recibo p
      union all
      select 'trilha', encode(sha256(convert_to(coalesce(string_agg(to_jsonb(p)::text||p.xmin::text,chr(10) order by to_jsonb(p)::text),''),'UTF8')),'hex')
        from identidade.agenda_importacao_trilha p
    ) inventario
  )
);
rollback;
