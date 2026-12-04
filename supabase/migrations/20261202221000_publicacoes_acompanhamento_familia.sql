-- Projeções familiares explícitas. O conteúdo usa a cifra autenticada da aplicação.
begin;
set local lock_timeout = '5s';

create table cadastro.portal_familia_publicacao (
  id uuid not null,
  paciente_id uuid not null references cadastro.paciente(id) on delete cascade,
  revisao_id uuid not null unique,
  versao integer not null check (versao > 0),
  autor_id uuid not null references public.usuario(id),
  tipo text not null check (tipo in ('identidade', 'compromisso', 'recado')),
  visivel boolean not null default false,
  exibir_idade boolean not null default false,
  inicio timestamptz,
  publicado_em timestamptz not null default clock_timestamp(),
  conteudo jsonb not null,
  primary key (paciente_id, id),
  check ((tipo = 'identidade' and id = paciente_id)
      or (tipo <> 'identidade' and id <> paciente_id and not exibir_idade)),
  check ((tipo = 'compromisso') = (inicio is not null)),
  check (jsonb_typeof(conteudo) = 'object' and pg_column_size(conteudo) <= 32768)
);
create index portal_familia_publicacao_caso on cadastro.portal_familia_publicacao
  (paciente_id, tipo, inicio, publicado_em desc, id);
-- A auditoria mantém o caso, a publicação e a versão, sem copiar o conteúdo.
alter table auditoria.evento add column versao_objeto integer check (versao_objeto > 0);

alter table cadastro.portal_familia_publicacao enable row level security;
revoke all on cadastro.portal_familia_publicacao from public, anon, authenticated, service_role;

-- Mesmo papel restrito do feed. A política de leitura não dá acesso direto à tabela.
select set_config('ffcmapp.acompanhamento_migrador', current_user, true);
do $$
declare papel text; concedidos text[] := '{}';
begin
  foreach papel in array array['ffcmapp_portal_familia_owner', 'ffcmapp_auth_nativo_owner',
    'ffcmapp_atestado_verificador_owner', 'ffcmapp_diario_owner'] loop
    if not pg_has_role(current_user, papel, 'SET') then
      execute format('grant %I to %I with inherit false, set true granted by %I', papel, current_user, current_user);
      concedidos := array_append(concedidos, papel);
    end if;
  end loop;
  perform set_config('ffcmapp.acompanhamento_owners', concedidos::text, true);
end $$;
grant create on schema api to ffcmapp_portal_familia_owner;
set local role ffcmapp_auth_nativo_owner;
grant execute on function api.consultar_sessao_nativa(uuid) to ffcmapp_portal_familia_owner;
select set_config('role', current_setting('ffcmapp.acompanhamento_migrador'), true);
set local role ffcmapp_atestado_verificador_owner;
grant execute on function identidade.verificar_assinatura_atestado(text,text,jsonb,jsonb,text)
  to ffcmapp_portal_familia_owner;
select set_config('role', current_setting('ffcmapp.acompanhamento_migrador'), true);
-- A projeção elege a última versão por metadados. Só o dono do Diário pode devolver
-- o envelope dessa versão, com o mesmo vínculo, audiência e destinatário do histórico.
select set_config('ffcmapp.acompanhamento_diario_create',
  has_schema_privilege('ffcmapp_diario_owner', 'cadastro', 'CREATE')::text, true);
