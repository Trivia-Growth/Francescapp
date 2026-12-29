-- FR-037. A conta de quem aceitou um convite não precisa ser recriada em Acessos.
begin;
set local lock_timeout = '5s';

-- A ponte não expõe candidatos ou endereços. Exige a prova de aceite pelo
-- mesmo usuário, não um endereço antigo nem um link que ainda esteja aberto.
create function auth_privado.elegivel_vinculo_familia(p_usuario uuid, p_hmac text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  return exists (
    select 1 from auth.users a
      join public.usuario u on u.id = a.id and u.perfil = 'familia' and u.ativo
    where a.id = p_usuario and a.deleted_at is null and not a.is_sso_user and not a.is_anonymous
      and (a.banned_until is null or a.banned_until <= statement_timestamp())
      and not exists (select 1 from auth.users outra
        where outra.id <> a.id and outra.email_confirmed_at is not null and outra.deleted_at is null
          and lower(btrim(outra.email)) = lower(btrim(a.email)))
      and not exists (select 1 from identidade.concessao_equipe e
        where e.estado in ('pendente','vinculada') and (e.usuario_id = a.id or e.email_hmac = p_hmac))
      and (
        exists (select 1 from identidade.acesso_gerenciado g
          where g.usuario_id = a.id and g.email_hmac = p_hmac and g.funcao = 'familia' and g.estado = 'ativo'
            and (a.email_confirmed_at is not null or (g.metodo = 'google_workspace' and exists (
              select 1 from auth.identities i where i.user_id = a.id and i.provider = 'google'
                and i.provider_id = g.subject_google and i.identity_data->>'email_verified' = 'true'
                and lower(btrim(i.identity_data->>'email')) = lower(btrim(a.email))))))
        or (a.email_confirmed_at is not null and nullif(a.encrypted_password, '') is not null
          and not exists (select 1 from identidade.acesso_gerenciado g
            where g.usuario_id = a.id or (g.email_hmac = p_hmac and g.estado not in ('falha_confirmada','conflito')))
          and exists (select 1 from identidade.convite_familiar c
            where c.usuario_id = a.id and c.estado = 'ativado'
              and c.prova_tentativa_id is not null and c.prova_usuario_id = a.id))
      )
  );
end;
$$;
revoke all on function auth_privado.elegivel_vinculo_familia(uuid,text) from public, anon, authenticated, service_role;
grant execute on function auth_privado.elegivel_vinculo_familia(uuid,text) to ffcmapp_acessos_owner;

-- Nenhum papel da aplicação recebe leitura de Auth, cofre ou convites.
do $alterar$
declare
  migrador text := current_user;
  dono text;
  esquema text;
  tinha_set boolean;
  tinha_create boolean;
  fonte text := pg_get_functiondef('operacao.vinculo_familia(uuid,uuid,jsonb)'::regprocedure);
  antes text := $a$    -- A conta vem do HMAC do e-mail; só conta Família ativa (código confirmado) e única.
    select count(*), min(g.usuario_id::text)::uuid into contas, familiar
      from identidade.acesso_gerenciado g
      join public.usuario u on u.id = g.usuario_id and u.perfil = 'familia' and u.ativo
      where g.email_hmac = entrada->>'email_hmac' and g.funcao = 'familia' and g.estado = 'ativo';
    if contas <> 1 then$a$;
begin
  if array_length(string_to_array(fonte, antes), 1) is distinct from 2
     or array_length(string_to_array(fonte, '  contas int;'), 1) is distinct from 2 then
    raise exception 'VINCULO_FAMILIA_FONTE_DIVERGENTE';
  end if;
  fonte := replace(replace(fonte, E'  contas int;\n', ''), antes,
    $a$    familiar := identidade.familia_por_email_confirmado(entrada->>'email_hmac');
    if familiar is null then$a$);

  for dono, esquema in values ('ffcmapp_acessos_owner','identidade'),
                               ('ffcmapp_vinculo_familia_owner','operacao') loop
    tinha_set := pg_has_role(migrador, dono, 'SET');
    tinha_create := has_schema_privilege(dono, esquema, 'CREATE');
    if not tinha_set then
      if exists (select 1 from pg_auth_members where roleid = dono::regrole
        and member = migrador::regrole and grantor = migrador::regrole) then
        raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET';
      end if;
      execute format('grant %I to %I with inherit false, set true granted by %I', dono, migrador, migrador);
    end if;
    if not tinha_create then execute format('grant create on schema %I to %I', esquema, dono); end if;
    perform set_config('role', dono, true);
    if dono = 'ffcmapp_acessos_owner' then
      execute $ddl$
        create function identidade.familia_por_email_confirmado(p_hmac text)
        returns uuid language sql stable security definer set search_path = '' set row_security = on as $f$
          -- A conta gerenciada usa o índice já existente. Só as contas sem
          -- cadastro gerenciado precisam do caminho alternativo por aceite.
          with gerenciada as materialized (
            select g.usuario_id from identidade.acesso_gerenciado g where g.email_hmac = p_hmac
              and g.estado not in ('falha_confirmada','conflito')
          ), candidatos as (
            select usuario_id as id from gerenciada
            union all
            select u.id from public.usuario u
              where u.perfil = 'familia' and u.ativo and not exists (select 1 from gerenciada)
                and not exists (select 1 from identidade.acesso_gerenciado g where g.usuario_id = u.id)
          )
          select case when count(*) = 1 then min(id::text)::uuid end from candidatos
            where case when identidade.email_auth_hmac_nativo(id) = p_hmac
              then auth_privado.elegivel_vinculo_familia(id, p_hmac) else false end
        $f$
      $ddl$;
      revoke all on function identidade.familia_por_email_confirmado(text) from public, anon, authenticated, service_role;
      grant execute on function identidade.familia_por_email_confirmado(text) to ffcmapp_vinculo_familia_owner;
    else
      execute fonte;
    end if;
    perform set_config('role', migrador, true);
    if not tinha_create then execute format('revoke create on schema %I from %I', esquema, dono); end if;
    if not tinha_set then execute format('revoke %I from %I granted by %I', dono, migrador, migrador); end if;
  end loop;
end $alterar$;
commit;
