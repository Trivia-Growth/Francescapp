\set ON_ERROR_STOP on
-- Prova local da consulta de sessão por pedido (Orca 17, PR C). Auth e Vault fictícios.
-- Reutiliza as contas da fixture de acessos gerenciados (4 funções x 2 métodos), o
-- administrador Google legado e acrescenta uma conta técnica.
\ir acessos_gerenciados_local.sql
\ir ../migrations/20261203100000_consulta_sessao_por_pedido.sql

-- Conta técnica fictícia, admitida como no fluxo real.
insert into auth.users(id) values ('10000000-0000-4000-8000-0000000000a0');
insert into auth.sessions values ('20000000-0000-4000-8000-0000000000a0','10000000-0000-4000-8000-0000000000a0',null);
insert into public.usuario(id,perfil) values ('10000000-0000-4000-8000-0000000000a0','administrador');
insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,motivo_cifrado,vinculada_em)
values ('30000000-0000-4000-8000-0000000000a0',public.acessos_envelope_fixture(),'hmac-ficticio-tecnico-pedido',
  'administrador','tecnica','vinculada','10000000-0000-4000-8000-0000000000a0',public.acessos_envelope_fixture(),clock_timestamp());
insert into identidade.excecao_tecnica(usuario_id,concessao_id,motivo_cifrado)
values ('10000000-0000-4000-8000-0000000000a0','30000000-0000-4000-8000-0000000000a0',public.acessos_envelope_fixture());
do $$ begin
  perform public.acessos_claims_fixture('10000000-0000-4000-8000-0000000000a0','20000000-0000-4000-8000-0000000000a0','password');
  set local role authenticated;
  if api.admitir_sessao_nativa(gen_random_uuid()) is null then raise exception 'FIXTURE_TECNICA_NAO_ADMITIDA'; end if;
  reset role;
end $$;

create table pg_temp.contas_pedido(usuario_id uuid, sid uuid, amr text, rotulo text);
insert into pg_temp.contas_pedido values
  ('11000000-0000-4000-8000-000000000001','22000000-0000-4000-8000-000000000001','oauth','google-legado'),
  ('10000000-0000-4000-8000-0000000000a0','20000000-0000-4000-8000-0000000000a0','password','tecnica');
-- A fixture de acessos encerra as sessões das contas gerenciadas; cada uma ganha
-- sessão nova, admitida pelo fluxo real do seu método.
do $$ declare c record; sid uuid; amr text; r jsonb; begin
  for c in select * from acessos_contas_fixture loop
    sid := gen_random_uuid();
    amr := case when c.metodo = 'interno' then 'password' else 'oauth' end;
    insert into auth.sessions values (sid, c.usuario_id, null);
    perform public.acessos_claims_fixture(c.usuario_id, sid, amr);
    set local role authenticated;
    r := case when c.metodo = 'interno' then api.admitir_sessao_interna_nativa(gen_random_uuid())
      else api.admitir_sessao_nativa(gen_random_uuid()) end;
    reset role;
    if r is null then raise exception 'FIXTURE_GERENCIADA_NAO_ADMITIDA: % %', c.funcao, c.metodo; end if;
    insert into pg_temp.contas_pedido values (c.usuario_id, sid, amr, c.funcao||'-'||c.metodo);
  end loop;
end $$;

-- Uma chamada de cada RPC com a mesma credencial. Devolve as duas respostas e o
-- evento do pedido; falha se o pedido gravou zero ou mais de um evento.
create function pg_temp.comparar(conta pg_temp.contas_pedido, rota text default 'GET /api/pacientes')
returns jsonb language plpgsql as $$
declare req uuid := gen_random_uuid(); novo jsonb; antigo jsonb; ev record; n integer;
begin
  perform public.acessos_claims_fixture(conta.usuario_id, conta.sid, conta.amr);
  set local role authenticated;
  novo := api.consultar_sessao_pedido_nativa(req, rota);
  antigo := api.consultar_sessao_nativa(gen_random_uuid());
  reset role;
  select count(*) into n from auditoria.evento where request_id = req;
  if n <> 1 then raise exception 'EVENTOS_POR_PEDIDO: % (%)', n, conta.rotulo; end if;
  select * into ev from auditoria.evento where request_id = req;
  if ev.acao <> 'consultar_sessao_pedido' or ev.tipo_objeto <> 'sessao' or ev.rota is distinct from rota
    or ev.objeto_id is distinct from conta.sid
    or ev.resultado <> (case when novo is null then 'negado' else 'permitido' end)
    or ev.instante is null
    or (ev.ator_usuario_id is distinct from conta.usuario_id
      and not (ev.ator_usuario_id is null and ev.operador_restrito = 'sistema.auth_nativo'
        and not exists (select 1 from public.usuario u where u.id = conta.usuario_id)))
  then raise exception 'EVENTO_PEDIDO_INCORRETO: % %', conta.rotulo, row_to_json(ev); end if;
  return jsonb_build_object('novo', novo, 'antigo', antigo);
