begin;
set local lock_timeout = '5s';
-- Orca 27 · Revogar e reativar conta gerenciada pela Administradora.
--
-- Antes: `identidade.acesso_gerenciado` não tinha estado revogado, não havia operação para isso e
-- nada derrubava a sessão ativa de uma conta. Esta migration acrescenta:
--
-- * estado `revogado` no acesso gerenciado e o histórico `identidade.revogacao_acesso_gerenciado`
--   (quem, quando, motivo cifrado, estado anterior e quantas sessões caíram), só de inserção;
-- * `api.revogacao_acesso_gerenciado_privado(jsonb)`: SECURITY DEFINER, transporte atestado como
--   `api.acesso_gerenciado_privado`, somente perfil `administrador` no contexto vigente. O CM
--   responsável (perfil profissional) recebe `sem_permissao`: ele encerra vínculo de caso, não conta;
-- * a revogação, numa transação só: estado `revogado`, `public.usuario.ativo=false` (o predicado que
--   todos os caminhos de autorização conferem, inclusive a admissão Google legada), encerramento de
--   todas as sessões da aplicação da conta e, pela ponte Auth, exclusão das sessões/refresh tokens
--   do GoTrue e bloqueio (`banned_until`) para que nova entrada nem chegue a emitir sessão;
-- * a reativação devolve o estado anterior, reabre `usuario.ativo` e retira o bloqueio do Auth. As
--   sessões encerradas continuam encerradas: a pessoa entra de novo;
-- * recusas explícitas: conta técnica (exceção técnica ou concessão `tecnica`) e a última
--   Administradora com entrada válida (inclusive a própria) não são revogáveis. Uma trava
--   consultiva serializa revogações e reativações, para que duas Administradoras não se revoguem
--   ao mesmo tempo deixando o sistema sem nenhuma.
--
-- Não redefine `api.acesso_gerenciado_privado` nem `identidade.contexto_acesso_vigente` (outras
-- frentes os alteram por troca de trecho): o estado `revogado` já fica fora dos dois, que exigem
-- `ativo`/`aguardando_*`. Auditoria em `auditoria.evento` com o motivo cifrado (AAD do evento).
-- Rollback: supabase/drafts/20261212500000_revogar_conta_gerenciada_rollback.sql.

create temporary table revogacao_privilegios on commit drop as
 select current_user::text migrador,
  pg_has_role(current_user,'ffcmapp_acessos_owner','SET') tinha_set,
  has_schema_privilege('ffcmapp_acessos_owner','api','CREATE') tinha_api,
  has_schema_privilege('ffcmapp_acessos_owner','identidade','CREATE') tinha_identidade;
do $$ declare p record; begin
 select * into p from revogacao_privilegios;
 if not p.tinha_set then
  if exists(select 1 from pg_auth_members where roleid='ffcmapp_acessos_owner'::regrole and member=current_user::regrole and grantor=current_user::regrole) then raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET'; end if;
  execute format('grant ffcmapp_acessos_owner to %I with inherit false,set true granted by %I',p.migrador,p.migrador);
 end if;
 if not p.tinha_api then grant create on schema api to ffcmapp_acessos_owner; end if;
 if not p.tinha_identidade then grant create on schema identidade to ffcmapp_acessos_owner; end if;
end $$;

-- Estado ------------------------------------------------------------------------------------
alter table identidade.acesso_gerenciado drop constraint acesso_gerenciado_estado_check;
alter table identidade.acesso_gerenciado add constraint acesso_gerenciado_estado_check
 check (estado in ('reservado','aguardando_confirmacao_email','aguardando_google','ativo','conflito','falha_confirmada','revogado'));
-- Só conta com usuário pode estar revogada.
alter table identidade.acesso_gerenciado add constraint acesso_gerenciado_revogado_usuario_chk
 check (estado <> 'revogado' or usuario_id is not null);

