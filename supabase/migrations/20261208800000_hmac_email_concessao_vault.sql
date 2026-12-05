begin;
set local lock_timeout = '5s';
-- HMAC do e-mail de concessão calculado com a MESMA chave que o banco confere.
--
-- Defeito (Orca 27, 05/12/2026): o servidor calculava `email_hmac` de `identidade.acesso_gerenciado`
-- e de `identidade.concessao_equipe` com a chave HMAC geral do cofre (`FFCM_VAULT_HMAC_REFERENCIA`,
-- `ffcmapp.cifra.*`), enquanto o banco confere esse campo com a chave de e-mail configurada em
-- `identidade.configuracao_auth_nativo.referencia_hmac_email` (`email_auth_hmac_nativo` na
-- confirmação e na admissão interna, `email_google_hmac_nativo` na admissão Google). As duas são
-- segredos aleatórios distintos (scripts/preparar-vault.mjs), então nenhuma conta interna criada
-- pela tela chegava a ser confirmada e nenhuma concessão Google criada pela tela casava no login.
--
-- Correção: esta função devolve SOMENTE o HMAC (nunca a chave) do e-mail informado, com a chave e
-- a fórmula exatas de `identidade.email_auth_hmac_nativo`. O servidor passa a usá-la ao criar
-- acesso gerenciado e concessão de equipe. Concessões já gravadas (bootstrap técnico e Google)
-- foram calculadas com essa mesma chave e não mudam; nenhum segredo do Vault é alterado.
--
-- Privilégio: EXECUTE só para `ffcmapp_vault_executor`, o papel que o servidor já assume para ler
-- as chaves de cifra (`ffcmapp.cifra.*`, com as quais já decifra o próprio e-mail). É uma
-- capacidade NOVA para esse papel: um oráculo de HMAC sob a chave de e-mail, sem acesso à chave
-- (`ler_chave_cifra_vault` recusa referências fora de `ffcmapp.cifra.*`). Não revela e-mail que o
-- papel já não leia. Nenhum papel de cliente (anon, authenticated, service_role) recebe.
do $migracao$
declare
  migrador text := current_user;
  tinha_set boolean := pg_has_role(current_user, 'ffcmapp_email_hmac_owner', 'SET');
  tinha_create boolean := has_schema_privilege('ffcmapp_email_hmac_owner', 'identidade', 'CREATE');
begin
  if to_regrole('ffcmapp_vault_executor') is null then
    raise exception 'HMAC_EMAIL_EXECUTOR_AUSENTE';
  end if;
  if not tinha_set then
    if exists(select 1 from pg_auth_members
              where roleid = 'ffcmapp_email_hmac_owner'::regrole
                and member = migrador::regrole and grantor = migrador::regrole) then
      raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET';
    end if;
    execute format('grant ffcmapp_email_hmac_owner to %I with inherit false, set true granted by %I',
                   migrador, migrador);
  end if;
  if not tinha_create then grant create on schema identidade to ffcmapp_email_hmac_owner; end if;
  perform set_config('role', 'ffcmapp_email_hmac_owner', true);
  execute $ddl$
    create or replace function identidade.hmac_email_concessao_vault(p_email text) returns text
    language plpgsql stable security definer set search_path = '' as $corpo$
    declare email text; referencia text; segredo text; chave bytea;
    begin
      email := lower(btrim(p_email));
      if email is null or email !~ '^[!-~]+@[!-~]+$' or length(email) > 254 then
        raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA';
      end if;
      -- Toda falha daqui em diante vira mensagem fixa: um erro de decode não pode levar
      -- fragmento do segredo ao chamador ou ao log como se fosse entrada inválida.
      begin
        select referencia_hmac_email into strict referencia from identidade.configuracao_auth_nativo;
        select decrypted_secret into strict segredo from vault.decrypted_secrets where name = referencia;
        chave := decode(segredo, 'base64');
        if octet_length(chave) <> 32 or encode(chave, 'base64') <> segredo then
          raise exception 'CHAVE_INVALIDA';
        end if;
        return rtrim(translate(encode(extensions.hmac(
          convert_to('ffcmapp:hmac:v1:email-concessao:' || email, 'UTF8'), chave, 'sha256'),
          'base64'), '+/', '-_'), '=');
      exception when others then
        raise exception using errcode = '55000', message = 'CONFIGURACAO_HMAC_EMAIL_INDISPONIVEL';
      end;
    end $corpo$
  $ddl$;
  revoke all on function identidade.hmac_email_concessao_vault(text)
    from public, anon, authenticated, service_role;
  grant execute on function identidade.hmac_email_concessao_vault(text) to ffcmapp_vault_executor;
  perform set_config('role', migrador, true);
  if not tinha_create then revoke create on schema identidade from ffcmapp_email_hmac_owner; end if;
  if not tinha_set then
    execute format('revoke ffcmapp_email_hmac_owner from %I granted by %I', migrador, migrador);
  end if;