end $$;

-- 1. Positivos: todas as contas com concessão e sessão vigentes, mesma resposta da consulta antiga.
do $$ declare c pg_temp.contas_pedido; r jsonb; begin
  for c in select * from pg_temp.contas_pedido loop
    r := pg_temp.comparar(c);
    if r->>'novo' is null then raise exception 'POSITIVO_NEGADO: %', c.rotulo; end if;
    if r->'novo' is distinct from r->'antigo' then raise exception 'DIVERGE_DA_CONSULTA: % % %', c.rotulo, r->'novo', r->'antigo'; end if;
  end loop;
end $$;

-- 2. Sem trava exclusiva. pgrowlocks lê o modo de cada trava de linha da transação.
-- Google e técnica: nenhuma trava em concessão, sessão ou perfil (o perfil só recebe a
-- FOR KEY SHARE da FK de auditoria.evento, que não bloqueia leitores nem UPDATE comum).
-- Gerenciada: identidade.contexto_acesso_vigente(false), compartilhada com as RPCs, faz
-- FOR SHARE, que também não bloqueia leitores concorrentes. Nenhuma FOR UPDATE.
-- Controle: a consulta antiga faz FOR UPDATE na concessão e o teste a enxerga.
create extension if not exists pgrowlocks;
create function pg_temp.travas(conta pg_temp.contas_pedido) returns text[] language sql as $$
  select coalesce(array_agg(t.tabela || ':' || t.modo order by 1), '{}') from (
    select 'concessao' tabela, m modo from identidade.concessao_equipe x
      join pgrowlocks('identidade.concessao_equipe') l on l.locked_row = x.ctid, unnest(l.modes) m
      where x.usuario_id = conta.usuario_id
    union all select 'sessao', m from identidade.sessao x
      join pgrowlocks('identidade.sessao') l on l.locked_row = x.ctid, unnest(l.modes) m
      where x.session_id = conta.sid
    union all select 'usuario', m from public.usuario x
      join pgrowlocks('public.usuario') l on l.locked_row = x.ctid, unnest(l.modes) m
      where x.id = conta.usuario_id
    union all select 'acesso_gerenciado', m from identidade.acesso_gerenciado x
      join pgrowlocks('identidade.acesso_gerenciado') l on l.locked_row = x.ctid, unnest(l.modes) m
      where x.usuario_id = conta.usuario_id
  ) t
$$;
do $$ declare c pg_temp.contas_pedido; t text[]; begin
  select * into c from pg_temp.contas_pedido where rotulo = 'google-legado';
  perform public.acessos_claims_fixture(c.usuario_id, c.sid, c.amr);
  set local role authenticated;
  perform api.consultar_sessao_nativa(gen_random_uuid());
  reset role;
  t := pg_temp.travas(c);
  if not 'concessao:For Update' = any(t) then raise exception 'CONTROLE_SEM_TRAVA: %', t; end if;
end $$;
do $$ declare c pg_temp.contas_pedido; t text[]; gerenciada boolean; begin
  for c in select * from pg_temp.contas_pedido loop
    gerenciada := exists (select 1 from identidade.acesso_gerenciado g where g.usuario_id = c.usuario_id);
    perform public.acessos_claims_fixture(c.usuario_id, c.sid, c.amr);
    set local role authenticated;
    if api.consultar_sessao_pedido_nativa(gen_random_uuid(), 'GET /api/sessao') is null then
      raise exception 'SEM_TRAVA_NEGOU: %', c.rotulo; end if;
    reset role;
    t := pg_temp.travas(c);
    if exists (select 1 from unnest(t) m where m not like '%:For Key Share' and m not like '%:For Share')
      or (not gerenciada and exists (select 1 from unnest(t) m where m <> 'usuario:For Key Share'))
    then raise exception 'TRAVA_INDEVIDA: % %', c.rotulo, t; end if;
  end loop;
