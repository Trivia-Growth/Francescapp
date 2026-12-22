-- RASCUNHO DE REVERSÃO de 20261219950000_diario_retificacao_mantem_audiencia. Só com autorização do
-- dono, como `postgres`, e somente diante de regressão confirmada. Transação única (begin/commit
-- abaixo): devolve o corpo de `api.diario_operacao_privada` ao md5 anterior (8c00005a…), conferido
-- antes e depois; já revertida é aceita. Sem perda de dado: a migration não grava nem apaga linhas.
-- Ordem na publicação: só este arquivo (a Edge não muda com a migration).
--
-- Ensaiada em scripts/testar-diario-retificacao-audiencia-producao-local.sh (aplica, reverte,
-- confere contra a fotografia de antes e reaplica).
begin;
set local lock_timeout = '2s';

create or replace function pg_temp.diario_retificacao_desfazer(
 alvo regprocedure, md5_antes text, md5_depois text, antigo text, novo text
) returns void language plpgsql set search_path = '' as $$
declare
 antes pg_proc;
 depois pg_proc;
 definicao text;
 corpo text;
 migrador text := current_user;
begin
 select * into strict antes from pg_proc where oid = alvo;
 if md5(antes.prosrc) = md5_depois then
  raise notice 'DIARIO_RETIFICACAO_JA_REVERTIDA: %', alvo;
  return;
 end if;
 if md5(antes.prosrc) <> md5_antes
  or length(antes.prosrc) - length(replace(antes.prosrc, antigo, '')) <> length(antigo) then
  raise exception 'DIARIO_RETIFICACAO_FONTE_DIVERGENTE: %', alvo;
 end if;
 if not antes.prosecdef or antes.proowner <> 'ffcmapp_diario_owner'::regrole
  or not coalesce(antes.proconfig @> array['search_path=""', 'row_security=on'], false) then
  raise exception 'DIARIO_RETIFICACAO_OWNER_DIVERGENTE: %', alvo;
 end if;

 corpo := replace(antes.prosrc, antigo, novo);
 if md5(corpo) <> md5_depois then
  raise exception 'DIARIO_RETIFICACAO_CORPO_DIVERGENTE: %', alvo;
 end if;
 definicao := pg_get_functiondef(alvo);
 if length(definicao) - length(replace(definicao, antes.prosrc, '')) <> length(antes.prosrc) then
  raise exception 'DIARIO_RETIFICACAO_DEFINICAO_DIVERGENTE: %', alvo;
 end if;

 perform set_config('role', 'ffcmapp_diario_owner', true);
 execute replace(definicao, antes.prosrc, corpo);
 perform set_config('role', migrador, true);

 select * into strict depois from pg_proc where oid = alvo;
 if to_jsonb(depois) is distinct from (to_jsonb(antes) || jsonb_build_object('prosrc', corpo)) then
  raise exception 'DIARIO_RETIFICACAO_CONTRATO_DIVERGENTE: %', alvo;
 end if;
end $$;

-- O dono do Diário precisa apenas de CREATE temporário em `api` para substituir o corpo.
-- Mantém cada membership e seu grantor, inclusive em execução pelo migrador de produção.
do $$
declare
 migrador text := current_user;
 tinha_set boolean := pg_has_role(current_user, 'ffcmapp_diario_owner', 'SET');
 tinha_create boolean := has_schema_privilege('ffcmapp_diario_owner', 'api', 'CREATE');
begin
 if not tinha_set then
  if exists (
   select 1 from pg_auth_members
   where roleid = 'ffcmapp_diario_owner'::regrole and member = migrador::regrole
    and grantor = migrador::regrole
  ) then
   raise exception 'DIARIO_RETIFICACAO_MEMBERSHIP_EXISTENTE_SEM_SET';
  end if;
  execute format('grant ffcmapp_diario_owner to %I with inherit false, set true granted by %I', migrador, migrador);
 end if;
 if not tinha_create then grant create on schema api to ffcmapp_diario_owner; end if;

 perform pg_temp.diario_retificacao_desfazer('api.diario_operacao_privada(jsonb)',
  '2cbbb249ade63cb0f0e1dbb52e5bb131', '8c00005ac10203a5bc71d24e3c80fc06',
  $atual$   -- Retificação mantém a audiência do que já foi publicado (14/12/2026, achado 2 da revisão do
   -- #359): restringir deixaria a família vendo a versão anterior, porque a RLS escolhe a última
   -- versão VISÍVEL; ampliar publicaria a outra audiência o que foi escrito para uma. Rascunho
   -- continua livre. Recusa definitiva, antes de qualquer escrita (a Edge devolve 422).
   if esperada>0 and anterior_estado<>'rascunho' and exists(select 1 from cadastro.diario_registro_versao v
     where v.diario_registro_id=diario and v.versao=esperada and v.audiencia is distinct from audiencia) then
    raise exception using errcode='22023',message='ENTRADA_INVALIDA';
   end if;
   insert into operacao.requisicao(id,ator_usuario_id,operacao,chave_idempotencia,digest_entrada,estado,resultado_id,resultado_versao)$atual$,
  $anterior$   insert into operacao.requisicao(id,ator_usuario_id,operacao,chave_idempotencia,digest_entrada,estado,resultado_id,resultado_versao)$anterior$);

 if not tinha_create then revoke create on schema api from ffcmapp_diario_owner; end if;
 if not tinha_set then
  execute format('revoke ffcmapp_diario_owner from %I granted by %I', migrador, migrador);
 end if;
end $$;

commit;
