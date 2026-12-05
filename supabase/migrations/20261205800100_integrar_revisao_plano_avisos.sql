-- Integra J9 aos consumidores já instalados de FR-100 (J3) e FR-106 (J8).
-- Ordem na pilha integrada: 20261205600000, 20261205700000, 20261205800000, esta migration.
-- Uma instalação isolada da J9 fornece apenas o contrato e as superfícies da equipe.
begin;
set local lock_timeout = '5s';

do $j9$
declare
  migrador name := current_user;
  membro_temporario boolean;
  criar_temporario boolean;
begin
  if to_regprocedure('operacao.motivos_atencao(uuid[])') is not null then
    membro_temporario := not pg_has_role(migrador, 'ffcmapp_central_atencao_owner', 'SET');
    criar_temporario := not has_schema_privilege('ffcmapp_central_atencao_owner', 'operacao', 'CREATE');
    if membro_temporario then
      if exists (
        select 1 from pg_auth_members m where m.roleid = 'ffcmapp_central_atencao_owner'::regrole
          and m.member = migrador::regrole and m.grantor = migrador::regrole
      ) then
        raise exception 'MEMBERSHIP_J9_PREEXISTENTE_SEM_SET: ffcmapp_central_atencao_owner';
      end if;
      grant ffcmapp_central_atencao_owner to current_user with inherit false, set true granted by current_user;
    end if;
    if criar_temporario then grant create on schema operacao to ffcmapp_central_atencao_owner; end if;
    set local role ffcmapp_central_atencao_owner;
    execute $central$