end $migracao$;

-- Reparo das reservas presas pelo defeito: acesso interno ainda `reservado`, sem concessão, cujo
-- usuário Auth já foi criado com o mesmo `ffcm_provisionamento_id`. O `email_hmac` gravado com a
-- chave geral é recalculado com a chave de e-mail a partir do e-mail desse usuário Auth, para que
-- a reconciliação da própria operação (`GET /api/acessos/operacoes/:id`) conclua a confirmação.
-- Limite aceito: nas linhas reparadas, a conferência `email_auth_hmac_nativo = email_hmac` do banco
-- deixa de ser independente do e-mail do Auth. O vínculo com o e-mail aprovado pela Administradora
-- continua garantido pelo servidor, que decifra o e-mail reservado e exige igualdade com o do Auth
-- antes de confirmar (acessos-nativo.ts); o banco ainda exige o mesmo id de provisionamento, que só
-- o servidor grava ao criar o usuário. As operações reparadas saem listadas no NOTICE. Concessões,
-- acessos em outro estado (inclusive Google `aguardando_google`/`pendente`, que falham fechado e
-- devem ser revogados e recriados) e o convite familiar não são tocados.
do $reparo$
declare referencia text; segredo text; chave bytea; reparadas text[];
begin
  if not exists(
    select 1 from identidade.acesso_gerenciado g join auth.users u on u.id = g.usuario_id
    where g.estado = 'reservado' and g.metodo = 'interno' and g.concessao_id is null
      and u.raw_app_meta_data->>'ffcm_provisionamento_id' = g.operacao_id::text) then
    return;
  end if;
  begin
    select referencia_hmac_email into strict referencia from identidade.configuracao_auth_nativo;
    select decrypted_secret into strict segredo from vault.decrypted_secrets where name = referencia;
    chave := decode(segredo, 'base64');
    if octet_length(chave) <> 32 or encode(chave, 'base64') <> segredo then raise exception 'x'; end if;
  exception when others then
    raise exception using errcode = '55000', message = 'HMAC_EMAIL_CHAVE_INDISPONIVEL';
  end;
  update identidade.acesso_gerenciado g
     set email_hmac = rtrim(translate(encode(extensions.hmac(
           convert_to('ffcmapp:hmac:v1:email-concessao:' || lower(btrim(u.email)), 'UTF8'),
           chave, 'sha256'), 'base64'), '+/', '-_'), '=')
    from auth.users u
   where u.id = g.usuario_id and g.estado = 'reservado' and g.metodo = 'interno'
     and g.concessao_id is null
     and u.raw_app_meta_data->>'ffcm_provisionamento_id' = g.operacao_id::text
     and lower(btrim(u.email)) ~ '^[!-~]+@[!-~]+$' and length(btrim(u.email)) <= 254;
  select coalesce(array_agg(g.operacao_id::text order by g.operacao_id), '{}') into reparadas
    from identidade.acesso_gerenciado g join auth.users u on u.id = g.usuario_id
   where g.estado = 'reservado' and g.metodo = 'interno' and g.concessao_id is null
     and u.raw_app_meta_data->>'ffcm_provisionamento_id' = g.operacao_id::text;
  raise notice 'HMAC_EMAIL_RESERVAS_REPARADAS % %', cardinality(reparadas), reparadas;
end $reparo$;
commit;
