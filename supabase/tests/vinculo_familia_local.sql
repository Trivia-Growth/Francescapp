-- Orca 27 · Acesso da família pela equipe (api.vinculo_familia) e conta interna confirmada.
-- Prova: Administradora e CM responsável vinculam uma conta Família ATIVA pelo HMAC do e-mail,
-- listam e revogam; CM de outro caso, profissional comum, a própria família, ex-responsável,
-- atestado ausente, conta não confirmada, e-mail de profissional e id de vínculo profissional
-- são recusados sem efeito e com a recusa auditada. Também: conta interna criada já com o
-- e-mail confirmado no Auth continua sem entrar por senha antes do código. Dados fictícios.
\set ON_ERROR_STOP on
\ir acessos_gerenciados_local.sql
\ir ../migrations/20261126100000_substituicao_case_manager.sql
\ir ../migrations/20261126200000_financeiro_concessao.sql
\ir ../migrations/20261203100000_consulta_sessao_por_pedido.sql
\ir ../migrations/20261208400000_meus_casos_gestao_caso.sql
-- A fixture de Auth não tem o instante de criação da sessão; o GoTrue real tem.
alter table auth.sessions add column if not exists created_at timestamptz not null default clock_timestamp();
\ir ../migrations/20261213900000_vinculo_familia_conta.sql
\ir ../migrations/20261213900100_barreira_sessao_pre_codigo.sql

-- A cadeia mínima antecede a prova de aceite e usa uma réplica reduzida do Auth.
alter table identidade.convite_familiar add column if not exists prova_tentativa_id uuid,
  add column if not exists prova_usuario_id uuid;
alter table auth.users add column if not exists banned_until timestamptz,
  add column if not exists deleted_at timestamptz, add column if not exists encrypted_password text,
  add column if not exists is_sso_user boolean not null default false,
  add column if not exists is_anonymous boolean not null default false;
\ir ../migrations/20261229114500_vinculo_familia_email_confirmado.sql

create function pg_temp.vf(sid uuid, e jsonb, assinar boolean default true)
returns jsonb language plpgsql as $$
declare resposta jsonb; pedido uuid := gen_random_uuid(); transporte jsonb; entrada jsonb;
begin
  entrada := jsonb_strip_nulls(e || jsonb_build_object('request_id', pedido));
  if assinar then transporte := public.acessos_assinar_fixture(entrada, 'api.vinculo_familia');
  else transporte := jsonb_build_object('entrada', entrada); end if;
  set local role authenticated;
  resposta := api.vinculo_familia(sid, pedido, transporte);
  reset role;
  return resposta;
end $$;

create function pg_temp.listar(sid uuid, caso uuid) returns jsonb language sql as $$
  select pg_temp.vf(sid, jsonb_build_object('operacao', 'listar', 'paciente_id', caso))
$$;
create function pg_temp.vincular(sid uuid, caso uuid, email text, acesso uuid default gen_random_uuid())
returns jsonb language sql as $$
  select pg_temp.vf(sid, jsonb_build_object('operacao', 'vincular', 'paciente_id', caso, 'acesso_id', acesso,
    'email_hmac', public.acessos_hmac_fixture(email), 'motivo_cifrado', public.acessos_envelope_fixture()))
$$;
create function pg_temp.revogar(sid uuid, caso uuid, acesso uuid) returns jsonb language sql as $$
  select pg_temp.vf(sid, jsonb_build_object('operacao', 'revogar', 'paciente_id', caso, 'acesso_id', acesso,
    'motivo_cifrado', public.acessos_envelope_fixture()))
$$;

begin;
do $$
declare
  admin constant uuid := '11000000-0000-4000-8000-000000000001';
  sid_admin constant uuid := '22000000-0000-4000-8000-000000000001';
  a constant uuid := '45000000-0000-4000-8000-000000000001';
  b constant uuid := '45000000-0000-4000-8000-000000000002';
  cm uuid; cm2 uuid; sid_cm2 uuid; prof uuid; familiar uuid; familiar2 uuid;
  email_fam text; email_fam2 text; email_prof text;
  sid_cm uuid := gen_random_uuid(); sid_prof uuid := gen_random_uuid(); sid_fam uuid := gen_random_uuid();
  env jsonb := public.acessos_envelope_fixture();
  acesso uuid := gen_random_uuid(); acesso2 uuid; vinculo_prof uuid;
  pendente_op uuid := gen_random_uuid(); pendente uuid := gen_random_uuid(); sid_pend uuid := gen_random_uuid();
  r jsonb; sessao jsonb; aud uuid; antes bigint;
