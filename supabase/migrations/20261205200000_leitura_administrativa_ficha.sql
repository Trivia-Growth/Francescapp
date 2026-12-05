begin;
set local lock_timeout = '5s';

-- D5. Ajusta pontos exatos do gate vigente, mantendo owners, grants, autenticação,
-- atestado, RLS, auditoria e regras de escrita das RPCs já publicadas.
create function pg_temp.ajustar_gate_d5(alvo regprocedure, antigo text, novo text)
returns void language plpgsql set search_path = '' as $$
declare
 antes pg_proc;
 depois pg_proc;
 definicao text;
 corpo text;
 migrador text := current_user;
begin
 select * into strict antes from pg_proc where oid = alvo;
 if not coalesce(antes.proconfig @> array['search_path=""'], false)
  or length(antes.prosrc) - length(replace(antes.prosrc, antigo, '')) <> length(antigo) then
  raise exception 'D5_FONTE_DIVERGENTE: %', alvo;
 end if;

 corpo := replace(antes.prosrc, antigo, novo);
 definicao := pg_get_functiondef(alvo);
 if length(definicao) - length(replace(definicao, antes.prosrc, '')) <> length(antes.prosrc) then
  raise exception 'D5_DEFINICAO_DIVERGENTE: %', alvo;
 end if;

 if antes.prosecdef then
  if antes.proowner <> 'ffcmapp_anamnese_owner'::regrole
   or not coalesce(antes.proconfig @> array['row_security=on'], false) then
   raise exception 'D5_OWNER_DIVERGENTE: %', alvo;
  end if;
  perform set_config('role', 'ffcmapp_anamnese_owner', true);
 end if;
 execute replace(definicao, antes.prosrc, corpo);
 if antes.prosecdef then perform set_config('role', migrador, true); end if;

 select * into strict depois from pg_proc where oid = alvo;
 if to_jsonb(depois) is distinct from (to_jsonb(antes) || jsonb_build_object('prosrc', corpo)) then
  raise exception 'D5_CONTRATO_DIVERGENTE: %', alvo;
 end if;
end $$;

-- O papel de Anamnese precisa apenas de CREATE temporário para substituir o corpo.
-- Mantém cada membership e seu grantor, inclusive em execução pelo migrador de produção.
do $$
declare
 migrador text := current_user;
 tinha_set boolean := pg_has_role(current_user, 'ffcmapp_anamnese_owner', 'SET');
 tinha_create boolean := has_schema_privilege('ffcmapp_anamnese_owner', 'api', 'CREATE');
begin
 if not tinha_set then
  if exists (
   select 1 from pg_auth_members
   where roleid = 'ffcmapp_anamnese_owner'::regrole and member = migrador::regrole
    and grantor = migrador::regrole
  ) then
   raise exception 'D5_MEMBERSHIP_EXISTENTE_SEM_SET';
  end if;
  execute format('grant ffcmapp_anamnese_owner to %I with inherit false, set true granted by %I', migrador, migrador);
 end if;
 if not tinha_create then grant create on schema api to ffcmapp_anamnese_owner; end if;

 perform pg_temp.ajustar_gate_d5('api.anamnese_operacao_privada(jsonb)',
  'declare' || chr(10) || ' e jsonb', 'declare vinculado boolean := false;' || chr(10) || ' e jsonb');

 perform pg_temp.ajustar_gate_d5('api.anamnese_operacao_privada(jsonb)',
  $antes$ if autorizado then
  perform 1 from cadastro.acesso_paciente x where x.usuario_id=ator and x.paciente_id=paciente and x.revogada_em is null for share;
  autorizado:=found;
 end if;$antes$,
  $depois$ if autorizado then
  perform 1 from cadastro.acesso_paciente x where x.usuario_id=ator and x.paciente_id=paciente and x.revogada_em is null for share;
  vinculado := found;
  autorizado := vinculado or (perfil = 'administrador' and acao = 'api.ler_anamnese');
 end if;$depois$);

 perform pg_temp.ajustar_gate_d5('api.anamnese_operacao_privada(jsonb)',
  $antes$ return jsonb_build_object('ok',true,'dados',resultado,'request_id',req,'repeticao',repeticao);$antes$,
  $depois$ return jsonb_build_object('ok',true,'dados',resultado,'request_id',req,'repeticao',repeticao)
   || case when acao = 'api.ler_anamnese' then jsonb_build_object('pode_editar', vinculado) else '{}'::jsonb end;$depois$);

 perform pg_temp.ajustar_gate_d5('api.historico_anamnese_operacao_privada(jsonb)',
  ' if autorizado then' || chr(10) || '  perform 1 from cadastro.acesso_paciente',
  ' if autorizado and perfil is distinct from ''administrador'' then' || chr(10) || '  perform 1 from cadastro.acesso_paciente');

 if not tinha_create then revoke create on schema api from ffcmapp_anamnese_owner; end if;
 if not tinha_set then
  execute format('revoke ffcmapp_anamnese_owner from %I granted by %I', migrador, migrador);
 end if;
end $$;

select pg_temp.ajustar_gate_d5('operacao.turno_grupo3_privada(jsonb)',
 'gestor boolean:=false;', 'gestor boolean:=false; vinculado boolean := false;');

select pg_temp.ajustar_gate_d5('operacao.turno_grupo3_privada(jsonb)',
 $antes$autorizado:=autorizado and found;
 if not autorizado or fim<=clock_timestamp()$antes$,
 $depois$vinculado := found;
 autorizado := autorizado and (vinculado or (perfil = 'administrador' and acao = 'api.consultar_escala_turno'));
 if not autorizado or fim<=clock_timestamp()$depois$);

select pg_temp.ajustar_gate_d5('operacao.turno_grupo3_privada(jsonb)',
 $antes$gestor:=perfil='administrador' and$antes$,
 $depois$gestor:=vinculado and perfil='administrador' and$depois$);

select pg_temp.ajustar_gate_d5('operacao.autorizar_execucao_turno(jsonb,text[])',
 $antes$ perform 1 from cadastro.acesso_paciente where paciente_id=paciente_alvo and usuario_id=ator and revogada_em is null for share;
 if not found then raise insufficient_privilege;end if;$antes$,
 $depois$ if ctx->>'perfil' is distinct from 'administrador' or not (
  a->>'operacao' = 'api.consultar_catalogo_turno'
  or (a->>'operacao' = 'api.consultar_ficha_plantao' and not (e ?| array['turno_id', 'registro_id']))
 ) then
  perform 1 from cadastro.acesso_paciente where paciente_id=paciente_alvo and usuario_id=ator and revogada_em is null for share;
  if not found then raise insufficient_privilege; end if;
 end if;$depois$);

drop function pg_temp.ajustar_gate_d5(regprocedure, text, text);
commit;