create table identidade.revogacao_acesso_gerenciado (
 id uuid primary key,
 operacao_id uuid not null references identidade.acesso_gerenciado(operacao_id),
 acao text not null check (acao in ('revogacao','reativacao')),
 estado_anterior text not null check (estado_anterior in ('ativo','aguardando_confirmacao_email','revogado')),
 estado_novo text not null check (estado_novo in ('ativo','aguardando_confirmacao_email','revogado')),
 ator_usuario_id uuid not null references public.usuario(id),
 registrada_em timestamptz not null default clock_timestamp(),
 request_id uuid not null,
 motivo_cifrado jsonb not null,
 sessoes_aplicacao integer not null default 0 check (sessoes_aplicacao >= 0),
 sessoes_auth integer not null default 0 check (sessoes_auth >= 0),
 constraint revogacao_acesso_transicao_chk check (
  (acao = 'revogacao' and estado_novo = 'revogado' and estado_anterior in ('ativo','aguardando_confirmacao_email'))
  or (acao = 'reativacao' and estado_anterior = 'revogado' and estado_novo in ('ativo','aguardando_confirmacao_email')
      and sessoes_aplicacao = 0 and sessoes_auth = 0)),
 constraint revogacao_acesso_motivo_chk check ((
  jsonb_typeof(motivo_cifrado) = 'object'
  and motivo_cifrado - array['formato','key_id','nonce','ciphertext','tag'] = '{}'::jsonb
  and motivo_cifrado -> 'formato' = '1'::jsonb
  and length(coalesce(motivo_cifrado ->> 'key_id','')) between 1 and 128
  and coalesce(motivo_cifrado ->> 'nonce','') ~ '^[A-Za-z0-9_-]{16}$'
  and coalesce(motivo_cifrado ->> 'tag','') ~ '^[A-Za-z0-9_-]{22}$'
  and length(coalesce(motivo_cifrado ->> 'ciphertext','')) between 1 and 32768
  and coalesce(motivo_cifrado ->> 'ciphertext','') ~ '^[A-Za-z0-9_-]+$') is true)
);
create index revogacao_acesso_operacao_idx on identidade.revogacao_acesso_gerenciado(operacao_id, registrada_em desc);
alter table identidade.revogacao_acesso_gerenciado enable row level security;
alter table identidade.revogacao_acesso_gerenciado force row level security;
revoke all on identidade.revogacao_acesso_gerenciado from public,anon,authenticated,service_role;
grant select, insert on identidade.revogacao_acesso_gerenciado to ffcmapp_acessos_owner;
create policy revogacao_acesso_owner_select on identidade.revogacao_acesso_gerenciado
 for select to ffcmapp_acessos_owner using (true);
-- Histórico só de inserção, sempre do próprio ator e coerente com o estado já gravado no acesso.
create policy revogacao_acesso_owner_insert on identidade.revogacao_acesso_gerenciado
 for insert to ffcmapp_acessos_owner with check (
  ator_usuario_id = (select auth_privado.uid())
  and exists (select 1 from identidade.acesso_gerenciado g
   where g.operacao_id = revogacao_acesso_gerenciado.operacao_id and g.estado = revogacao_acesso_gerenciado.estado_novo));

-- Privilégios do owner (mínimos, cada um amarrado ao estado do acesso) -----------------------
-- public.usuario: `ativo` acompanha o estado da conta gerenciada, nunca outro valor.
grant update(ativo, versao, atualizado_em) on public.usuario to ffcmapp_acessos_owner;
create policy acessos_usuario_revogacao on public.usuario for update to ffcmapp_acessos_owner
 using (exists (select 1 from identidade.acesso_gerenciado g where g.usuario_id = usuario.id
  and g.estado in ('ativo','aguardando_confirmacao_email','revogado')))
 with check (exists (select 1 from identidade.acesso_gerenciado g where g.usuario_id = usuario.id
  and ((g.estado = 'revogado' and not usuario.ativo)
   or (g.estado in ('ativo','aguardando_confirmacao_email') and usuario.ativo))));
-- identidade.sessao: só encerrar sessões de conta já revogada.
grant update(encerrada_em) on identidade.sessao to ffcmapp_acessos_owner;
create policy acessos_sessao_revogada_select on identidade.sessao for select to ffcmapp_acessos_owner
 using (exists (select 1 from identidade.acesso_gerenciado g where g.usuario_id = sessao.usuario_id and g.estado = 'revogado'));
