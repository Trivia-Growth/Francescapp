begin;
set local lock_timeout = '5s';

-- Papel NOLOGIN da RPC. Só as colunas da agregação, apenas vínculos não revogados.
grant usage on schema cadastro to ffcmapp_acessos_owner;
grant select (usuario_id, paciente_id, revogada_em) on cadastro.acesso_paciente to ffcmapp_acessos_owner;
create policy acessos_contagem_vigente on cadastro.acesso_paciente for select
  to ffcmapp_acessos_owner using (revogada_em is null);

-- Preserva assinatura, dono, ACL, validação do atestado, autorização, auditoria e paginação.
do $alterar$
declare
  migrador text := current_user;
  tinha_set boolean := pg_has_role(current_user,'ffcmapp_acessos_owner','SET');
  tinha_create boolean := has_schema_privilege('ffcmapp_acessos_owner','api','CREATE');
  alvo regprocedure := 'api.acesso_gerenciado_privado(jsonb)'::regprocedure;
  fonte text := pg_get_functiondef(alvo);
  antes text;
  depois text;
begin
  for antes, depois in values
    ($a$'cursor_id','dominio_email'$a$, $a$'cursor_id','dominio_email','incluir_casos_vigentes'$a$),
    ($a$if e-array['request_id','atestado','cursor_id']<>$a$,
     $a$if (e ? 'incluir_casos_vigentes' and e->'incluir_casos_vigentes' is distinct from 'true'::jsonb)
      or e-array['request_id','atestado','cursor_id','incluir_casos_vigentes']<>$a$),
    ($a$if jsonb_array_length(itens)=50$a$,
     $a$if e ? 'incluir_casos_vigentes' then
     with pagina as (
       select item, posicao, (item->>'usuario_id')::uuid as usuario_id
       from jsonb_array_elements(itens) with ordinality as lista(item,posicao)
     ), totais as (
       select u.id, count(distinct v.paciente_id) as total
       from pagina p
       join public.usuario u on u.id=p.usuario_id and u.ativo
       left join cadastro.acesso_paciente v on v.usuario_id=u.id and v.revogada_em is null
       where p.item->>'estado'='ativo' and p.item->>'funcao' in ('familia','case_manager','profissional')
       group by u.id
     )
     select coalesce(jsonb_agg(case when t.id is null then p.item
       else p.item || jsonb_build_object('casos_vigentes',t.total) end order by p.posicao),'[]'::jsonb)
     into itens from pagina p left join totais t on t.id=p.usuario_id;
   end if;
   if jsonb_array_length(itens)=50$a$)
  loop
    if array_length(string_to_array(fonte,antes),1) is distinct from 2 then
      raise exception 'ANCORA_LISTA_ACESSOS_DIVERGENTE';
    end if;
    fonte := replace(fonte,antes,depois);
  end loop;
  if not tinha_set then
    if exists(select 1 from pg_auth_members where roleid='ffcmapp_acessos_owner'::regrole
      and member=migrador::regrole and grantor=migrador::regrole) then
      raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET';
    end if;
    execute format('grant ffcmapp_acessos_owner to %I with inherit false, set true granted by %I',migrador,migrador);
  end if;
  if not tinha_create then grant create on schema api to ffcmapp_acessos_owner; end if;
  perform set_config('role','ffcmapp_acessos_owner',true);
  execute fonte;
  perform set_config('role',migrador,true);
  if not tinha_create then revoke create on schema api from ffcmapp_acessos_owner; end if;
  if not tinha_set then
    execute format('revoke ffcmapp_acessos_owner from %I granted by %I',migrador,migrador);
  end if;
end $alterar$;
commit;
