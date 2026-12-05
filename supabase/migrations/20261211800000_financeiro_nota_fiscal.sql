-- FR-110 / J12b. Metadados fiscais privados e referência opaca ao Drive dedicado.
begin;

insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, descricao, exposicao)
values (gen_random_uuid(), 'ffcm.financeiro.drive_pasta_raiz', '""'::jsonb, 'texto',
  'Pasta de notas fiscais no Drive', 'Informe a raiz fiscal dedicada à conta de serviço, fora da pasta clínica.', 'servidor');

-- A reserva precede o I/O. Mesmo quando o Drive aceita o upload e a resposta
-- se perde, a próxima tentativa recupera o ID original, com o mesmo conteúdo.
create table financeiro.anexo_nota_fiscal_reserva (
  autor_usuario_id uuid not null references public.usuario (id),
  chave_idempotencia text not null check (chave_idempotencia ~ '^[A-Za-z0-9_-]{16,200}$'),
  digest_idempotencia text not null check (digest_idempotencia ~ '^[A-Za-z0-9_-]{43}$'),
  drive_file_id text not null unique check (drive_file_id ~ '^[A-Za-z0-9_-]{1,200}$'),
  pasta_raiz text not null check (pasta_raiz ~ '^[A-Za-z0-9_-]{1,200}$'),
  reservada_em timestamptz not null default clock_timestamp(),
  primary key (autor_usuario_id, chave_idempotencia)
);
alter table financeiro.anexo_nota_fiscal_reserva enable row level security;
alter table financeiro.anexo_nota_fiscal_reserva force row level security;
revoke all on financeiro.anexo_nota_fiscal_reserva from public, anon, authenticated, service_role;

create table financeiro.nota_fiscal (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('nf_familia', 'nf_profissional', 'recibo_profissional')),
  numero text not null check (numero = btrim(numero) and char_length(numero) between 1 and 80),
  emitida_em date not null check (emitida_em between '0001-01-01' and '9999-12-31'),
  valor_centavos bigint not null check (valor_centavos between 1 and 1000000000),
  cobranca_id uuid,
  cobranca_versao integer,
  recebimento_id uuid,
  recebimento_versao integer,
  turno_id uuid references cadastro.turno (id),
  vigencia_id uuid references financeiro.valor_acordado_turno (id),
  drive_file_id text not null unique check (drive_file_id ~ '^[A-Za-z0-9_-]{1,200}$'),
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  tamanho_bytes integer not null check (tamanho_bytes between 1 and 5242880),
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  chave_idempotencia text not null check (chave_idempotencia ~ '^[A-Za-z0-9_-]{16,200}$'),
  digest_idempotencia text not null check (digest_idempotencia ~ '^[A-Za-z0-9_-]{43}$'),
  autor_usuario_id uuid not null references public.usuario (id),
  registrada_em timestamptz not null default clock_timestamp(),
  unique (autor_usuario_id, chave_idempotencia),
  foreign key (drive_file_id) references financeiro.anexo_nota_fiscal_reserva (drive_file_id),
  foreign key (cobranca_id, cobranca_versao) references financeiro.cobranca (cobranca_id, versao) match full,
  foreign key (recebimento_id, recebimento_versao) references financeiro.recebimento (recebimento_id, versao) match full,
  check (
    (tipo = 'nf_familia' and cobranca_id is not null and turno_id is null and vigencia_id is null)
    or (tipo <> 'nf_familia' and cobranca_id is null and recebimento_id is null and turno_id is not null and vigencia_id is not null)
  )
);
create index nota_fiscal_data_idx on financeiro.nota_fiscal (emitida_em desc, id desc);
create index nota_fiscal_cobranca_idx on financeiro.nota_fiscal (cobranca_id, cobranca_versao);
create index nota_fiscal_recebimento_idx on financeiro.nota_fiscal (recebimento_id, recebimento_versao);
create index nota_fiscal_turno_idx on financeiro.nota_fiscal (turno_id);
create index nota_fiscal_vigencia_idx on financeiro.nota_fiscal (vigencia_id);
create trigger nota_fiscal_imutavel before update or delete on financeiro.nota_fiscal
  for each row execute function financeiro.receita_imutavel();