grant create on schema cadastro to ffcmapp_diario_owner;
set local role ffcmapp_diario_owner;
create function cadastro.envelope_retorno_portal(p_paciente_id uuid, p_diario_id uuid, p_versao integer)
returns jsonb language sql stable security definer set search_path = '' set row_security = on
as $$
  select jsonb_build_object('instante', v.criado_em, 'diario_registro_id', r.id,
    'registro_id', v.id, 'versao', v.versao, 'conteudo', v.conteudo_cifrado)
  from cadastro.diario_registro r
  join cadastro.diario_registro_versao v on v.diario_registro_id = r.id and v.versao = p_versao
  join cadastro.diario_registro original on original.id = v.responde_registro_id
    and original.paciente_id = p_paciente_id and original.autor_usuario_id = (select auth_privado.uid())
    and original.tipo = 'relato_familiar'
  where r.id = p_diario_id and r.paciente_id = p_paciente_id and r.tipo = 'evolucao_profissional'
    and v.estado in ('publicado','retificado') and v.audiencia = 'equipe_e_familia'
    and v.versao = (select max(x.versao) from cadastro.diario_registro_versao x where x.diario_registro_id = r.id)
    and exists (select 1 from public.usuario u where u.id = (select auth_privado.uid())
      and u.ativo and u.perfil = 'familia')
    and exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = p_paciente_id
      and a.usuario_id = (select auth_privado.uid()) and a.revogada_em is null)
$$;
revoke all on function cadastro.envelope_retorno_portal(uuid,uuid,integer) from public, anon, authenticated, service_role;
grant execute on function cadastro.envelope_retorno_portal(uuid,uuid,integer) to ffcmapp_portal_familia_owner;
select set_config('role', current_setting('ffcmapp.acompanhamento_migrador'), true);
do $$ begin
  if current_setting('ffcmapp.acompanhamento_diario_create') = 'false' then
    revoke create on schema cadastro from ffcmapp_diario_owner;
  end if;
end $$;
grant select (id, data_nascimento_cifrada) on cadastro.paciente to ffcmapp_portal_familia_owner;
grant update (versao) on cadastro.paciente to ffcmapp_portal_familia_owner;
grant usage on schema operacao to ffcmapp_portal_familia_owner;
grant select (ator_usuario_id, operacao, chave_idempotencia, digest_entrada, estado, resultado_id, resultado_versao),
  insert (id, ator_usuario_id, operacao, chave_idempotencia, digest_entrada, estado, resultado_id, resultado_versao)
  on operacao.requisicao to ffcmapp_portal_familia_owner;
create policy portal_publicacao_recibo on operacao.requisicao for select to ffcmapp_portal_familia_owner
  using (ator_usuario_id = (select auth_privado.uid()) and operacao = 'api.gravar_publicacao_familia');
create policy portal_publicacao_registrar_recibo on operacao.requisicao for insert to ffcmapp_portal_familia_owner
  with check (ator_usuario_id = (select auth_privado.uid()) and operacao = 'api.gravar_publicacao_familia'
    and estado = 'confirmada' and resultado_id is not null and resultado_versao is not null);

grant select, insert, update (revisao_id, versao, autor_id, visivel, exibir_idade, inicio, publicado_em, conteudo)
  on cadastro.portal_familia_publicacao to ffcmapp_portal_familia_owner;
create policy portal_publicacao_acesso_profissional on cadastro.acesso_paciente
  for select to ffcmapp_portal_familia_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null
    and exists (select 1 from public.usuario u where u.id = usuario_id and u.ativo and u.perfil = 'profissional'));
create policy portal_publicacao_nascimento on cadastro.paciente
  for select to ffcmapp_portal_familia_owner
  using (exists (
    select 1 from cadastro.acesso_paciente a where a.paciente_id = paciente.id
  ) and exists (select 1 from public.usuario u where u.ativo and u.perfil = 'familia'));
create policy portal_publicacao_caso_equipe on cadastro.paciente for select
  to ffcmapp_portal_familia_owner using (exists (select 1 from public.usuario u where u.ativo and (
    u.perfil = 'administrador' or (u.perfil = 'profissional' and exists (
      select 1 from cadastro.acesso_paciente a where a.paciente_id = paciente.id
    ))
  )));
-- O privilégio de UPDATE é exigido pelo FOR UPDATE. A policy só permite travar.
create policy portal_publicacao_trava_caso on cadastro.paciente for update
  to ffcmapp_portal_familia_owner using (true) with check (false);