end $$;

-- 3. Negativos. Cada caso altera o estado numa transação e volta ao fim (rollback por exceção).
create function pg_temp.negar(conta pg_temp.contas_pedido, motivo text) returns void language plpgsql as $$
declare r jsonb;
begin
  r := pg_temp.comparar(conta);
  if r->>'novo' is not null then raise exception 'NEGATIVO_PERMITIDO: % %', motivo, conta.rotulo; end if;
  if r->>'antigo' is not null then raise exception 'CONTROLE_ANTIGO_PERMITIU: % %', motivo, conta.rotulo; end if;
  raise exception using errcode = 'P0001', message = 'DESFAZER';
end $$;
create function pg_temp.negar_sem_desfazer(conta pg_temp.contas_pedido) returns void language plpgsql as $$
declare r jsonb;
begin
  r := pg_temp.comparar(conta);
  if r->>'novo' is not null then raise exception 'NEGATIVO_PERMITIDO: %', conta.rotulo; end if;
  if r->>'antigo' is not null then raise exception 'CONTROLE_ANTIGO_PERMITIU: %', conta.rotulo; end if;
end $$;
create function pg_temp.caso(conta pg_temp.contas_pedido, motivo text, preparo text) returns void language plpgsql as $$
begin
  begin
    execute preparo;
    perform pg_temp.negar(conta, motivo);
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'DESFAZER' then raise; end if;
  end;
