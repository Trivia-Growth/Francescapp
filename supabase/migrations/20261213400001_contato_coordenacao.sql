-- FR-116 · O contato é uma evolução versionada do Diário com área reservada.
begin;
set local lock_timeout = '5s';

update identidade.configuracao_sistema
set valor = valor || '["Coordenação do caso"]'::jsonb
where chave = 'ffcm.diario.areas_sintese' and tipo = 'lista'
  and not valor @> '["Coordenação do caso"]'::jsonb;

update identidade.configuracao_sistema
set valor = valor || '["Contato de coordenação | Coordenação do caso | Registre o que foi alinhado e o próximo passo."]'::jsonb
where chave = 'ffcm.registro.modelos' and tipo = 'lista';

-- A audiência de uma evolução de coordenação continua interna em todas as versões.
-- O Diário já serializa suas versões no paciente; a primeira fixa a classificação.
create function cadastro.guardar_audiencia_contato_coordenacao() returns trigger
language plpgsql set search_path = '' as $$
declare
  primeira_area text;
  area_contato constant text := 'Coordenação do caso';
begin
  if new.versao > 1 then
    select v.area into primeira_area from cadastro.diario_registro_versao v
      where v.diario_registro_id = new.diario_registro_id and v.versao = 1;
    if (primeira_area is not distinct from area_contato) <>
       (new.area is not distinct from area_contato) then
      raise exception using errcode='42501', message='AUDIENCIA_CONTATO_COORDENACAO';
    end if;
  end if;
  if new.area = area_contato and (
    new.audiencia is distinct from 'equipe' or new.retorno_solicitado or new.responde_registro_id is not null
  ) then
    raise exception using errcode='42501', message='AUDIENCIA_CONTATO_COORDENACAO';
  end if;
  return new;
end $$;
revoke all on function cadastro.guardar_audiencia_contato_coordenacao() from public, anon, authenticated, service_role;
create trigger audiencia_contato_coordenacao before insert on cadastro.diario_registro_versao
for each row execute function cadastro.guardar_audiencia_contato_coordenacao();

create role ffcmapp_contato_coordenacao_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_contato_coordenacao_owner to current_user with inherit false, set true;
grant usage, create on schema api to ffcmapp_contato_coordenacao_owner;
grant usage on schema auth_privado, bloqueios_auth, cadastro, identidade to ffcmapp_contato_coordenacao_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt(), bloqueios_auth.travar(uuid,uuid)
  to ffcmapp_contato_coordenacao_owner;
grant select (paciente_id, usuario_id, revogada_em), update (revogada_em)
  on cadastro.acesso_paciente to ffcmapp_contato_coordenacao_owner;
grant select (chave, valor) on identidade.configuracao_sistema to ffcmapp_contato_coordenacao_owner;
create policy contato_configuracao on identidade.configuracao_sistema for select to ffcmapp_contato_coordenacao_owner
  using (chave in ('ffcm.diario.ativo', 'ffcm.tarefas.ativas', 'ffcm.tarefas.escrita_ativa', 'ffcm.tarefas.barreira_ativa'));
grant select (id), update (id) on cadastro.paciente to ffcmapp_contato_coordenacao_owner;
create policy contato_paciente on cadastro.paciente for select to ffcmapp_contato_coordenacao_owner
  using (exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = paciente.id));
create policy contato_paciente_trava on cadastro.paciente for update to ffcmapp_contato_coordenacao_owner
  using (true) with check (false);
create policy contato_vinculo on cadastro.acesso_paciente for select to ffcmapp_contato_coordenacao_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null);
create policy contato_vinculo_trava on cadastro.acesso_paciente for update to ffcmapp_contato_coordenacao_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null) with check (false);

do $$
declare alvo record; migrador text := current_user; tinha_set boolean;
begin
  for alvo in select * from (values
      ('ffcmapp_diario_owner','api.diario_privado(jsonb)'),
      ('ffcmapp_tarefa_owner','api.tarefa_cuidado_privado(jsonb)')
    ) as alvos(dono, assinatura) loop
    tinha_set := pg_has_role(migrador, alvo.dono, 'SET');
    if not tinha_set then
      if exists (select 1 from pg_auth_members where roleid = alvo.dono::regrole
        and member = migrador::regrole and grantor = migrador::regrole) then
        raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET';
      end if;
      execute format('grant %I to %I with inherit false, set true granted by %I', alvo.dono, migrador, migrador);
    end if;
    perform set_config('role', alvo.dono, true);
    execute format('grant execute on function %s to ffcmapp_contato_coordenacao_owner', alvo.assinatura);
    perform set_config('role', migrador, true);
    if not tinha_set then
      execute format('revoke %I from %I granted by %I', alvo.dono, migrador, migrador);
    end if;
  end loop;
end $$;