create policy portal_publicacao_consulta on cadastro.portal_familia_publicacao
  for select to ffcmapp_portal_familia_owner
  using (
    exists (select 1 from public.usuario u where u.ativo and (
      u.perfil = 'administrador' or (
        exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = portal_familia_publicacao.paciente_id)
        and (u.perfil = 'profissional' or (u.perfil = 'familia' and visivel))
      )
    ))
  );
create policy portal_publicacao_edicao on cadastro.portal_familia_publicacao for update
  to ffcmapp_portal_familia_owner
  using (exists (select 1 from public.usuario u where u.ativo and u.perfil in ('administrador','profissional')))
  with check (exists (select 1 from public.usuario u where u.ativo and (
    u.perfil = 'administrador' or (
      u.perfil = 'profissional'
      and exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = portal_familia_publicacao.paciente_id)
      -- Decisão do dono: foto e etiquetas são publicadas somente pelo Administrador.
      and tipo <> 'identidade'
    )
  )));
create policy portal_publicacao_inclusao on cadastro.portal_familia_publicacao for insert
  to ffcmapp_portal_familia_owner
  with check (exists (select 1 from public.usuario u where u.ativo and (
    u.perfil = 'administrador' or (
      u.perfil = 'profissional'
      and exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = portal_familia_publicacao.paciente_id)
      -- Decisão do dono: foto e etiquetas são publicadas somente pelo Administrador.
      and tipo <> 'identidade'
    )
  )));
create policy portal_publicacao_auditoria on auditoria.evento for insert to ffcmapp_portal_familia_owner
  with check (ator_usuario_id = (select auth_privado.uid()) and tipo_objeto = 'paciente'
    and acao in ('api.consultar_acompanhamento_familia','api.gravar_publicacao_familia'));

grant insert (paciente_id, versao_objeto) on auditoria.evento to ffcmapp_portal_familia_owner;
create policy portal_publicacao_auditoria_mutacao on auditoria.evento for insert
  to ffcmapp_portal_familia_owner with check (
    ator_usuario_id = (select auth_privado.uid()) and tipo_objeto = 'publicacao_familia'
    and resultado = 'permitido' and paciente_id is not null and objeto_id is not null
    and versao_objeto is not null
    and acao in ('api.criar_publicacao_familia','api.editar_publicacao_familia','api.retirar_publicacao_familia')
  );