end $$;
do $$ declare c pg_temp.contas_pedido; outro pg_temp.contas_pedido; begin
  for c in select * from pg_temp.contas_pedido loop
    perform pg_temp.caso(c, 'sessao_encerrada', format(
      'update identidade.sessao set encerrada_em = clock_timestamp() where session_id = %L', c.sid));
    perform pg_temp.caso(c, 'sessao_revogada', format(
      'update identidade.sessao set revogada_em = clock_timestamp(),
         revogada_por_usuario_id = ''11000000-0000-4000-8000-000000000001'', motivo_revogacao_cifrado = public.acessos_envelope_fixture()
       where session_id = %L', c.sid));
    perform pg_temp.caso(c, 'sessao_auth_removida', format(
      'delete from auth.sessions where id = %L', c.sid));
    perform pg_temp.caso(c, 'sessao_auth_expirada', format(
      'update auth.sessions set not_after = clock_timestamp() - interval ''1 second'' where id = %L', c.sid));
    perform pg_temp.caso(c, 'usuario_inativo', format(
      'update public.usuario set ativo = false where id = %L', c.usuario_id));
    if c.rotulo not like 'familia-%' then
      perform pg_temp.caso(c, 'concessao_revogada', format(
        'update identidade.concessao_equipe set estado = ''revogada'', revogada_em = clock_timestamp(),
           revogada_por_usuario_id = ''11000000-0000-4000-8000-000000000001'', motivo_revogacao_cifrado = public.acessos_envelope_fixture()
         where usuario_id = %L and estado = ''vinculada''', c.usuario_id));
    end if;
    if exists (select 1 from identidade.acesso_gerenciado where usuario_id = c.usuario_id) then
      perform pg_temp.caso(c, 'acesso_gerenciado_desativado', format(
        'update identidade.acesso_gerenciado set estado = ''conflito'' where usuario_id = %L', c.usuario_id));
    end if;
    -- Credencial com o método trocado não herda a sessão.
    perform pg_temp.negar_sem_desfazer(row(c.usuario_id, c.sid, 'otp', c.rotulo||'-amr-otp')::pg_temp.contas_pedido);
    -- Outro usuário: JWT de um com o session_id de outro.
    select * into outro from pg_temp.contas_pedido where usuario_id <> c.usuario_id order by rotulo limit 1;
    perform pg_temp.negar_sem_desfazer(row(c.usuario_id, outro.sid, c.amr, c.rotulo||'-sessao-alheia')::pg_temp.contas_pedido);
  end loop;
end $$;

-- 3b. Condições copiadas à mão das funções-base (revisão independente): cada uma nega
-- nas duas consultas. Google legado e técnica.
do $$ declare g pg_temp.contas_pedido; t pg_temp.contas_pedido; begin
  select * into g from pg_temp.contas_pedido where rotulo = 'google-legado';
  select * into t from pg_temp.contas_pedido where rotulo = 'tecnica';
  perform pg_temp.caso(g, 'email_nao_verificado', format(
    'update auth.identities set identity_data = identity_data || ''{"email_verified":false}'' where user_id = %L', g.usuario_id));
  perform pg_temp.caso(g, 'hd_divergente', format(
    'update auth.identities set identity_data = jsonb_set(identity_data, ''{custom_claims,hd}'', ''"outro.test"'') where user_id = %L', g.usuario_id));
  perform pg_temp.caso(g, 'sub_divergente', format(
    'update auth.identities set identity_data = identity_data || ''{"sub":"outro-sub"}'' where user_id = %L', g.usuario_id));
  perform pg_temp.caso(g, 'duas_identidades_google', format(
    'insert into auth.identities select gen_random_uuid(), user_id, provider, provider_id, identity_data from auth.identities where user_id = %L and provider = ''google''', g.usuario_id));
  perform pg_temp.caso(g, 'perfil_diverge_da_concessao', format(
    'update public.usuario set perfil = ''profissional'' where id = %L', g.usuario_id));
  perform pg_temp.caso(g, 'sessao_com_outro_metodo', format(
    'update identidade.sessao set metodo = ''interno'' where session_id = %L', g.sid));
  perform pg_temp.caso(t, 'excecao_tecnica_removida', format(
    'delete from identidade.excecao_tecnica where usuario_id = %L', t.usuario_id));
  perform pg_temp.caso(t, 'perfil_diverge_da_concessao', format(
    'update public.usuario set perfil = ''profissional'' where id = %L', t.usuario_id));
  perform pg_temp.caso(t, 'sessao_de_outra_concessao', format(
    'update identidade.sessao set concessao_id = ''33000000-0000-4000-8000-000000000001'' where session_id = %L', t.sid));
end $$;
-- Configuração Google não confirmada: as duas consultas falham (exceção), sem permitir.
do $$ declare novo text; antigo text; begin
  update identidade.configuracao_auth_nativo set google_unico_oauth_confirmado = false;
  perform public.acessos_claims_fixture('11000000-0000-4000-8000-000000000001','22000000-0000-4000-8000-000000000001','oauth');
  set local role authenticated;
  begin perform api.consultar_sessao_pedido_nativa(gen_random_uuid(), 'GET /api/sessao'); novo := 'passou';
  exception when sqlstate '55000' then novo := sqlerrm; end;
  begin perform api.consultar_sessao_nativa(gen_random_uuid()); antigo := 'passou';
  exception when sqlstate '55000' then antigo := sqlerrm; end;
  reset role;
  if novo <> 'CONFIGURACAO_AUTH_INDISPONIVEL' or antigo <> novo then
    raise exception 'CONFIGURACAO_NAO_CONFIRMADA: novo=% antigo=%', novo, antigo; end if;
  raise exception using errcode = 'P0001', message = 'DESFAZER';
exception when sqlstate 'P0001' then if sqlerrm <> 'DESFAZER' then raise; end if;
end $$;

-- 4. Sem credencial e com credencial de usuário sem conta de negócio: negado e auditado.
do $$ declare req uuid := gen_random_uuid(); r jsonb; begin
  perform set_config('request.jwt.claims', '{}', true);
  set local role authenticated;
  r := api.consultar_sessao_pedido_nativa(req, 'GET /api/sessao');
  reset role;
  if r is not null then raise exception 'SEM_CREDENCIAL_PERMITIDO'; end if;
  if not exists (select 1 from auditoria.evento where request_id = req and resultado = 'negado'
    and ator_usuario_id is null and operador_restrito = 'sistema.auth_nativo' and rota = 'GET /api/sessao')
  then raise exception 'SEM_CREDENCIAL_SEM_EVENTO'; end if;
end $$;

-- 5. Entrada: rota fora do padrão e request_id ausente falham antes de consultar ou gravar.
do $$ declare rota text; antes bigint; begin
  perform public.acessos_claims_fixture('11000000-0000-4000-8000-000000000001','22000000-0000-4000-8000-000000000001','oauth');
  select count(*) into antes from auditoria.evento;
  foreach rota in array array['GET /api/pacientes?busca=Maria', 'GET /rest/v1/x', 'get /api/sessao',
    'GET /api/a b', 'GET /api/'||repeat('a',81), '', 'TRACE /api/sessao', 'GET /api/x@y.z'] loop
    begin
      set local role authenticated;
      perform api.consultar_sessao_pedido_nativa(gen_random_uuid(), rota);
      raise exception 'ROTA_ACEITA: %', rota;
    exception when sqlstate '22023' then reset role;
    end;
  end loop;
  begin
    set local role authenticated;
    perform api.consultar_sessao_pedido_nativa(gen_random_uuid(), null);
    raise exception 'ROTA_NULA_ACEITA';
  exception when sqlstate '22023' then reset role;
  end;
  begin
    set local role authenticated;
    perform api.consultar_sessao_pedido_nativa(null, 'GET /api/sessao');
    raise exception 'REQUEST_ID_NULO_ACEITO';
  exception when sqlstate '22004' then reset role;
  end;
  if (select count(*) from auditoria.evento) <> antes then raise exception 'ENTRADA_INVALIDA_GRAVOU'; end if;
  -- A coluna recusa rota fora do padrão mesmo em escrita direta privilegiada.
  begin
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, resultado, request_id, rota)
    values (gen_random_uuid(), '11000000-0000-4000-8000-000000000001', 'x', 'sessao', 'negado', gen_random_uuid(), 'GET /api/x?y=1');
    raise exception 'COLUNA_ACEITOU_QUERY';
  exception when check_violation then null;
  end;
end $$;

-- 6. Privilégios: só authenticated executa a porta; as funções de leitura ficam internas.
do $$ begin
  if not has_function_privilege('authenticated', 'api.consultar_sessao_pedido_nativa(uuid,text,boolean)', 'EXECUTE')
    or has_function_privilege('anon', 'api.consultar_sessao_pedido_nativa(uuid,text,boolean)', 'EXECUTE')
    or has_function_privilege('service_role', 'api.consultar_sessao_pedido_nativa(uuid,text,boolean)', 'EXECUTE')
    or has_function_privilege('authenticated', 'identidade.sessao_nativa_leitura()', 'EXECUTE')
    or has_function_privilege('authenticated', 'identidade.sessao_tecnica_nativa_leitura()', 'EXECUTE')
    or has_function_privilege('anon', 'identidade.sessao_nativa_leitura()', 'EXECUTE')
    or has_function_privilege('service_role', 'identidade.sessao_tecnica_nativa_leitura()', 'EXECUTE')
    or has_function_privilege('authenticated', 'identidade.sessao_familiar_nativa_leitura()', 'EXECUTE')
    or has_function_privilege('anon', 'identidade.sessao_familiar_nativa_leitura()', 'EXECUTE')
    or has_function_privilege('service_role', 'identidade.sessao_familiar_nativa_leitura()', 'EXECUTE')
  then raise exception 'ACL_INESPERADA'; end if;
  if pg_get_userbyid((select proowner from pg_proc where oid = 'api.consultar_sessao_pedido_nativa(uuid,text,boolean)'::regprocedure))
    <> 'ffcmapp_auth_nativo_owner' then raise exception 'DONO_INESPERADO'; end if;
  if pg_has_role(current_user, 'ffcmapp_auth_nativo_owner', 'MEMBER')
    and exists (select 1 from pg_auth_members m where m.roleid = 'ffcmapp_auth_nativo_owner'::regrole
      and m.member = current_user::regrole and m.grantor = current_user::regrole)
  then raise exception 'MEMBERSHIP_TEMPORARIA_PERSISTIU'; end if;
end $$;
set role anon;
do $$ begin
  perform api.consultar_sessao_pedido_nativa(gen_random_uuid(), 'GET /api/sessao');
  raise exception 'ANON_EXECUTOU';
exception when insufficient_privilege then null;
end $$;
reset role;
set role authenticated;
do $$ begin
  perform identidade.sessao_nativa_leitura();
  raise exception 'LEITURA_INTERNA_EXPOSTA';
exception when insufficient_privilege then null;
end $$;
reset role;

-- 7. Consulta antiga intacta: as RPCs *_privado seguem com trava e o evento por chamada.
do $$ declare req uuid := gen_random_uuid(); begin
  perform public.acessos_claims_fixture('11000000-0000-4000-8000-000000000001','22000000-0000-4000-8000-000000000001','oauth');
  set local role authenticated;
  if api.consultar_sessao_nativa(req) is null then raise exception 'CONSULTA_ANTIGA_NEGOU'; end if;
  reset role;
  if not exists (select 1 from auditoria.evento where request_id = req and acao = 'consultar_sessao_nativa' and rota is null)
  then raise exception 'CONSULTA_ANTIGA_MUDOU'; end if;
end $$;

-- A sessão familiar dedicada só entra nas rotas que a aceitam e gera um evento
-- da decisão final da sessão, com autoria e rota, inclusive após revogação.
do $$
declare
  familia uuid := gen_random_uuid();
  sid uuid := gen_random_uuid();
  req uuid;
  r jsonb;
  permitir boolean;
  v_rota constant text := 'GET /api/familiar/pacientes';
  admin constant uuid := '11000000-0000-4000-8000-000000000001';
begin
  insert into auth.users(id) values (familia);
  insert into auth.sessions values (sid, familia, null);
  insert into public.usuario(id, perfil) values (familia, 'familia');
  insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
  values (gen_random_uuid(),'44000000-0000-4000-8000-000000000001',familia,admin,public.acessos_envelope_fixture());
  perform public.acessos_claims_fixture(familia, sid, 'password');
  set local role authenticated;
  if api.admitir_sessao_familiar_nativa(gen_random_uuid()) is null then
    raise exception 'FIXTURE_FAMILIAR_NAO_ADMITIDA';
  end if;
  reset role;
  foreach permitir in array array[false, true] loop
    req := gen_random_uuid();
    set local role authenticated;
    r := api.consultar_sessao_pedido_nativa(req, v_rota, permitir);
    reset role;
    if (r is not null) <> permitir or (permitir and r#>>'{usuario,perfil}' is distinct from 'familia')
      or (select count(*) from auditoria.evento where request_id = req) <> 1
      or not exists (select 1 from auditoria.evento e where e.request_id = req
        and e.ator_usuario_id = familia and e.rota = v_rota
        and e.resultado = case when permitir then 'permitido' else 'negado' end)
    then raise exception 'SESSAO_FAMILIAR_FORA_DO_CONTRATO'; end if;
  end loop;
  update cadastro.acesso_paciente set revogada_em = clock_timestamp(),
    revogado_por_usuario_id = admin, motivo_revogacao_cifrado = public.acessos_envelope_fixture()
    where usuario_id = familia;
  req := gen_random_uuid();
  set local role authenticated;
  r := api.consultar_sessao_pedido_nativa(req, v_rota, true);
  reset role;
  if r is not null or (select count(*) from auditoria.evento where request_id = req) <> 1
    or not exists (select 1 from auditoria.evento e where e.request_id = req
      and e.ator_usuario_id = familia and e.rota = v_rota and e.resultado = 'negado')
  then raise exception 'VINCULO_FAMILIAR_REVOGADO_ACEITO'; end if;
end $$;

-- Uma conta gerenciada reservada já existe no Auth, mas ainda não tem perfil.
do $$
declare
  ator uuid := gen_random_uuid();
  sid uuid := gen_random_uuid();
  req uuid := gen_random_uuid();
  envelope jsonb := public.acessos_envelope_fixture();
begin
  insert into auth.users(id) values (ator);
  insert into auth.sessions values (sid, ator, null);
  insert into identidade.acesso_gerenciado(operacao_id,usuario_id,nome_cifrado,email_cifrado,motivo_cifrado,
    email_hmac,funcao,metodo,estado,criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
  values (gen_random_uuid(),ator,envelope,envelope,envelope,'hmac-reserva-pedido','profissional','interno',
    'reservado','11000000-0000-4000-8000-000000000001','reserva-pedido','digest-pedido');
  perform public.acessos_claims_fixture(ator, sid, 'password');
  set local role authenticated;
  if api.consultar_sessao_pedido_nativa(req, 'GET /api/sessao') is not null then
    raise exception 'RESERVA_GERENCIADA_AUTORIZADA';
  end if;
  reset role;
  if (select count(*) from auditoria.evento where request_id = req) <> 1
    or not exists (select 1 from auditoria.evento where request_id = req and ator_auth_id = ator
      and ator_usuario_id is null and operador_restrito is null and resultado = 'negado')
  then raise exception 'RESERVA_GERENCIADA_SEM_AUTORIA'; end if;
end $$;

select 'consulta_sessao_por_pedido: ok' as resultado;