begin
  -- Fronteiras de privilégio.
  if has_function_privilege('anon', 'api.vinculo_familia(uuid,uuid,jsonb)', 'execute')
    or has_function_privilege('service_role', 'api.vinculo_familia(uuid,uuid,jsonb)', 'execute')
    or not has_function_privilege('authenticated', 'api.vinculo_familia(uuid,uuid,jsonb)', 'execute')
    or has_function_privilege('authenticated', 'operacao.vinculo_familia(uuid,uuid,jsonb)', 'execute')
    or has_function_privilege('authenticated', 'cadastro.gere_caso(uuid,uuid)', 'execute')
    or has_column_privilege('ffcmapp_vinculo_familia_owner', 'cadastro.paciente', 'nome_cifrado', 'select')
    or has_column_privilege('ffcmapp_vinculo_familia_owner', 'cadastro.paciente', 'nome_cifrado', 'update')
    or has_column_privilege('ffcmapp_vinculo_familia_owner', 'cadastro.acesso_paciente', 'motivo_concessao_cifrado', 'select')
    or has_table_privilege('ffcmapp_vinculo_familia_owner', 'cadastro.acesso_paciente', 'delete')
    or has_column_privilege('ffcmapp_vinculo_familia_owner', 'cadastro.acesso_paciente', 'usuario_id', 'update')
    or has_column_privilege('ffcmapp_vinculo_familia_owner', 'cadastro.acesso_paciente', 'paciente_id', 'update')
    or has_table_privilege('authenticated', 'identidade.acesso_gerenciado', 'select')
    or exists (select 1 from pg_auth_members m where m.roleid = 'ffcmapp_vinculo_familia_owner'::regrole)
    or (select rolcanlogin or rolbypassrls or rolsuper from pg_roles where rolname = 'ffcmapp_vinculo_familia_owner')
  then raise exception 'VINCULO_FAMILIA_PRIVILEGIOS'; end if;

  select usuario_id into strict cm from acessos_contas_fixture where funcao = 'case_manager' and metodo = 'interno';
  select usuario_id, sid into strict cm2, sid_cm2 from acessos_contas_fixture where funcao = 'case_manager' and metodo = 'google_workspace';
  select usuario_id, email into strict prof, email_prof from acessos_contas_fixture where funcao = 'profissional' and metodo = 'interno';
  select usuario_id, email into strict familiar, email_fam from acessos_contas_fixture where funcao = 'familia' and metodo = 'interno';
  select usuario_id, email into strict familiar2, email_fam2 from acessos_contas_fixture where funcao = 'familia' and metodo = 'google_workspace';
  if (select estado from identidade.acesso_gerenciado where usuario_id = familiar) is distinct from 'ativo'
  then raise exception 'FIXTURE_FAMILIA_NAO_ATIVA'; end if;
  update identidade.sessao set encerrada_em = null where session_id = sid_cm2;
  insert into auth.sessions values (sid_cm, cm, null), (sid_prof, prof, null), (sid_fam, familiar, null);
  foreach aud in array array[cm, prof, familiar] loop
    perform public.acessos_claims_fixture(aud, case aud when cm then sid_cm when prof then sid_prof else sid_fam end, 'password');
    set local role authenticated;
    r := api.admitir_sessao_interna_nativa(gen_random_uuid());
    reset role;
    if r#>>'{usuario,id}' is distinct from aud::text then raise exception 'VF_ADMISSAO: %', r; end if;
  end loop;

  -- Conta Família criada pela Administradora, com o e-mail já confirmado no Auth (correção do
  -- defeito do GoTrue), mas ainda sem o código: não entra por senha e não pode ser vinculada.
  perform public.acessos_claims_fixture(admin, sid_admin, 'oauth');
  r := public.acessos_pedir_fixture(jsonb_build_object('request_id', gen_random_uuid(), 'operacao_id', pendente_op,
    'usuario_id', pendente, 'nome_cifrado', env, 'email_cifrado', env, 'motivo_cifrado', env,
    'email_hmac', public.acessos_hmac_fixture('familia-pendente@example.test'), 'funcao', 'familia', 'metodo', 'interno',
    'chave_idempotencia', pendente_op::text, 'digest_idempotencia', repeat('b', 43)), 'api.reservar_acesso_gerenciado');
  if r->>'ok' is distinct from 'true' then raise exception 'VF_RESERVA_PENDENTE: %', r; end if;
  insert into auth.users(id, email, email_confirmed_at, raw_app_meta_data)
    values (pendente, 'familia-pendente@example.test', clock_timestamp(), jsonb_build_object('ffcm_provisionamento_id', pendente_op));
  insert into auth.sessions values (sid_pend, pendente, null);
  r := public.acessos_pedir_fixture(jsonb_build_object('request_id', gen_random_uuid(), 'operacao_id', pendente_op,
    'usuario_id', pendente, 'resultado_auth', 'criado'), 'api.confirmar_acesso_gerenciado');
  if r#>>'{dados,estado}' is distinct from 'aguardando_confirmacao_email' then raise exception 'VF_CRIADO_CONFIRMADO: %', r; end if;
  perform public.acessos_claims_fixture(pendente, sid_pend, 'password');
  set local role authenticated; sessao := api.admitir_sessao_interna_nativa(gen_random_uuid()); reset role;
  if sessao is not null or exists (select 1 from identidade.sessao where session_id = sid_pend)
  then raise exception 'VF_SENHA_ANTES_DO_CODIGO_ADMITIDA'; end if;

  -- Casos: A (cm titular com vínculo; prof e cm2 só atuam), B (cm2 titular; cm sem vínculo).
  insert into cadastro.paciente(id, nome_cifrado, criado_por_usuario_id) values (a, env, admin), (b, env, admin);
  insert into cadastro.acesso_paciente(id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
    select gen_random_uuid(), x.p, x.u, admin, env from (values (a, cm), (a, cm2), (a, prof), (b, cm2)) x(p, u);
  foreach aud in array array[a, b] loop
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
      values (gen_random_uuid(), admin, 'api.editar_paciente', 'paciente', aud, 'permitido', gen_random_uuid());
    insert into cadastro.acompanhamento_caso(id, paciente_id, versao, situacao, responsavel_usuario_id, auditoria_id, ator_usuario_id)
      values (gen_random_uuid(), aud, 1, 'ativo', case aud when b then cm2 else cm end,
        (select x.id from auditoria.evento x where x.objeto_id = aud order by x.instante desc limit 1), admin);
  end loop;
  select x.id into strict vinculo_prof from cadastro.acesso_paciente x where x.paciente_id = a and x.usuario_id = prof;

  if exists (select 1 from (values ('anon'),('authenticated'),('service_role')) as r(papel)
    where has_function_privilege(papel,'auth_privado.elegivel_vinculo_familia(uuid,text)','execute')
      or has_function_privilege(papel,'identidade.familia_por_email_confirmado(text)','execute'))
    or has_function_privilege('ffcmapp_vinculo_familia_owner','auth_privado.elegivel_vinculo_familia(uuid,text)','execute')
    then raise exception 'VF_RESOLVEDOR_EXPOSTO'; end if;

  -- 1. CM responsável: lista vazia, vincula a conta Família pelo e-mail, repete sem duplicar.
  perform public.acessos_claims_fixture(cm, sid_cm, 'password');
  r := pg_temp.listar(sid_cm, a);
  if r->'itens' is distinct from '[]'::jsonb then raise exception 'VF_LISTA_INICIAL: %', r; end if;
  -- Duas identidades confirmadas com o mesmo endereço normalizado não são uma escolha segura.
  aud := gen_random_uuid();
  insert into auth.users(id,email,email_confirmed_at) values(aud,upper(email_fam),now());
  if pg_temp.vincular(sid_cm, a, email_fam)#>>'{erro,codigo}' is distinct from 'familiar_indisponivel'
    then raise exception 'VF_EMAIL_AMBIGUO'; end if;
  delete from auth.users where id=aud;
  r := pg_temp.vincular(sid_cm, a, email_fam, acesso);
  if r->>'acesso_id' is distinct from acesso::text or r->>'repeticao' is distinct from 'false'
    or not exists (select 1 from cadastro.acesso_paciente x where x.id = acesso and x.paciente_id = a
      and x.usuario_id = familiar and x.concedido_por_usuario_id = cm and x.revogada_em is null)
    or not exists (select 1 from auditoria.evento x where x.ator_usuario_id = cm and x.acao = 'api.vincular_familia'
      and x.objeto_id = acesso and x.paciente_id = a and x.resultado = 'permitido' and x.rota = 'POST /api/vinculo-familia')
  then raise exception 'VF_CM_VINCULA: %', r; end if;
  if pg_temp.vincular(sid_cm, a, email_fam, acesso)->>'repeticao' is distinct from 'true'
    or (select count(*) from cadastro.acesso_paciente x where x.usuario_id = familiar and x.paciente_id = a) <> 1
  then raise exception 'VF_REPETICAO'; end if;
  if pg_temp.vincular(sid_cm, a, email_fam)#>>'{erro,codigo}' is distinct from 'acesso_ja_existente'
  then raise exception 'VF_DUPLICADO'; end if;
  r := pg_temp.listar(sid_cm, a);
  if jsonb_array_length(r->'itens') is distinct from 1 or r#>>'{itens,0,acesso_id}' is distinct from acesso::text
    or r#>>'{itens,0,revogada_em}' is not null or jsonb_typeof(r#>'{itens,0,nome_cifrado}') is distinct from 'object'
    or r::text like '%' || vinculo_prof::text || '%' or r::text like '%' || prof::text || '%'
  then raise exception 'VF_LISTA_SO_FAMILIA: %', r; end if;

  -- 2. Contas que não servem: e-mail desconhecido, de profissional, conta Família sem código.
  if pg_temp.vincular(sid_cm, a, 'ninguem@example.test')#>>'{erro,codigo}' is distinct from 'familiar_indisponivel'
    or pg_temp.vincular(sid_cm, a, email_prof)#>>'{erro,codigo}' is distinct from 'familiar_indisponivel'
    or pg_temp.vincular(sid_cm, a, 'familia-pendente@example.test')#>>'{erro,codigo}' is distinct from 'familiar_indisponivel'
    or exists (select 1 from cadastro.acesso_paciente x where x.usuario_id = pendente)
  then raise exception 'VF_CONTA_INVALIDA_ACEITA'; end if;

  -- 3. Id de vínculo profissional: nem reaproveitado na concessão, nem fechado na revogação.
  if pg_temp.vincular(sid_cm, a, email_fam2, vinculo_prof)#>>'{erro,codigo}' is distinct from 'operacao_divergente'
    or pg_temp.revogar(sid_cm, a, vinculo_prof)#>>'{erro,codigo}' is distinct from 'vinculo_indisponivel'
    or exists (select 1 from cadastro.acesso_paciente x where x.id = vinculo_prof
      and (x.revogada_em is not null or x.usuario_id <> prof))
    or exists (select 1 from cadastro.acesso_paciente x where x.usuario_id = familiar2 and x.paciente_id in (a, b))
  then raise exception 'VF_VINCULO_PROFISSIONAL_TOCADO'; end if;

  -- 4. Sem atestado do servidor: recusa auditada.
  r := pg_temp.vf(sid_cm, jsonb_build_object('operacao', 'listar', 'paciente_id', a), false);
  if r#>>'{erro,codigo}' is distinct from 'sem_permissao' then raise exception 'VF_SEM_ATESTADO: %', r; end if;

  -- 5. CM de outro caso (B: sem vínculo nem responsabilidade).
  select count(*) into antes from auditoria.evento x where x.ator_usuario_id = cm and x.resultado = 'negado'
    and x.acao in ('api.listar_vinculos_familia', 'api.vincular_familia', 'api.revogar_vinculo_familia');
  if pg_temp.listar(sid_cm, b)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.vincular(sid_cm, b, email_fam)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or exists (select 1 from cadastro.acesso_paciente x where x.paciente_id = b and x.usuario_id = familiar)
  then raise exception 'VF_CM_OUTRO_CASO'; end if;
  -- Revogar o vínculo de A informando B não alcança A.
  if pg_temp.revogar(sid_cm, b, acesso)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or exists (select 1 from cadastro.acesso_paciente x where x.id = acesso and x.revogada_em is not null)
  then raise exception 'VF_REVOGAR_OUTRO_CASO'; end if;
  if (select count(*) from auditoria.evento x where x.ator_usuario_id = cm and x.resultado = 'negado'
      and x.acao in ('api.listar_vinculos_familia', 'api.vincular_familia', 'api.revogar_vinculo_familia')) < antes + 3
  then raise exception 'VF_CM_OUTRO_CASO_SEM_AUDITORIA'; end if;

  -- 6. Profissional comum (vínculo em A, não responsável) e a própria família: recusados.
  perform public.acessos_claims_fixture(prof, sid_prof, 'password');
  if pg_temp.listar(sid_prof, a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.vincular(sid_prof, a, email_fam2)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.revogar(sid_prof, a, acesso)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'VF_PROFISSIONAL_COMUM'; end if;
  perform public.acessos_claims_fixture(familiar, sid_fam, 'password');
  if pg_temp.listar(sid_fam, a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.revogar(sid_fam, a, acesso)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.vincular(sid_fam, a, email_fam2)#>>'{erro,codigo}' is distinct from 'sem_permissao'
  then raise exception 'VF_FAMILIA'; end if;
  if exists (select 1 from cadastro.acesso_paciente x where x.id = acesso and x.revogada_em is not null)
    or exists (select 1 from cadastro.acesso_paciente x where x.usuario_id = familiar2 and x.paciente_id in (a, b))
  then raise exception 'VF_RECUSA_COM_EFEITO'; end if;
  -- Sessão de outra pessoa (session_id do JWT diferente): não autenticado.
  if pg_temp.listar(sid_cm, a)#>>'{erro,codigo}' is distinct from 'nao_autenticado'
  then raise exception 'VF_SESSAO_ALHEIA'; end if;

  -- 7. Administradora: alcança B e vincula a conta Google da família.
  perform public.acessos_claims_fixture(admin, sid_admin, 'oauth');
  r := pg_temp.vincular(sid_admin, b, email_fam2);
  if r->>'repeticao' is distinct from 'false'
    or not exists (select 1 from cadastro.acesso_paciente x where x.paciente_id = b and x.usuario_id = familiar2
      and x.concedido_por_usuario_id = admin and x.revogada_em is null)
  then raise exception 'VF_ADMINISTRADORA: %', r; end if;
  if pg_temp.listar(sid_admin, gen_random_uuid())#>>'{erro,codigo}' is distinct from 'paciente_indisponivel'
  then raise exception 'VF_CASO_INEXISTENTE'; end if;

  -- 8. Revogação pelo CM: efeito imediato, repetição idempotente, id antigo não reabre.
  perform public.acessos_claims_fixture(cm, sid_cm, 'password');
  r := pg_temp.revogar(sid_cm, a, acesso);
  if r->>'repeticao' is distinct from 'false'
    or not exists (select 1 from cadastro.acesso_paciente x where x.id = acesso and x.revogada_em is not null
      and x.revogado_por_usuario_id = cm and x.motivo_revogacao_cifrado is not null and x.versao = 2)
    or not exists (select 1 from auditoria.evento x where x.ator_usuario_id = cm and x.acao = 'api.revogar_vinculo_familia'
      and x.objeto_id = acesso and x.resultado = 'permitido' and x.paciente_id = a)
  then raise exception 'VF_REVOGA: %', r; end if;
  if pg_temp.revogar(sid_cm, a, acesso)->>'repeticao' is distinct from 'true'
    or pg_temp.vincular(sid_cm, a, email_fam, acesso)#>>'{erro,codigo}' is distinct from 'acesso_revogado'
    or pg_temp.listar(sid_cm, a)#>>'{itens,0,revogada_em}' is null
  then raise exception 'VF_REVOGACAO_IDEMPOTENTE'; end if;
  -- A família perde o caso no mesmo instante (gate das leituras familiares).
  if exists (select 1 from cadastro.acesso_paciente x where x.usuario_id = familiar and x.paciente_id = a and x.revogada_em is null)
  then raise exception 'VF_FAMILIA_AINDA_VE'; end if;
  acesso2 := gen_random_uuid();
  if pg_temp.vincular(sid_cm, a, email_fam, acesso2)->>'repeticao' is distinct from 'false'
    or jsonb_array_length(pg_temp.listar(sid_cm, a)->'itens') is distinct from 2
  then raise exception 'VF_NOVA_CONCESSAO'; end if;

  -- 8b. Teto de 20 contas Família ativas por caso (a lista mostra sempre todas as ativas).
  insert into auth.users(id, email) select ('46000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid,
    'teto-' || n || '@example.test' from generate_series(1, 19) n;
  insert into public.usuario(id, perfil) select ('46000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid,
    'familia' from generate_series(1, 19) n;
  insert into cadastro.acesso_paciente(id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
    select gen_random_uuid(), a, ('46000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, admin, env
    from generate_series(1, 19) n;
  r := pg_temp.vincular(sid_cm, a, email_fam2);
  if r#>>'{erro,codigo}' is distinct from 'limite_vinculos'
    or exists (select 1 from cadastro.acesso_paciente x where x.paciente_id = a and x.usuario_id = familiar2)
    or (select count(*) from jsonb_array_elements(pg_temp.listar(sid_cm, a)->'itens') i where i->>'revogada_em' is null) <> 20
  then raise exception 'VF_TETO: %', r; end if;
  delete from cadastro.acesso_paciente x where x.usuario_id::text like '46000000-%';

  -- 9. Transferência da responsabilidade de A para prof: o ex-responsável perde a alçada.
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (gen_random_uuid(), admin, 'api.editar_paciente', 'paciente', a, 'permitido', gen_random_uuid())
    returning id into aud;
  insert into cadastro.acompanhamento_caso(id, paciente_id, versao, situacao, responsavel_usuario_id, auditoria_id, ator_usuario_id)
    values (gen_random_uuid(), a, 2, 'ativo', prof, aud, admin);
  if pg_temp.revogar(sid_cm, a, acesso2)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or pg_temp.listar(sid_cm, a)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or exists (select 1 from cadastro.acesso_paciente x where x.id = acesso2 and x.revogada_em is not null)
  then raise exception 'VF_EX_RESPONSAVEL'; end if;
  perform public.acessos_claims_fixture(prof, sid_prof, 'password');
  if pg_temp.revogar(sid_prof, a, acesso2)->>'repeticao' is distinct from 'false'
  then raise exception 'VF_NOVO_RESPONSAVEL'; end if;

  -- 10. Barreira no banco: a conta pendente confirma o código (RPC direta, sem a rota que
  -- encerra sessões no Auth); a sessão de senha criada antes da ativação continua recusada.
  perform public.acessos_claims_fixture(pendente, sid_pend, 'otp');
  set local role authenticated; r := api.confirmar_email_acesso_interno_nativo(gen_random_uuid()); reset role;
  -- A resposta da administração de acessos não ganha campo novo (contrato estrito do servidor).
  if r->>'ok' is distinct from 'true'
    or (select ativado_em from identidade.ativacao_acesso_interno where operacao_id = pendente_op) is null
  then raise exception 'VF_ATIVACAO_SEM_INSTANTE: %', r; end if;
  perform public.acessos_claims_fixture(pendente, sid_pend, 'password');
  set local role authenticated; sessao := api.admitir_sessao_interna_nativa(gen_random_uuid()); reset role;
  if sessao is not null or exists (select 1 from identidade.sessao where session_id = sid_pend)
    or not exists (select 1 from auditoria.evento x where x.ator_usuario_id = pendente
      and x.acao = 'admitir_sessao_gerenciada' and x.resultado = 'negado')
  then raise exception 'VF_SESSAO_PRE_CODIGO_ADMITIDA'; end if;
  -- Sessão aberta depois da ativação entra; uma segunda confirmação não move a barreira.
  aud := gen_random_uuid();
  insert into auth.sessions(id, user_id) values (aud, pendente);
  perform public.acessos_claims_fixture(pendente, aud, 'password');
  set local role authenticated; sessao := api.admitir_sessao_interna_nativa(gen_random_uuid()); reset role;
  if sessao#>>'{usuario,id}' is distinct from pendente::text then raise exception 'VF_SESSAO_POS_CODIGO: %', sessao; end if;
  antes := extract(epoch from (select ativado_em from identidade.ativacao_acesso_interno where operacao_id = pendente_op))::bigint;
  perform public.acessos_claims_fixture(pendente, sid_pend, 'otp');
  set local role authenticated; r := api.confirmar_email_acesso_interno_nativo(gen_random_uuid()); reset role;
  if extract(epoch from (select ativado_em from identidade.ativacao_acesso_interno where operacao_id = pendente_op))::bigint <> antes
  then raise exception 'VF_BARREIRA_MOVEU'; end if;
end $$;
rollback;