set local role ffcmapp_portal_familia_owner;
create function api.acompanhamento_familia(
  p_sessao_id uuid, p_request_id uuid, p_paciente_id uuid, p_comando jsonb default null
)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
declare
  ator uuid := auth_privado.uid();
  sessao jsonb;
  perfil text;
  vinculo uuid;
  resposta jsonb;
  retorno jsonb;
  entrada jsonb;
  atestado jsonb;
  registro uuid;
  revisao uuid;
  tipo_registro text;
  autor_registro uuid;
  versao_atual integer;
  versao_esperada integer;
  versao_confirmada integer;
  versao_conflito integer;
  resultado_recibo uuid;
  comando_id uuid;
  chave_recibo text;
  digest_confirmado text;
  mutacao text;
  tipo_entrada text;
  tornar_visivel boolean;
  emitido timestamptz;
  expira timestamptz;
  erro text;
  leitura boolean := p_comando is null or coalesce(p_comando#>>'{entrada,tipo}' = 'consultar',false);
  acao text := case when leitura then 'api.consultar_acompanhamento_familia'
    else 'api.gravar_publicacao_familia' end;
begin
  if p_request_id is null or p_paciente_id is null then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  if not exists (select 1 from identidade.configuracao_sistema
    where chave = 'ffcm.portal_familia.ativo' and valor = 'true'::jsonb) then
    return '{"erro":{"codigo":"nao_encontrado"}}';
  end if;
  if ator is null or p_sessao_id is null or p_sessao_id::text is distinct from auth_privado.jwt()->>'session_id'
    or bloqueios_auth.travar(ator, p_sessao_id) is distinct from true
    or not exists (select 1 from auth_privado.sessoes() s where s.id = p_sessao_id and s.user_id = ator
      and (s.not_after is null or s.not_after > clock_timestamp())) then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  select u.perfil into perfil from public.usuario u where u.id = ator and u.ativo for share;
  if perfil is null then return '{"erro":{"codigo":"nao_autenticado"}}'; end if;
  sessao := api.consultar_sessao_nativa(p_request_id);
  if sessao is null and perfil = 'familia' then
    sessao := api.consultar_sessao_familiar_nativa(p_request_id);
  end if;
  if sessao->>'session_id' is distinct from p_sessao_id::text
    or sessao#>>'{usuario,id}' is distinct from ator::text
    or sessao#>>'{usuario,perfil}' is distinct from perfil then
    return '{"erro":{"codigo":"nao_autenticado"}}';
  end if;
  if leitura and perfil = 'familia' then
    select a.id into vinculo from cadastro.acesso_paciente a
      where a.paciente_id = p_paciente_id and a.usuario_id = ator and a.revogada_em is null
      for share;
  end if;

  <<executar>>
  begin
    if leitura and (perfil <> 'familia' or vinculo is null) then
      erro := 'sem_permissao'; exit executar;
    end if;
    if not leitura and perfil not in ('administrador','profissional') then
      erro := 'sem_permissao'; exit executar;
    end if;
    -- Os envelopes só cruzam a fronteira com atestado da Edge, inclusive na leitura.
    if p_comando is null then
      erro := 'sem_permissao'; exit executar;
    end if;
    if jsonb_typeof(p_comando) is distinct from 'object' or pg_column_size(p_comando) > 65536 then
      erro := 'entrada_invalida'; exit executar;
    end if;
    entrada := p_comando->'entrada';
    atestado := entrada->'atestado';
    emitido := (atestado->>'emitido_em')::timestamptz;
    expira := (atestado->>'expira_em')::timestamptz;
    if atestado->>'operacao' is distinct from acao
      or atestado->>'usuario_id' is distinct from ator::text
      or atestado->>'session_id' is distinct from p_sessao_id::text
      or atestado->>'request_id' is distinct from p_request_id::text
      or entrada->>'paciente_id' is distinct from p_paciente_id::text
      or emitido is null or expira is null or emitido > clock_timestamp()
      or expira <= clock_timestamp() or expira <= emitido or expira - emitido > interval '30 seconds'
      or identidade.verificar_assinatura_atestado(
        p_comando->>'entrada_canonica', p_comando->>'dados_canonicos',
        entrada - 'atestado', atestado - 'mac', atestado->>'mac'
      ) is distinct from true then
      erro := 'sem_permissao'; exit executar;
    end if;

    if leitura then
      if exists (select 1 from identidade.configuracao_sistema
        where chave = 'ffcm.diario.ativo' and valor = 'true'::jsonb) then
        -- Elege só por metadados; o envelope sai depois, para um único registro.
        select r.id, v.versao into registro, versao_atual
        from cadastro.diario_registro r
        cross join lateral (
          select x.versao, x.criado_em, x.estado, x.audiencia, x.responde_registro_id
          from cadastro.diario_registro_versao x where x.diario_registro_id = r.id
          order by x.versao desc limit 1
        ) v
        join cadastro.diario_registro original on original.id = v.responde_registro_id
          and original.paciente_id = p_paciente_id and original.autor_usuario_id = ator
          and original.tipo = 'relato_familiar'
        where r.paciente_id = p_paciente_id and r.tipo = 'evolucao_profissional'
          and v.estado in ('publicado','retificado') and v.audiencia = 'equipe_e_familia'
        order by v.criado_em desc, r.id desc limit 1;
        if registro is not null then
          retorno := cadastro.envelope_retorno_portal(p_paciente_id, registro, versao_atual);
        end if;
      end if;
      with publicacoes as (
        (select p.* from cadastro.portal_familia_publicacao p where p.paciente_id = p_paciente_id
          and p.tipo = 'identidade' and p.visivel)
        union all
        (select p.* from cadastro.portal_familia_publicacao p where p.paciente_id = p_paciente_id
          and p.tipo = 'compromisso' and p.visivel and p.inicio >= statement_timestamp()
          order by p.inicio, p.id limit 60)
        union all
        (select p.* from cadastro.portal_familia_publicacao p where p.paciente_id = p_paciente_id
          and p.tipo = 'recado' and p.visivel order by p.publicado_em desc, p.id desc limit 35)
      )
      select jsonb_build_object('paciente_id', p_paciente_id,
        'nascimento', (select x.data_nascimento_cifrada from cadastro.paciente x
          where x.id = p_paciente_id and exists (select 1 from publicacoes i where i.tipo = 'identidade' and i.exibir_idade)),
        'retorno', retorno,
        'publicacoes', coalesce(jsonb_agg(jsonb_build_object(
          'id', p.id, 'revisao_id', p.revisao_id, 'tipo', p.tipo, 'publicado_em', p.publicado_em,
          'conteudo', p.conteudo) order by p.inicio nulls first, p.publicado_em desc, p.id), '[]'::jsonb)
      ) into resposta from publicacoes p;
    else
      registro := (entrada->>'id')::uuid;
      revisao := (entrada->>'revisao_id')::uuid;
      tipo_entrada := entrada->>'tipo';
      tornar_visivel := (entrada->>'visivel')::boolean;
      comando_id := (entrada->>'comando_id')::uuid;
      versao_esperada := (entrada->>'versao_esperada')::integer;
      if registro is null or comando_id is null or versao_esperada is null
        or versao_esperada not between 0 and 2147483646
        or not coalesce(entrada->>'digest' ~ '^[A-Za-z0-9_-]{43}$', false)
        or tipo_entrada is null or tipo_entrada not in ('identidade','recado','compromisso','retirar') then
        erro := 'entrada_invalida'; exit executar;
      end if;
      chave_recibo := p_paciente_id::text || '/' || comando_id::text;
      -- Compartilhada com a troca e a substituição de Case Manager.
      perform 1 from cadastro.paciente p where p.id = p_paciente_id for update;
      if not found then
        erro := 'sem_permissao'; exit executar;
      end if;
      if perfil = 'profissional' then
        select a.id into vinculo from cadastro.acesso_paciente a
          where a.paciente_id = p_paciente_id and a.usuario_id = ator and a.revogada_em is null
          for share;
        if vinculo is null then
          erro := 'sem_permissao'; exit executar;
        end if;
      end if;
      -- O recibo responde ao reenvio do mesmo comando sem reaplicá-lo, mesmo que a
      -- publicação tenha sido editada ou retirada depois. Só o próprio ator o consulta.
      select q.digest_entrada, q.resultado_id, q.resultado_versao
        into digest_confirmado, resultado_recibo, versao_confirmada
      from operacao.requisicao q where q.ator_usuario_id = ator and q.operacao = acao
        and q.chave_idempotencia = chave_recibo;
      if found then
        if digest_confirmado is distinct from entrada->>'digest' or resultado_recibo is distinct from registro then
          erro := 'conflito_idempotencia'; exit executar;
        end if;
        return jsonb_build_object('id', registro, 'versao', versao_confirmada);
      end if;
      revisao := (entrada->>'revisao_id')::uuid;
      select p.tipo, p.autor_id, p.versao into tipo_registro, autor_registro, versao_atual
      from cadastro.portal_familia_publicacao p where p.id = registro and p.paciente_id = p_paciente_id
      for update;
      if tipo_entrada = 'retirar' and tipo_registro is null then
        erro := 'nao_encontrado'; exit executar;
      end if;
      if tipo_entrada <> 'retirar' and tipo_registro is not null and tipo_registro <> tipo_entrada then
        erro := 'entrada_invalida'; exit executar;
      end if;
      -- Identidade é do Administrador. O profissional vinculado mantém só o que publicou.
      if perfil = 'profissional' and (
        coalesce(tipo_registro, tipo_entrada) = 'identidade'
        or (tipo_registro in ('recado','compromisso') and autor_registro <> ator)
      ) then
        erro := 'sem_permissao'; exit executar;
      end if;
      if not exists (select 1 from auth_privado.sessoes() s where s.id = p_sessao_id and s.user_id = ator
        and (s.not_after is null or s.not_after > clock_timestamp())) then
        return '{"erro":{"codigo":"nao_autenticado"}}';
      end if;
      -- A versão vigente só volta a quem já passou pela alçada desta publicação.
      if coalesce(versao_atual, 0) <> versao_esperada then
        erro := 'conflito_versao'; versao_conflito := coalesce(versao_atual, 0); exit executar;
      end if;
      versao_confirmada := versao_esperada + 1;
      if tipo_entrada = 'retirar' then
        update cadastro.portal_familia_publicacao p set visivel = false, versao = versao_confirmada
          where p.id = registro and p.paciente_id = p_paciente_id;
        mutacao := 'api.retirar_publicacao_familia';
      elsif tipo_registro is null then
        insert into cadastro.portal_familia_publicacao
          (id,paciente_id,revisao_id,versao,autor_id,tipo,visivel,exibir_idade,inicio,conteudo)
        values (registro,p_paciente_id,revisao,versao_confirmada,ator,tipo_entrada,tornar_visivel,
          (entrada->>'exibir_idade')::boolean,(entrada->>'inicio')::timestamptz,entrada->'conteudo');
        mutacao := 'api.criar_publicacao_familia';
      else
        update cadastro.portal_familia_publicacao p set revisao_id = revisao, versao = versao_confirmada,
          autor_id = ator, visivel = tornar_visivel, exibir_idade = (entrada->>'exibir_idade')::boolean,
          inicio = (entrada->>'inicio')::timestamptz, conteudo = entrada->'conteudo',
          publicado_em = case when p.visivel or tornar_visivel then clock_timestamp()
            else p.publicado_em end
          where p.id = registro and p.paciente_id = p_paciente_id;
        mutacao := 'api.editar_publicacao_familia';
      end if;
      insert into operacao.requisicao
        (id, ator_usuario_id, operacao, chave_idempotencia, digest_entrada, estado, resultado_id, resultado_versao)
        values (gen_random_uuid(), ator, acao, chave_recibo, entrada->>'digest', 'confirmada', registro, versao_confirmada);
      insert into auditoria.evento
        (id, ator_usuario_id, acao, tipo_objeto, objeto_id, paciente_id, versao_objeto, resultado, request_id)
        values (gen_random_uuid(), ator, mutacao, 'publicacao_familia', registro, p_paciente_id,
          versao_confirmada, 'permitido', p_request_id);
      if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
      return jsonb_build_object('id', registro, 'versao', versao_confirmada);
    end if;
  end executar;

  if leitura and not exists (select 1 from auth_privado.sessoes() s
    where s.id = p_sessao_id and s.user_id = ator and (s.not_after is null or s.not_after > clock_timestamp())) then
    erro := 'nao_autenticado';
  end if;
  insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (gen_random_uuid(), ator, acao, 'paciente', case when erro is null then p_paciente_id end,
      case when erro is null then 'permitido' else 'negado' end, p_request_id);
  if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
  if erro = 'conflito_versao' then
    return jsonb_build_object('erro',jsonb_build_object('codigo',erro,'versao_atual',versao_conflito));
  end if;
  if erro is not null then return jsonb_build_object('erro',jsonb_build_object('codigo',erro)); end if;
  return resposta;
end $$;

revoke all on function api.acompanhamento_familia(uuid,uuid,uuid,jsonb) from public, anon, authenticated, service_role;
grant execute on function api.acompanhamento_familia(uuid,uuid,uuid,jsonb) to authenticated;
select set_config('role', current_setting('ffcmapp.acompanhamento_migrador'), true);
revoke create on schema api from ffcmapp_portal_familia_owner;
do $$
declare papel text;
begin
  foreach papel in array current_setting('ffcmapp.acompanhamento_owners')::text[] loop
    execute format('revoke %I from %I granted by %I', papel, current_user, current_user);
  end loop;
end $$;
commit;