create or replace function operacao.motivos_atencao(p_paciente_ids uuid[]) returns jsonb
language sql stable security definer set search_path = '' set row_security = on as $$
with parametros as (
  select (clock_timestamp() at time zone 'America/Sao_Paulo')::date as hoje,
    coalesce((select (c.valor #>> '{}')::integer from identidade.configuracao_sistema c
      where c.chave = 'ffcm.atencao.dias_sem_registro' and jsonb_typeof(c.valor) = 'number'
        and (c.valor #>> '{}') ~ '^[1-9][0-9]{0,2}$'), 7) as dias
), administradora as (
  select exists (select 1 from public.usuario u
    where u.id = (select auth_privado.uid()) and u.ativo and u.perfil = 'administrador') as e
), casos as materialized (
  select p.id, p.criado_em from cadastro.paciente p
  where p.id = any (p_paciente_ids) and cardinality(p_paciente_ids) <= 2000
    and ((select e from administradora) or exists (select 1 from cadastro.acesso_paciente a
      where a.paciente_id = p.id and a.usuario_id = (select auth_privado.uid()) and a.revogada_em is null))
    and coalesce((select s.situacao from cadastro.acompanhamento_caso s where s.paciente_id = p.id
      order by s.versao desc limit 1), 'ativo') not in ('encerrado', 'transferido')
), vigentes as materialized (
  select r.id, r.paciente_id, r.tipo, r.criado_em as registrado_em, v.criado_em as vigente_em,
    v.audiencia, v.retorno_solicitado, v.responde_registro_id
  from cadastro.diario_registro r
  cross join lateral (
    select x.estado, x.audiencia, x.retorno_solicitado, x.responde_registro_id, x.criado_em
    from cadastro.diario_registro_versao x where x.diario_registro_id = r.id
    order by x.versao desc limit 1
  ) v
  where r.paciente_id in (select c.id from casos c) and v.estado in ('publicado', 'retificado')
), pendencia as (
  select c.id as paciente_id, min(case
      when d->>'tipo' = 'revisao_proxima' then substr(d->>'chave_origem', 9)::date
      when d->>'tipo' = 'tarefa_atrasada' then (d->>'tratada_em')::timestamptz::date
      else nullif(d->>'desde', '')::date end) as desde
  from casos c
  cross join lateral jsonb_array_elements(cadastro.sinal_operacional_caso(c.id)->'pendencias') d
  where d->>'estado' <> 'resolvida'
    and (d->>'tipo' <> 'revisao_proxima' or substr(d->>'chave_origem', 9)::date < (select hoje from parametros))
  group by c.id
), familia as (
  select f.paciente_id, min(f.registrado_em) as desde from vigentes f
  where f.tipo = 'relato_familiar' and f.retorno_solicitado
    and not exists (select 1 from vigentes e where e.responde_registro_id = f.id
      and e.tipo = 'evolucao_profissional' and e.audiencia = 'equipe_e_familia')
  group by f.paciente_id
), registro as (
  select c.id as paciente_id, c.criado_em, greatest(
    (select max(v.vigente_em) from vigentes v where v.paciente_id = c.id and v.tipo = 'evolucao_profissional'),
    (select max(t.encerrado_em) from cadastro.turno t where t.paciente_id = c.id)) as ultimo
  from casos c
), motivos as (
  select p.paciente_id, 'pendencia_vencida' as motivo, p.desde from pendencia p
  union all
  select f.paciente_id, 'familia_sem_retorno', (f.desde at time zone 'America/Sao_Paulo')::date from familia f
  union all
  select r.paciente_id, 'sem_registro', (r.ultimo at time zone 'America/Sao_Paulo')::date from registro r
  where (select hoje from parametros)
    - (coalesce(r.ultimo, r.criado_em) at time zone 'America/Sao_Paulo')::date > (select dias from parametros)
  union all
  select v.paciente_id, 'plano_vencido', v.desde
  from operacao.planos_vencidos(array(select id from casos)) v
)
select coalesce(jsonb_agg(jsonb_build_object('paciente_id', m.paciente_id, 'motivos', m.lista)
  order by m.quantidade desc, m.mais_antigo nulls first, m.paciente_id), '[]'::jsonb)
from (
  select x.paciente_id, count(*) as quantidade, min(x.desde) as mais_antigo,
    jsonb_agg(jsonb_build_object('motivo', x.motivo, 'desde', to_char(x.desde, 'YYYY-MM-DD'))
      order by x.motivo) as lista
  from motivos x group by x.paciente_id
) m
$$;
$central$;
    perform set_config('role', migrador, true);
    if criar_temporario then revoke create on schema operacao from ffcmapp_central_atencao_owner; end if;
    if membro_temporario then revoke ffcmapp_central_atencao_owner from current_user granted by current_user; end if;
  end if;

  if to_regprocedure('api.origens_avisos_familia(uuid,text[])') is not null then
    grant usage on schema operacao to ffcmapp_portal_familia_owner;
    create policy j9_flag_plano_portal on identidade.configuracao_sistema for select to ffcmapp_portal_familia_owner
      using (chave = 'ffcm.plano.ativo');
    membro_temporario := not pg_has_role(migrador, 'ffcmapp_portal_familia_owner', 'SET');
    criar_temporario := not has_schema_privilege('ffcmapp_portal_familia_owner', 'api', 'CREATE');
    if membro_temporario then
      if exists (
        select 1 from pg_auth_members m where m.roleid = 'ffcmapp_portal_familia_owner'::regrole
          and m.member = migrador::regrole and m.grantor = migrador::regrole
      ) then
        raise exception 'MEMBERSHIP_J9_PREEXISTENTE_SEM_SET: ffcmapp_portal_familia_owner';
      end if;
      grant ffcmapp_portal_familia_owner to current_user with inherit false, set true granted by current_user;
    end if;
    if criar_temporario then grant create on schema api to ffcmapp_portal_familia_owner; end if;
    set local role ffcmapp_portal_familia_owner;
    execute $familia$
create or replace function api.origens_avisos_familia(p_caso uuid, p_fontes text[])
returns table (tipo text, origem_id uuid, versao integer, instante timestamptz)
language sql stable security invoker set search_path = '' as $$
  select 'documento_publicado', v.documento_id, v.versao, v.criado_em
  from (
    select distinct on (x.documento_id) x.documento_id, x.versao, x.audiencia, x.estado, x.criado_em
    from cadastro.documento_caso_versao x
    where x.paciente_id = p_caso and 'ffcm.documentos.ativo' = any(p_fontes)
    order by x.documento_id, x.versao desc
  ) v
  where v.audiencia = 'equipe_e_familia' and v.estado = 'disponivel'
  union all
  select 'retorno_relato', r.id, v.versao, v.criado_em
  from cadastro.diario_registro r
  cross join lateral (
    select x.versao, x.audiencia, x.estado, x.responde_registro_id, x.criado_em
    from cadastro.diario_registro_versao x where x.diario_registro_id = r.id
    order by x.versao desc limit 1
  ) v
  join cadastro.diario_registro original on original.id = v.responde_registro_id
    and original.paciente_id = p_caso and original.tipo = 'relato_familiar'
    and original.autor_usuario_id = (select auth_privado.uid())
  where r.paciente_id = p_caso and r.tipo = 'evolucao_profissional'
    and 'ffcm.diario.ativo' = any(p_fontes)
    and v.estado in ('publicado', 'retificado') and v.audiencia = 'equipe_e_familia'
  union all
  select 'plano_revisado', r.origem_id, r.versao, r.instante
  from operacao.revisoes_plano_publicadas(p_caso) r
  where 'ffcm.plano.ativo' = any(p_fontes);
$$;
$familia$;
    perform set_config('role', migrador, true);
    if criar_temporario then revoke create on schema api from ffcmapp_portal_familia_owner; end if;
    if membro_temporario then revoke ffcmapp_portal_familia_owner from current_user granted by current_user; end if;
  end if;
end $j9$;

commit;