create policy acessos_sessao_revogada_encerrar on identidade.sessao for update to ffcmapp_acessos_owner
 using (encerrada_em is null and exists (select 1 from identidade.acesso_gerenciado g where g.usuario_id = sessao.usuario_id and g.estado = 'revogado'))
 with check (encerrada_em is not null and exists (select 1 from identidade.acesso_gerenciado g where g.usuario_id = sessao.usuario_id and g.estado = 'revogado'));
-- Conta técnica: leitura só do identificador, para recusar.
grant select(usuario_id) on identidade.excecao_tecnica to ffcmapp_acessos_owner;
create policy acessos_excecao_tecnica on identidade.excecao_tecnica for select to ffcmapp_acessos_owner using (true);
-- Auditoria: as duas ações novas, com motivo cifrado.
grant insert(motivo_cifrado) on auditoria.evento to ffcmapp_acessos_owner;
create policy acessos_revogacao_auditoria on auditoria.evento for insert to ffcmapp_acessos_owner
 with check (tipo_objeto = 'acesso_gerenciado'
  and acao in ('api.revogar_acesso_gerenciado','api.reativar_acesso_gerenciado','api.consultar_revogacoes_acesso')
  and resultado in ('permitido','negado'));

-- Estado da conta para a ponte Auth (sem expor nada além do estado) --------------------------
create function identidade.estado_conta_gerenciada(p_usuario uuid) returns text
language sql stable security definer set search_path = '' set row_security = on as $$
 select g.estado from identidade.acesso_gerenciado g where g.usuario_id = p_usuario
$$;
alter function identidade.estado_conta_gerenciada(uuid) owner to ffcmapp_acessos_owner;
set role ffcmapp_acessos_owner;
revoke all on function identidade.estado_conta_gerenciada(uuid) from public,anon,authenticated,service_role;
reset role;