set local role ffcmapp_contato_coordenacao_owner;
-- As filhas validam suas assinaturas, identidade, sessão, vínculo e reserva. O
-- invólucro restringe a composição a uma evolução interna e uma tarefa nova
-- do mesmo caso, pedido e chave. Qualquer recusa reverte ambas as mutações.
create function api.registrar_contato_coordenacao(p_diario jsonb, p_tarefa jsonb)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on set lock_timeout = '5s' as $$
declare
  diario jsonb := p_diario->'entrada';
  tarefa jsonb := p_tarefa->'entrada';
  resposta jsonb;
  tarefa_id jsonb := diario->'tarefa_id';
  codigo text;
  ator uuid := auth_privado.uid();
  sessao uuid;
  paciente uuid;
begin
  if jsonb_typeof(diario) is distinct from 'object'
    or diario#>>'{atestado,operacao}' is distinct from 'api.gravar_diario'
    or diario->>'tipo' is distinct from 'evolucao_profissional'
    or diario->>'estado' is distinct from 'publicado'
    or diario->>'audiencia' is distinct from 'equipe'
    or diario->>'versao_esperada' is distinct from '0'
    or diario->>'area' is distinct from 'Coordenação do caso'
    or diario->'atencao' is distinct from 'false'::jsonb
    or diario->'retorno_solicitado' is distinct from 'false'::jsonb
    or diario ? 'responde_registro_id'
    or (tarefa_id is not null) <> (p_tarefa is not null) then
    return '{"erro":{"codigo":"sem_permissao"}}';
  end if;
  if p_tarefa is not null and (
    jsonb_typeof(tarefa) is distinct from 'object'
    or tarefa#>>'{atestado,operacao}' is distinct from 'api.gravar_tarefa_cuidado'
    or tarefa->>'versao_esperada' is distinct from '0'
    or tarefa->'tarefa_id' is distinct from tarefa_id
    or tarefa->'paciente_id' is distinct from diario->'paciente_id'
    or tarefa->'request_id' is distinct from diario->'request_id'
    or tarefa->'chave_idempotencia' is distinct from diario->'chave_idempotencia'
  ) then return '{"erro":{"codigo":"sem_permissao"}}'; end if;

  begin
    sessao := (auth_privado.jwt()->>'session_id')::uuid;
    paciente := (diario->>'paciente_id')::uuid;
  exception when invalid_text_representation then
    return '{"erro":{"codigo":"sem_permissao"}}';
  end;
  if ator is null or sessao is null or paciente is null
    or bloqueios_auth.travar(ator, sessao) is distinct from true then
    return '{"erro":{"codigo":"sem_permissao"}}';
  end if;
  if not exists (select 1 from identidade.configuracao_sistema
    where chave = 'ffcm.diario.ativo' and valor = 'true'::jsonb)
    or (p_tarefa is not null and 3 <> (select count(*) from identidade.configuracao_sistema
      where chave in ('ffcm.tarefas.ativas', 'ffcm.tarefas.escrita_ativa', 'ffcm.tarefas.barreira_ativa')
        and valor = 'true'::jsonb)) then
    return '{"erro":{"codigo":"servico_indisponivel"}}';
  end if;
  -- Auth → paciente → vínculo, como na revogação. A tarefa e o Diário
  -- reutilizam as travas dentro da mesma transação.
  perform 1 from cadastro.paciente p where p.id = paciente for update;
  if not found then return '{"erro":{"codigo":"sem_permissao"}}'; end if;
  perform 1 from cadastro.acesso_paciente a where a.paciente_id = paciente for share;
  if not found then return '{"erro":{"codigo":"sem_permissao"}}'; end if;

  begin
    if p_tarefa is not null then
      resposta := api.tarefa_cuidado_privado(p_tarefa);
      if resposta->>'ok' is distinct from 'true' then
        raise exception using errcode = 'PZ014', message = 'CONTATO_RECUSADO',
          detail = coalesce(resposta#>>'{erro,codigo}', 'servico_indisponivel');
      end if;
    end if;
    resposta := api.diario_privado(p_diario);
    if resposta->>'ok' is distinct from 'true' then
      raise exception using errcode = 'PZ014', message = 'CONTATO_RECUSADO',
        detail = coalesce(resposta#>>'{erro,codigo}', 'servico_indisponivel');
    end if;
    return jsonb_build_object('diario_registro_id', resposta#>>'{dados,diario_registro_id}',
      'tarefa_id', tarefa_id);
  exception
    when sqlstate 'PZ014' then
      get stacked diagnostics codigo = pg_exception_detail;
      return jsonb_build_object('erro', jsonb_build_object('codigo', codigo));
    when insufficient_privilege then
      if sqlerrm = 'RESERVA_INVALIDA' then
        return '{"erro":{"codigo":"conflito"}}';
      end if;
      return '{"erro":{"codigo":"sem_permissao"}}';
    when invalid_parameter_value then
      return '{"erro":{"codigo":"entrada_invalida"}}';
  end;
end $$;
revoke all on function api.registrar_contato_coordenacao(jsonb,jsonb) from public, anon, authenticated, service_role;
grant execute on function api.registrar_contato_coordenacao(jsonb,jsonb) to authenticated;
reset role;
revoke create on schema api from ffcmapp_contato_coordenacao_owner;
revoke ffcmapp_contato_coordenacao_owner from current_user;
commit;