alter table financeiro.nota_fiscal enable row level security;
alter table financeiro.nota_fiscal force row level security;
revoke all on financeiro.nota_fiscal from public, anon, authenticated, service_role;

create role ffcmapp_financeiro_nota_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_financeiro_nota_owner to current_user with inherit false, set true;
grant usage, create on schema api to ffcmapp_financeiro_nota_owner;
grant usage on schema public, cadastro, operacao, auditoria, auth_privado, financeiro to ffcmapp_financeiro_nota_owner;
grant execute on function auth_privado.uid() to ffcmapp_financeiro_nota_owner;
grant select (id, perfil, ativo) on public.usuario to ffcmapp_financeiro_nota_owner;
grant select (cobranca_id, versao, cancelada) on financeiro.cobranca to ffcmapp_financeiro_nota_owner;
grant select (cobranca_id, recebimento_id, versao, cancelado) on financeiro.recebimento to ffcmapp_financeiro_nota_owner;
grant select (id, profissional_usuario_id, situacao, encerrado_em) on cadastro.turno to ffcmapp_financeiro_nota_owner;
grant select (id, profissional_usuario_id, vigencia) on financeiro.valor_acordado_turno to ffcmapp_financeiro_nota_owner;
grant select, insert on financeiro.nota_fiscal, financeiro.anexo_nota_fiscal_reserva to ffcmapp_financeiro_nota_owner;
grant insert (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
  on auditoria.evento to ffcmapp_financeiro_nota_owner;

create policy nota_fiscal_usuario on public.usuario for select to ffcmapp_financeiro_nota_owner
  using (id = (select auth_privado.uid()));
create policy nota_fiscal_cobranca on financeiro.cobranca for select to ffcmapp_financeiro_nota_owner using (true);
create policy nota_fiscal_recebimento on financeiro.recebimento for select to ffcmapp_financeiro_nota_owner using (true);
create policy nota_fiscal_turno on cadastro.turno for select to ffcmapp_financeiro_nota_owner using (true);
create policy nota_fiscal_vigencia on financeiro.valor_acordado_turno for select to ffcmapp_financeiro_nota_owner using (true);
create policy nota_fiscal_perfil on financeiro.nota_fiscal to ffcmapp_financeiro_nota_owner
  using (exists(select 1 from public.usuario where id = (select auth_privado.uid()) and ativo and perfil in ('administrador', 'financeiro')))
  with check (exists(select 1 from public.usuario where id = (select auth_privado.uid()) and ativo and perfil in ('administrador', 'financeiro')));
create policy nota_fiscal_reserva on financeiro.anexo_nota_fiscal_reserva to ffcmapp_financeiro_nota_owner
  using (autor_usuario_id = (select auth_privado.uid()) and
    exists(select 1 from public.usuario where id = (select auth_privado.uid()) and ativo and perfil in ('administrador', 'financeiro')))
  with check (autor_usuario_id = (select auth_privado.uid()) and
    exists(select 1 from public.usuario where id = (select auth_privado.uid()) and ativo and perfil in ('administrador', 'financeiro')));
create policy nota_fiscal_auditoria on auditoria.evento for insert to ffcmapp_financeiro_nota_owner
  with check (ator_usuario_id = (select auth_privado.uid()) and tipo_objeto = 'nota_fiscal');

create function api.financeiro_nota_fiscal_privado(p_transporte jsonb) returns jsonb
language plpgsql security definer set search_path = '' set row_security = on as $$
#variable_conflict use_variable
declare
  e jsonb := p_transporte->'entrada'; ctx jsonb;
  ator uuid; sessao uuid; req uuid; acao text; fim timestamptz;
  alvo uuid; mes date; ate_data date; ate_id uuid; dados jsonb; codigo text;
  modalidade text; numero text; data_emissao date; valor bigint; mime text; tamanho integer; hash text;
  cobranca uuid; recebimento uuid; turno uuid; vigencia uuid; versao_cobranca integer; versao_recebimento integer;
  cancelado boolean; cobranca_recebida uuid; arquivo text; chave text; digest text; registro financeiro.nota_fiscal;
  campos text[]; raiz text; reserva financeiro.anexo_nota_fiscal_reserva;
begin
  ctx := operacao.financeiro_atestado_privada(p_transporte, array[
    'api.listar_notas_fiscais', 'api.consultar_anexo_nota_fiscal',
    'api.preautorizar_nota_fiscal', 'api.reservar_anexo_nota_fiscal', 'api.registrar_nota_fiscal']);
  if ctx is null then raise exception using errcode = '42501', message = 'SEM_PERMISSAO'; end if;
  ator := (ctx->>'ator')::uuid; sessao := (ctx->>'sessao')::uuid;
  req := (ctx->>'request_id')::uuid; acao := ctx->>'operacao'; fim := (ctx->>'expira_em')::timestamptz;

  if not operacao.financeiro_audiencia_privada(ator, sessao)
    or not exists(select 1 from public.usuario where id = ator and ativo and perfil in ('administrador', 'financeiro'))
    or fim <= clock_timestamp() then
    codigo := 'sem_permissao';
  elsif acao = 'api.listar_notas_fiscais' then
    if e - array['request_id', 'atestado', 'competencia', 'ate_data', 'ate_id'] <> '{}'::jsonb then
      raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA';
    end if;
    mes := (e->>'competencia')::date; ate_data := (e->>'ate_data')::date; ate_id := (e->>'ate_id')::uuid;
    if mes is null or not isfinite(mes) or extract(day from mes) <> 1 or (ate_data is null) <> (ate_id is null) then
      raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA';
    end if;
    select coalesce(jsonb_agg(
        to_jsonb(n) - array['cobranca_versao', 'recebimento_versao', 'vigencia_id', 'drive_file_id',
          'mime_type', 'tamanho_bytes', 'sha256', 'chave_idempotencia', 'digest_idempotencia']
        order by n.emitida_em desc, n.id desc), '[]'::jsonb) into dados
    from (select * from financeiro.nota_fiscal nf
      where nf.emitida_em >= mes and nf.emitida_em < mes + interval '1 month'
        and (ate_data is null or (nf.emitida_em, nf.id) < (ate_data, ate_id))
      order by nf.emitida_em desc, nf.id desc limit 51) n;
  elsif acao = 'api.consultar_anexo_nota_fiscal' then
    if e - array['request_id', 'atestado', 'nota_id'] <> '{}'::jsonb then
      raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA';
    end if;
    alvo := (e->>'nota_id')::uuid;
    select jsonb_build_object('drive_file_id', n.drive_file_id, 'mime_type', n.mime_type,
      'tamanho_bytes', n.tamanho_bytes, 'sha256', n.sha256) into dados
      from financeiro.nota_fiscal n where n.id = alvo;
    if not found then codigo := 'nao_encontrado'; end if;
  else
    campos := array['request_id', 'atestado', 'tipo', 'numero', 'emitida_em', 'valor_centavos',
      'cobranca_id', 'recebimento_id', 'turno_id', 'mime_type', 'tamanho_bytes', 'sha256',
      'chave_idempotencia', 'digest_idempotencia'];
    if acao <> 'api.preautorizar_nota_fiscal' then campos := campos || array['drive_file_id', 'pasta_raiz']; end if;
    if e - campos <> '{}'::jsonb then
      raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA';
    end if;
    modalidade := e->>'tipo'; numero := e->>'numero'; data_emissao := (e->>'emitida_em')::date;
    valor := (e->>'valor_centavos')::bigint; mime := e->>'mime_type';
    tamanho := (e->>'tamanho_bytes')::integer; hash := e->>'sha256';
    cobranca := (e->>'cobranca_id')::uuid; recebimento := (e->>'recebimento_id')::uuid;
    turno := (e->>'turno_id')::uuid; arquivo := e->>'drive_file_id';
    raiz := e->>'pasta_raiz';
    chave := e->>'chave_idempotencia'; digest := e->>'digest_idempotencia';
    if modalidade is null or modalidade not in ('nf_familia', 'nf_profissional', 'recibo_profissional')
      or numero is null or numero <> btrim(numero) or char_length(numero) not between 1 and 80
      or data_emissao is null or data_emissao not between '0001-01-01' and '9999-12-31'
      or valor is null or valor not between 1 and 1000000000
      or mime is null or mime not in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
      or tamanho is null or tamanho not between 1 and 5242880
      or coalesce(hash, '') !~ '^[a-f0-9]{64}$'
      or coalesce(chave, '') !~ '^[A-Za-z0-9_-]{16,200}$'
      or coalesce(digest, '') !~ '^[A-Za-z0-9_-]{43}$'
      or (acao <> 'api.preautorizar_nota_fiscal' and
        (coalesce(arquivo, '') !~ '^[A-Za-z0-9_-]{1,200}$' or coalesce(raiz, '') !~ '^[A-Za-z0-9_-]{1,200}$'))
      or (modalidade = 'nf_familia' and (cobranca is null or turno is not null))
      or (modalidade <> 'nf_familia' and (turno is null or cobranca is not null or recebimento is not null)) then
      codigo := 'entrada_invalida';
    else
      select * into registro from financeiro.nota_fiscal n
        where n.autor_usuario_id = ator and n.chave_idempotencia = chave;
      if not found then
        if modalidade = 'nf_familia' then
          select c.versao, c.cancelada into versao_cobranca, cancelado from financeiro.cobranca c
            where c.cobranca_id = cobranca order by c.versao desc limit 1;
          if not found or cancelado then codigo := 'nao_encontrado'; end if;
          if codigo is null and recebimento is not null then
            select r.versao, r.cancelado, r.cobranca_id into versao_recebimento, cancelado, cobranca_recebida
              from financeiro.recebimento r where r.recebimento_id = recebimento order by r.versao desc limit 1;
            if not found or cancelado or cobranca_recebida is distinct from cobranca then
              codigo := 'entrada_invalida';
            end if;
          end if;
        else
          select v.id into vigencia from cadastro.turno t
            join financeiro.valor_acordado_turno v on v.profissional_usuario_id = t.profissional_usuario_id
              and v.vigencia @> t.encerrado_em::date
            where t.id = turno and t.situacao = 'encerrado';
          if not found then codigo := 'nao_encontrado'; end if;
        end if;
        if codigo is null then
          if acao = 'api.reservar_anexo_nota_fiscal' then
            insert into financeiro.anexo_nota_fiscal_reserva
              (autor_usuario_id, chave_idempotencia, digest_idempotencia, drive_file_id, pasta_raiz)
            values (ator, chave, digest, arquivo, raiz)
            on conflict (autor_usuario_id, chave_idempotencia) do nothing;
          end if;
          select * into reserva from financeiro.anexo_nota_fiscal_reserva r
            where r.autor_usuario_id = ator and r.chave_idempotencia = chave;
          if reserva.digest_idempotencia is not null and reserva.digest_idempotencia <> digest then
            codigo := 'conflito_idempotencia';
          elsif acao = 'api.registrar_nota_fiscal' and
            (reserva.drive_file_id is distinct from arquivo or reserva.pasta_raiz is distinct from raiz) then
            codigo := 'entrada_invalida';
          end if;
        end if;
        if codigo is null and acao = 'api.registrar_nota_fiscal' then
          insert into financeiro.nota_fiscal (tipo, numero, emitida_em, valor_centavos,
            cobranca_id, cobranca_versao, recebimento_id, recebimento_versao, turno_id, vigencia_id,
            drive_file_id, mime_type, tamanho_bytes, sha256, chave_idempotencia, digest_idempotencia, autor_usuario_id)
          values (modalidade, numero, data_emissao, valor, cobranca, versao_cobranca, recebimento,
            versao_recebimento, turno, vigencia, arquivo, mime, tamanho, hash, chave, digest, ator)
          on conflict (autor_usuario_id, chave_idempotencia) do nothing returning * into registro;
          if not found then
            select * into strict registro from financeiro.nota_fiscal n
              where n.autor_usuario_id = ator and n.chave_idempotencia = chave;
          end if;
        end if;
      end if;
      if registro.id is not null then
        alvo := registro.id;
        if registro.digest_idempotencia <> digest then codigo := 'conflito_idempotencia'; end if;
      end if;
      dados := jsonb_build_object('id', alvo, 'drive_file_id', coalesce(registro.drive_file_id, reserva.drive_file_id),
        'pasta_raiz', reserva.pasta_raiz);
    end if;
  end if;

  if fim <= clock_timestamp() then raise exception using errcode = '42501', message = 'SEM_PERMISSAO'; end if;
  if exists(select 1 from public.usuario where id = ator) then
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values(gen_random_uuid(), ator, acao, 'nota_fiscal', case when codigo is null then alvo end,
      case when codigo is null then 'permitido' else 'negado' end, req);
    if not found then raise exception 'AUDITORIA_NAO_INSERIDA'; end if;
  end if;
  if codigo is not null then
    return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', codigo), 'request_id', req);
  end if;
  return jsonb_build_object('ok', true, 'dados', dados, 'request_id', req);
end $$;

revoke all on function api.financeiro_nota_fiscal_privado(jsonb) from public, anon, authenticated, service_role;
alter function api.financeiro_nota_fiscal_privado(jsonb) owner to ffcmapp_financeiro_nota_owner;
-- 4. EXECUTE dos auxiliares de atestado e audiência (do dono da audiência) -----------------
select set_config('ffcmapp.fnf_migrador', current_user, true);
select set_config('ffcmapp.fnf_tinha_audiencia', pg_has_role(current_user, 'ffcmapp_financeiro_audiencia_owner', 'SET')::text, true);
do $$ begin
  if current_setting('ffcmapp.fnf_tinha_audiencia') = 'false' then
    if exists(select 1 from pg_auth_members m join pg_roles r on r.oid = m.roleid join pg_roles u on u.oid = m.member join pg_roles g on g.oid = m.grantor
      where r.rolname = 'ffcmapp_financeiro_audiencia_owner' and u.rolname = current_user and g.rolname = current_user) then
      raise exception 'MEMBERSHIP_AUDIENCIA_CONCEDENTE_EXISTENTE_SEM_SET';
    end if;
    execute format('grant ffcmapp_financeiro_audiencia_owner to %I with inherit false, set true granted by %I', current_user, current_user);
  end if;
end $$;
set local role ffcmapp_financeiro_audiencia_owner;
grant execute on function operacao.financeiro_atestado_privada(jsonb, text[]), operacao.financeiro_audiencia_privada(uuid, uuid)
  to ffcmapp_financeiro_nota_owner;
select set_config('role', current_setting('ffcmapp.fnf_migrador'), true);
do $$ begin
  if current_setting('ffcmapp.fnf_tinha_audiencia') = 'false' then
    execute format('revoke ffcmapp_financeiro_audiencia_owner from %I granted by %I', current_user, current_user);
  end if;
end $$;
set local role ffcmapp_financeiro_nota_owner;
revoke all on function api.financeiro_nota_fiscal_privado(jsonb) from public, anon, authenticated, service_role;
grant execute on function api.financeiro_nota_fiscal_privado(jsonb) to authenticated;
select set_config('role', current_setting('ffcmapp.fnf_migrador'), true);
revoke create on schema api from ffcmapp_financeiro_nota_owner;
revoke ffcmapp_financeiro_nota_owner from current_user;
commit;
