-- Orca 27 · Barreira no banco para sessões Auth anteriores ao código.
--
-- A conta interna passa a nascer com o e-mail confirmado no Auth (para o GoTrue não apagar a
-- senha ao confirmar pelo código), então o GoTrue aceita a senha antes do código. A aplicação
-- já não admite enquanto a reserva não está ativa. Esta migration fecha o resto: a ativação
-- grava o instante em `identidade.ativacao_acesso_interno`, e a admissão interna recusa a
-- sessão Auth criada antes desse instante,
-- qualquer que seja o caminho que ativou (rota ou RPC direta). Contas ativadas antes desta
-- migration não têm linha e seguem como hoje. Tabela própria (e não coluna nova em
-- `identidade.acesso_gerenciado`): a resposta de `api.acesso_gerenciado_privado` projeta a
-- linha inteira e o contrato estrito do servidor recusaria um campo novo.
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.barreira_pre_codigo_migrador', current_user, true);

create table identidade.ativacao_acesso_interno (
  operacao_id uuid primary key references identidade.acesso_gerenciado(operacao_id) on delete cascade,
  ativado_em timestamptz not null default clock_timestamp()
);
alter table identidade.ativacao_acesso_interno enable row level security;
alter table identidade.ativacao_acesso_interno force row level security;
revoke all on identidade.ativacao_acesso_interno from public, anon, authenticated, service_role;
grant select, insert on identidade.ativacao_acesso_interno to ffcmapp_acessos_owner;
create policy ativacao_acesso_interno_owner on identidade.ativacao_acesso_interno
  to ffcmapp_acessos_owner using (true) with check (true);

-- Ponte própria, como `auth_privado.sessoes()`: só a sessão do próprio JWT.
create function auth_privado.sessao_criada_em() returns timestamptz
language plpgsql stable security definer set search_path = '' as $$
begin
  -- `to_jsonb` e não a coluna direta: as fixtures de Auth dos testes nem sempre têm
  -- `created_at`; o GoTrue real sempre preenche ao abrir a sessão. Sem instante não há o que
  -- comparar e a barreira não se aplica (só acontece em fixture).
  return (select (to_jsonb(s)->>'created_at')::timestamptz from auth.sessions s
    where s.user_id = auth.uid() and s.id::text = auth.jwt()->>'session_id');
end $$;
revoke all on function auth_privado.sessao_criada_em() from public, anon, authenticated, service_role;
do $$
declare dono oid;
begin
  select proowner into strict dono from pg_proc where oid = 'auth_privado.sessoes()'::regprocedure;
  if (select proowner from pg_proc where oid = 'auth_privado.sessao_criada_em()'::regprocedure) <> dono then
    execute format('alter function auth_privado.sessao_criada_em() owner to %I', pg_get_userbyid(dono));
  end if;
  perform set_config('role', pg_get_userbyid(dono), true);
  grant execute on function auth_privado.sessao_criada_em() to ffcmapp_acessos_owner;
  perform set_config('role', current_setting('ffcmapp.barreira_pre_codigo_migrador'), true);
end $$;

-- As duas funções pertencem a ffcmapp_acessos_owner: a troca acontece sob ele.
do $$
declare tinha boolean := pg_has_role(current_user, 'ffcmapp_acessos_owner', 'SET');
begin
  if not tinha then
    if exists (select 1 from pg_auth_members where roleid = 'ffcmapp_acessos_owner'::regrole
        and member = current_user::regrole and grantor = current_user::regrole) then
      raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET';
    end if;
    execute format('grant ffcmapp_acessos_owner to %I with inherit false, set true granted by %I',
      current_user, current_user);
  end if;
  perform set_config('ffcmapp.barreira_pre_codigo_tinha', tinha::text, true);
end $$;
grant create on schema api to ffcmapp_acessos_owner;
set local role ffcmapp_acessos_owner;