-- Ponte Auth: aplica no GoTrue o estado JÁ gravado; nunca decide sozinha.
-- plpgsql de propósito: colunas do GoTrue (banned_until, refresh_tokens) não são exigidas na
-- criação, só na execução, e o ensaio sobre o esquema de produção usa stand-ins mínimos.
create function auth_privado.aplicar_estado_conta_gerenciada(p_usuario uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare estado text := identidade.estado_conta_gerenciada(p_usuario); n integer := 0;
begin
 if p_usuario is null or estado is null then raise exception using errcode = '55000', message = 'CONTA_NAO_GERENCIADA'; end if;
 if estado = 'revogado' then
  update auth.users set banned_until = clock_timestamp() + interval '100 years' where id = p_usuario;
  delete from auth.refresh_tokens where user_id = p_usuario::text;
  -- Links de recuperação/confirmação pendentes também deixam de valer.
  if to_regclass('auth.one_time_tokens') is not null then
   execute 'delete from auth.one_time_tokens where user_id = $1' using p_usuario;
  end if;
  delete from auth.sessions where user_id = p_usuario;
  get diagnostics n = row_count;
 elsif estado in ('ativo','aguardando_confirmacao_email') then
  update auth.users set banned_until = null where id = p_usuario;
 else
  raise exception using errcode = '55000', message = 'ESTADO_SEM_PONTE_AUTH';
 end if;
 return n;
end $$;
revoke all on function auth_privado.aplicar_estado_conta_gerenciada(uuid) from public,anon,authenticated,service_role;
-- Mesmo dono da ponte Auth existente; ele executa a leitura do estado (a membership do migrador no
-- owner de acessos é `inherit false`, então o grant é explícito e feito pelo próprio dono).
do $$ declare dono text; migrador text := current_user; begin
 select pg_get_userbyid(proowner) into strict dono from pg_proc where oid = 'auth_privado.identidades()'::regprocedure;
 execute format('alter function auth_privado.aplicar_estado_conta_gerenciada(uuid) owner to %I', dono);
 perform set_config('role', 'ffcmapp_acessos_owner', true);
 execute format('grant execute on function identidade.estado_conta_gerenciada(uuid) to %I', dono);
 perform set_config('role', migrador, true);
end $$;
grant execute on function auth_privado.aplicar_estado_conta_gerenciada(uuid) to ffcmapp_acessos_owner;

-- RPC ---------------------------------------------------------------------------------------
create function api.revogacao_acesso_gerenciado_privado(p_transporte jsonb) returns jsonb
language plpgsql security definer set search_path = '' set row_security = on as $$
#variable_conflict use_variable
declare
 e jsonb := p_transporte -> 'entrada'; a jsonb := e -> 'atestado'; ator uuid := auth_privado.uid();
 sid uuid; req uuid; op uuid; ev uuid; ctx jsonb; acao text; inicio timestamptz; fim timestamptz;
 g identidade.acesso_gerenciado; anterior text; novo text; resposta jsonb; repeticao boolean := false;
 auditada text; permitido boolean := false; n_app integer := 0; n_auth integer := 0; ids uuid[]; motivo_evento jsonb;
 r record;
begin
 begin
  if jsonb_typeof(p_transporte) is distinct from 'object'
   or p_transporte - array['entrada','entrada_canonica','dados_canonicos'] <> '{}'::jsonb
   or jsonb_typeof(e) is distinct from 'object'
   or e - array['request_id','atestado','operacao_id','evento_id','motivo_cifrado','motivo_evento_cifrado','operacao_ids'] <> '{}'::jsonb then
   raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA';
  end if;
  sid := (auth_privado.jwt() ->> 'session_id')::uuid; req := (e ->> 'request_id')::uuid;
  op := (e ->> 'operacao_id')::uuid; ev := (e ->> 'evento_id')::uuid;
  inicio := (a ->> 'emitido_em')::timestamptz; fim := (a ->> 'expira_em')::timestamptz; acao := a ->> 'operacao';
  if ator is null or sid is null or req is null or inicio is null or fim is null or acao is null
   or acao not in ('api.revogar_acesso_gerenciado','api.reativar_acesso_gerenciado','api.consultar_revogacoes_acesso')
   or a ->> 'usuario_id' is distinct from ator::text or a ->> 'session_id' is distinct from sid::text
   or a ->> 'request_id' is distinct from req::text
   or inicio > clock_timestamp() or fim <= clock_timestamp() or fim <= inicio or fim - inicio > interval '30 seconds'
   or identidade.verificar_assinatura_atestado(p_transporte ->> 'entrada_canonica', p_transporte ->> 'dados_canonicos', e - 'atestado', a - 'mac', a ->> 'mac') is distinct from true then
   raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
  end if;
  auditada := acao;
  -- Revogação/reativação: a trava vem ANTES de qualquer leitura com lock de linha (a do contexto
  -- inclusive), para que duas mutações simultâneas se enfileirem aqui e não se travem mutuamente.
  if acao <> 'api.consultar_revogacoes_acesso' then
   perform pg_advisory_xact_lock(hashtextextended('ffcmapp.revogacao_acesso_gerenciado', 0));
  end if;
  -- Somente a Administradora vigente. CM, profissional, família e técnica: sem_permissao.
  ctx := identidade.contexto_acesso_vigente(false);
  if ctx ->> 'perfil' is distinct from 'administrador' or ctx ->> 'usuario_id' is distinct from ator::text
   or not exists (select 1 from identidade.configuracao_sistema where chave = 'ffcm.acessos.ativo' and valor = 'true'::jsonb) then
   raise exception using errcode = '42501', message = 'SEM_PERMISSAO';
  end if;

  if acao = 'api.consultar_revogacoes_acesso' then
   if e - array['request_id','atestado','operacao_ids'] <> '{}'::jsonb or jsonb_typeof(e -> 'operacao_ids') is distinct from 'array'
    or jsonb_array_length(e -> 'operacao_ids') not between 1 and 50 then
    raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA';
   end if;
   select array_agg(distinct x::uuid) into ids from jsonb_array_elements_text(e -> 'operacao_ids') x;
   -- A revogação vigente de cada conta revogada pedida (a mais recente do histórico).
   select coalesce(jsonb_agg(jsonb_build_object('operacao_id', h.operacao_id, 'evento_id', h.id,
     'revogado_em', h.registrada_em, 'revogado_por_usuario_id', h.ator_usuario_id, 'motivo_cifrado', h.motivo_cifrado)
     order by h.operacao_id), '[]'::jsonb) into resposta
    from identidade.acesso_gerenciado g2
    cross join lateral (select * from identidade.revogacao_acesso_gerenciado h0 where h0.operacao_id = g2.operacao_id
      order by h0.registrada_em desc, h0.id limit 1) h
    where g2.operacao_id = any(ids) and g2.estado = 'revogado' and h.acao = 'revogacao';
   resposta := jsonb_build_object('itens', resposta);
  else
   if op is null or ev is null or e - array['request_id','atestado','operacao_id','evento_id','motivo_cifrado','motivo_evento_cifrado'] <> '{}'::jsonb
    or jsonb_typeof(e -> 'motivo_cifrado') is distinct from 'object' or jsonb_typeof(e -> 'motivo_evento_cifrado') is distinct from 'object' then
    raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA';
   end if;
   motivo_evento := e -> 'motivo_evento_cifrado';
   -- A contagem de Administradoras restantes e a autorização acima já correram sob a trava:
   -- uma Administradora revogada enquanto esperava é recusada pelo contexto.
   select * into g from identidade.acesso_gerenciado where operacao_id = op for update;
   if not found then raise exception using errcode = 'PZ023', message = 'nao_encontrado'; end if;
   if acao = 'api.revogar_acesso_gerenciado' then
    if g.estado = 'revogado' then
     repeticao := true;
    else
     if g.usuario_id is null or g.estado not in ('ativo','aguardando_confirmacao_email') then
      raise exception using errcode = 'PZ023', message = 'conflito';
     end if;
     -- Conta técnica protegida, mesmo que um dia apareça como gerenciada.
     if exists (select 1 from identidade.excecao_tecnica t where t.usuario_id = g.usuario_id)
      or exists (select 1 from identidade.concessao_equipe c where c.usuario_id = g.usuario_id and c.metodo = 'tecnica') then
      raise exception using errcode = 'PZ023', message = 'conta_protegida';
     end if;
     -- Nunca a última Administradora com entrada válida (inclusive a própria).
     if g.funcao = 'administrador' and not exists (
      select 1 from public.usuario u
       join identidade.concessao_equipe c on c.usuario_id = u.id and c.estado = 'vinculada'
        and c.perfil = 'administrador' and c.metodo in ('google_workspace','interno')
       left join identidade.acesso_gerenciado o on o.usuario_id = u.id
       where u.id <> g.usuario_id and u.perfil = 'administrador' and u.ativo
        and not exists (select 1 from identidade.excecao_tecnica t where t.usuario_id = u.id)
        and (o.operacao_id is null or o.estado = 'ativo')) then
      raise exception using errcode = 'PZ023', message = 'ultima_administradora';
     end if;
     anterior := g.estado;
     update identidade.acesso_gerenciado set estado = 'revogado' where operacao_id = op returning * into g;
     update public.usuario set ativo = false, versao = versao + 1, atualizado_em = clock_timestamp()
      where id = g.usuario_id and ativo;
     if not found then raise exception using errcode = 'PZ023', message = 'conflito'; end if;
     update identidade.sessao set encerrada_em = clock_timestamp()
      where usuario_id = g.usuario_id and encerrada_em is null;
     get diagnostics n_app = row_count;
     n_auth := auth_privado.aplicar_estado_conta_gerenciada(g.usuario_id);
     insert into identidade.revogacao_acesso_gerenciado(id, operacao_id, acao, estado_anterior, estado_novo, ator_usuario_id, request_id, motivo_cifrado, sessoes_aplicacao, sessoes_auth)
      values (ev, op, 'revogacao', anterior, 'revogado', ator, req, e -> 'motivo_cifrado', n_app, n_auth);
    end if;
   else
    if g.estado in ('ativo','aguardando_confirmacao_email') then
     repeticao := true;
    elsif g.estado <> 'revogado' then
     raise exception using errcode = 'PZ023', message = 'conflito';
    else
     select h.estado_anterior into novo from identidade.revogacao_acesso_gerenciado h
      where h.operacao_id = op and h.acao = 'revogacao' order by h.registrada_em desc, h.id limit 1;
     if novo is null then raise exception using errcode = 'PZ023', message = 'conflito'; end if;
     update identidade.acesso_gerenciado set estado = novo where operacao_id = op returning * into g;
     update public.usuario set ativo = true, versao = versao + 1, atualizado_em = clock_timestamp()
      where id = g.usuario_id and not ativo;
     if not found then raise exception using errcode = 'PZ023', message = 'conflito'; end if;
     perform auth_privado.aplicar_estado_conta_gerenciada(g.usuario_id);
     insert into identidade.revogacao_acesso_gerenciado(id, operacao_id, acao, estado_anterior, estado_novo, ator_usuario_id, request_id, motivo_cifrado)
      values (ev, op, 'reativacao', 'revogado', novo, ator, req, e -> 'motivo_cifrado');
    end if;
   end if;
   resposta := to_jsonb(g) - array['email_hmac','motivo_cifrado','subject_google','concessao_id','chave_idempotencia','digest_idempotencia','email_concessao_cifrado','motivo_concessao_cifrado'];
   resposta := resposta || jsonb_build_object('sessoes_encerradas', n_app + n_auth);
  end if;
  permitido := true;
 exception when insufficient_privilege then resposta := jsonb_build_object('codigo','sem_permissao');
  when invalid_text_representation or invalid_datetime_format or datetime_field_overflow or invalid_parameter_value
   or not_null_violation or check_violation then resposta := jsonb_build_object('codigo','entrada_invalida');
  when unique_violation then resposta := jsonb_build_object('codigo','conflito');
  when sqlstate 'PZ023' then resposta := jsonb_build_object('codigo', sqlerrm);
 end;
 -- Auditoria obrigatória, com o motivo cifrado só na mutação permitida (evento = id do histórico).
 if ator is not null then
  if exists (select 1 from public.usuario where id = ator) then
   insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id, motivo_cifrado)
    values (case when permitido and not repeticao and acao <> 'api.consultar_revogacoes_acesso' then ev else gen_random_uuid() end,
     ator, coalesce(auditada, 'api.revogar_acesso_gerenciado'), 'acesso_gerenciado', op,
     case when permitido then 'permitido' else 'negado' end, coalesce(req, gen_random_uuid()),
     case when permitido and not repeticao and acao <> 'api.consultar_revogacoes_acesso' then motivo_evento end);
   if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
  else
   insert into auditoria.evento(id, ator_auth_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (gen_random_uuid(), ator, coalesce(auditada, 'api.revogar_acesso_gerenciado'), 'acesso_gerenciado', op, 'negado', coalesce(req, gen_random_uuid()));
   if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
  end if;
 end if;
 if permitido then return jsonb_build_object('ok', true, 'repeticao', repeticao, 'dados', resposta, 'request_id', req); end if;
 return jsonb_build_object('ok', false, 'erro', resposta, 'request_id', req);
end $$;
alter function api.revogacao_acesso_gerenciado_privado(jsonb) owner to ffcmapp_acessos_owner;
set role ffcmapp_acessos_owner;
revoke all on function api.revogacao_acesso_gerenciado_privado(jsonb) from public,anon,authenticated,service_role;
grant execute on function api.revogacao_acesso_gerenciado_privado(jsonb) to authenticated;
reset role;

do $$ declare p record; begin
 select * into p from revogacao_privilegios;
 if not p.tinha_api then revoke create on schema api from ffcmapp_acessos_owner; end if;
 if not p.tinha_identidade then revoke create on schema identidade from ffcmapp_acessos_owner; end if;
 if not p.tinha_set then execute format('revoke ffcmapp_acessos_owner from %I granted by %I', p.migrador, p.migrador); end if;
end $$;
commit;