create or replace function api.confirmar_email_acesso_interno_nativo(p_request_id uuid) returns jsonb
language plpgsql security definer set search_path='' set row_security=on as $$
declare ator uuid:=auth_privado.uid();sid uuid;g identidade.acesso_gerenciado;permitido boolean:=false;
begin
 if p_request_id is null then raise exception using errcode='22023',message='ENTRADA_INVALIDA';end if;
 begin sid:=(auth_privado.jwt()->>'session_id')::uuid;exception when invalid_text_representation then sid:=null;end;
 if ator is not null and sid is not null and bloqueios_auth.travar(ator,sid) and exists(select 1 from auth_privado.sessoes() s where s.id=sid and s.user_id=ator and (s.not_after is null or s.not_after>clock_timestamp()))
 and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(auth_privado.jwt()->'amr')='array' then auth_privado.jwt()->'amr' else '[]'::jsonb end) m where m->>'method'='otp') then
  select * into g from identidade.acesso_gerenciado where usuario_id=ator and metodo='interno' and estado in ('aguardando_confirmacao_email','ativo') for update;
  if found and exists(select 1 from auth_privado.conta_propria() u where u.id=ator and u.email_confirmado and u.operacao_id=g.operacao_id::text and identidade.email_auth_hmac_nativo(ator)=g.email_hmac) then
   -- Orca 27: o instante da ativação é a barreira das sessões de senha anteriores ao código.
   update identidade.acesso_gerenciado set estado='ativo' where operacao_id=g.operacao_id;
   -- Só a primeira ativação grava o instante: confirmar de novo não move a barreira.
   if g.estado<>'ativo' then
    insert into identidade.ativacao_acesso_interno(operacao_id) values(g.operacao_id) on conflict do nothing;
   end if;
   permitido:=true;
  end if;
 end if;
 if ator is not null then
  if exists(select 1 from public.usuario where id=ator) then
   insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id) values(gen_random_uuid(),ator,'confirmar_email_acesso_interno','acesso_gerenciado',g.operacao_id,case when permitido then 'permitido' else 'negado' end,p_request_id);
  if not found then raise exception using errcode='P0002',message='AUDITORIA_NAO_INSERIDA';end if;
  else insert into auditoria.evento(id,ator_auth_id,acao,tipo_objeto,resultado,request_id) values(gen_random_uuid(),ator,'confirmar_email_acesso_interno','acesso_gerenciado','negado',p_request_id);if not found then raise exception using errcode='P0002',message='AUDITORIA_NAO_INSERIDA';end if;end if;
 end if;
 -- OTP confirma cadastro, mas NÃO insere sessão de aplicação nem admite OTP.
 if permitido then return jsonb_build_object('ok',true,'usuario_id',ator,'request_id',p_request_id);end if;
 return jsonb_build_object('ok',false,'request_id',p_request_id);
end $$;

-- Admissão por senha: sessão Auth criada antes da ativação é recusada (e auditada). A linha
-- da conta é travada (`for share`) antes de ler a barreira: uma ativação concorrente (que pede
-- `for update` na mesma linha) ou já terminou, e a barreira lida é a dela, ou espera esta
-- admissão terminar, e a admissão vê a reserva ainda pendente e recusa. Barreira e estado
-- saem da mesma versão da linha.
create or replace function api.admitir_sessao_interna_nativa(p_request_id uuid) returns jsonb
language plpgsql security definer set search_path='' set row_security=on as $$
declare g identidade.acesso_gerenciado; ativado timestamptz;
begin
 if not exists(select 1 from jsonb_array_elements(case when jsonb_typeof(auth_privado.jwt()->'amr')='array' then auth_privado.jwt()->'amr' else '[]'::jsonb end) m where m->>'method'='password') then
  return null;
 end if;
 select * into g from identidade.acesso_gerenciado x
  where x.usuario_id=auth_privado.uid() and x.metodo='interno' for share;
 -- Sem conta interna gerenciada não há entrada por senha (a reserva interna grava o usuário
 -- antes de criar no Auth): recusa auditada, sem delegar a leitura sem trava.
 if not found then
  return identidade.recusar_admissao_familiar_gerenciada(p_request_id);
 end if;
 select a.ativado_em into ativado from identidade.ativacao_acesso_interno a where a.operacao_id=g.operacao_id;
 if ativado is not null and auth_privado.sessao_criada_em() < ativado then
  return identidade.recusar_admissao_familiar_gerenciada(p_request_id);
 end if;
 return identidade.sessao_gerenciada_nativa(p_request_id,true);
end $$;

reset role;
revoke create on schema api from ffcmapp_acessos_owner;
do $$
begin
  if current_setting('ffcmapp.barreira_pre_codigo_tinha') = 'false' then
    execute format('revoke ffcmapp_acessos_owner from %I granted by %I', current_user, current_user);
  end if;
end $$;
commit;
