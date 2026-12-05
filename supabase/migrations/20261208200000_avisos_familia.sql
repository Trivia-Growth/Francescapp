-- FR-106: referências a publicações vigentes e marca de leitura individual de FR-072.
begin;
set local lock_timeout = '5s';

alter table cadastro.aviso_leitura drop constraint aviso_leitura_tipo_check;
alter table cadastro.aviso_leitura add constraint aviso_leitura_tipo_check
  check (tipo in ('passagem_sem_ciencia', 'pendencia_operacional', 'sinal_atencao_operacional',
    'relato_em_atencao', 'retorno_relato', 'documento_publicado', 'compromisso', 'plano_revisado'));

-- O dono do Portal já tem acesso aos metadados, sem acesso ao conteúdo cifrado.
-- A seleção da versão vigente precede o filtro de audiência para respeitar retiradas.
grant select (usuario_id, paciente_id, tipo, chave_origem), insert (usuario_id, paciente_id, tipo, chave_origem)
  on cadastro.aviso_leitura to ffcmapp_portal_familia_owner;
create policy avisos_familia_leitura on cadastro.aviso_leitura for select to ffcmapp_portal_familia_owner
  using (usuario_id = (select auth_privado.uid())
    and tipo in ('retorno_relato', 'documento_publicado', 'compromisso', 'plano_revisado')
    and exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = aviso_leitura.paciente_id
      and a.usuario_id = aviso_leitura.usuario_id and a.revogada_em is null));
create policy avisos_familia_marcar on cadastro.aviso_leitura for insert to ffcmapp_portal_familia_owner
  with check (usuario_id = (select auth_privado.uid())
    and tipo in ('retorno_relato', 'documento_publicado', 'compromisso', 'plano_revisado')
    and exists (select 1 from cadastro.acesso_paciente a where a.paciente_id = aviso_leitura.paciente_id
      and a.usuario_id = aviso_leitura.usuario_id and a.revogada_em is null)
    and exists (select 1 from public.usuario u where u.id = aviso_leitura.usuario_id
      and u.ativo and u.perfil = 'familia'));
create policy avisos_familia_auditoria on auditoria.evento for insert to ffcmapp_portal_familia_owner
  with check (tipo_objeto = 'paciente' and acao in ('api.listar_avisos_familia', 'api.marcar_aviso_familia_lido')
    and ((ator_usuario_id = (select auth_privado.uid()) and operador_restrito is null)
      or (ator_usuario_id is null and operador_restrito = 'sistema.auth_nativo' and resultado = 'negado')));

select set_config('ffcmapp.avisos_familia_migrador', current_user, true);
grant ffcmapp_portal_familia_owner to current_user with inherit false, set true granted by current_user;
grant create on schema api to ffcmapp_portal_familia_owner;
set local role ffcmapp_portal_familia_owner;

-- J9 publica esta origem depois da J8. A chamada é estática e fica atrás da
-- presença da assinatura exata e do grant ao owner do Portal.
create function api.origens_avisos_plano_familia(p_caso uuid)
returns table (origem_id uuid, versao integer, instante timestamptz)
language plpgsql stable security invoker set search_path = '' as $$
declare
  origem regprocedure := to_regprocedure('operacao.revisoes_plano_publicadas(uuid)');
begin
  if origem is null or not has_function_privilege(origem, 'execute') then
    return;
  end if;
  return query select r.origem_id, r.versao, r.instante
    from operacao.revisoes_plano_publicadas(p_caso) r;
end $$;

-- J5 fornece a origem e confere seu interruptor, a audiência e o vínculo.
create function api.origens_avisos_compromisso_familia(p_caso uuid)
returns table (origem_id uuid, versao integer, instante timestamptz)
language plpgsql stable security invoker set search_path = '' as $$
declare
  origem regprocedure := to_regprocedure('operacao.compromissos_avisos_familia(uuid)');
begin
  if origem is null or not has_function_privilege(origem, 'execute') then
    return;
  end if;
  return query select r.origem_id, r.versao, r.instante
    from operacao.compromissos_avisos_familia(p_caso) r;
end $$;

create function api.origens_avisos_familia(p_caso uuid, p_fontes text[])
returns table (tipo text, origem_id uuid, versao integer, instante timestamptz)
language sql stable security invoker set search_path = '' as $$
  select 'documento_publicado', v.documento_id, v.versao, v.criado_em
  from (
    select distinct on (x.documento_id) x.documento_id, x.versao, x.audiencia, x.estado, x.criado_em
    from cadastro.documento_caso_versao x
    where x.paciente_id = p_caso and 'ffcm.documentos.ativo' = any(p_fontes)
    order by x.documento_id, x.versao desc
  ) v
  where v.audiencia = 'equipe_e_familia' and v.estado = 'disponivel'
  union all
  select 'retorno_relato', r.id, v.versao, v.criado_em
  from cadastro.diario_registro r
  cross join lateral (
    select x.versao, x.audiencia, x.estado, x.responde_registro_id, x.criado_em
    from cadastro.diario_registro_versao x where x.diario_registro_id = r.id
    order by x.versao desc limit 1
  ) v
  join cadastro.diario_registro original on original.id = v.responde_registro_id
    and original.paciente_id = p_caso and original.tipo = 'relato_familiar'
    and original.autor_usuario_id = (select auth_privado.uid())
  where r.paciente_id = p_caso and r.tipo = 'evolucao_profissional'
    and 'ffcm.diario.ativo' = any(p_fontes)
    and v.estado in ('publicado', 'retificado') and v.audiencia = 'equipe_e_familia'
  union all
  select 'plano_revisado', r.origem_id, r.versao, r.instante
  from api.origens_avisos_plano_familia(p_caso) r
  where 'ffcm.plano.ativo' = any(p_fontes)
  union all
  select 'compromisso', r.origem_id, r.versao, r.instante
  from api.origens_avisos_compromisso_familia(p_caso) r;
$$;

create function api.avisos_familia(
  p_sessao_id uuid, p_request_id uuid, p_paciente_id uuid,
  p_tipo text default null, p_origem_id uuid default null, p_versao integer default null,
  p_antes_instante timestamptz default null, p_antes_tipo text default null, p_antes_origem_id uuid default null
) returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set timezone = 'UTC' set lock_timeout = '5s' as $$
declare
  ator uuid := auth_privado.uid();
  ator_auditado uuid;
  perfil text;
  sessao jsonb;
  fontes text[];
  erro text;
  resposta jsonb;
  gravar boolean := p_tipo is not null;
  gravou boolean := false;
  pode_marcar boolean;
  acao text := case when gravar then 'api.marcar_aviso_familia_lido' else 'api.listar_avisos_familia' end;
begin
  if p_request_id is null or p_paciente_id is null
    or (not gravar and (p_origem_id is not null or p_versao is not null))
    or (gravar and (p_tipo not in ('retorno_relato', 'documento_publicado', 'compromisso', 'plano_revisado')
      or p_origem_id is null or p_versao is null or p_versao < 1))
    or (p_antes_instante is null and (p_antes_tipo is not null or p_antes_origem_id is not null))
    or (p_antes_instante is not null and (not isfinite(p_antes_instante) or p_antes_tipo is null
      or p_antes_tipo not in ('retorno_relato', 'documento_publicado', 'compromisso', 'plano_revisado')
      or p_antes_origem_id is null)) then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;

  select array_agg(chave) into fontes from identidade.configuracao_sistema where valor = 'true'::jsonb;
  if not coalesce('ffcm.portal_familia.ativo' = any(fontes), false) then
    return '{"erro":{"codigo":"nao_encontrado"}}';
  end if;

  <<autorizar>>
  begin
    if ator is null or p_sessao_id is null or p_sessao_id::text is distinct from auth_privado.jwt()->>'session_id'
      or bloqueios_auth.travar(ator, p_sessao_id) is distinct from true
      or not exists (select 1 from auth_privado.sessoes() s where s.id = p_sessao_id and s.user_id = ator
        and (s.not_after is null or s.not_after > clock_timestamp())) then
      erro := 'nao_autenticado'; exit autorizar;
    end if;
    select u.perfil into perfil from public.usuario u where u.id = ator and u.ativo for share;
    if perfil is distinct from 'familia' then
      erro := 'sem_permissao'; exit autorizar;
    end if;
    perform 1 from cadastro.acesso_paciente a where a.paciente_id = p_paciente_id
      and a.usuario_id = ator and a.revogada_em is null for share;
    if not found then
      erro := 'sem_permissao'; exit autorizar;
    end if;
    sessao := api.consultar_sessao_nativa(gen_random_uuid());
    if sessao is null then
      sessao := api.consultar_sessao_familiar_nativa(gen_random_uuid());
    end if;
    if sessao->>'session_id' is distinct from p_sessao_id::text
      or sessao#>>'{usuario,id}' is distinct from ator::text
      or sessao#>>'{usuario,perfil}' is distinct from 'familia' then
      erro := 'nao_autenticado';
    end if;
  end autorizar;

  if erro is null then
    -- A autorização da origem, a marca e a página usam o mesmo snapshot.
    with origens as materialized (
      select * from api.origens_avisos_familia(p_paciente_id, fontes)
    ), alvo as (
      select * from origens where gravar and tipo = p_tipo
        and origem_id = p_origem_id and versao = p_versao
    ), marca as (
      insert into cadastro.aviso_leitura (usuario_id, tipo, chave_origem, paciente_id)
        select ator, tipo, origem_id::text || ':' || versao::text, p_paciente_id from alvo
        on conflict (usuario_id, tipo, chave_origem) do nothing
        returning 1
    ), marcados as (
      select a.*, l.usuario_id is not null
        or coalesce((a.tipo, a.origem_id, a.versao) = (p_tipo, p_origem_id, p_versao), false) as lido
      from origens a
      left join cadastro.aviso_leitura l on l.usuario_id = ator and l.paciente_id = p_paciente_id
        and l.tipo = a.tipo and l.chave_origem = a.origem_id::text || ':' || a.versao::text
    ), pagina as (
      select m.*, row_number() over (order by instante desc, tipo desc, origem_id desc) as posicao
      from marcados m
      where p_antes_instante is null
        or (instante, tipo, origem_id) < (p_antes_instante, p_antes_tipo, p_antes_origem_id)
      order by instante desc, tipo desc, origem_id desc limit 51
    )
    select jsonb_build_object(
      'itens', coalesce(jsonb_agg(to_jsonb(pagina) - 'posicao' order by posicao)
        filter (where posicao <= 50), '[]'::jsonb),
      'nao_lidos', (select count(*) from marcados where not lido),
      'proximo_cursor', (select jsonb_build_object('instante', instante, 'tipo', tipo, 'origem_id', origem_id)
        from pagina where posicao = 50 and exists (select 1 from pagina where posicao = 51))
    ), exists(select 1 from marca), exists(select 1 from alvo)
    into resposta, gravou, pode_marcar from pagina;

    if gravar and not pode_marcar then erro := 'sem_permissao'; end if;

    -- A expiração natural não depende da trava de revogação. Uma escrita vencida reverte.
    if not exists (select 1 from auth_privado.sessoes() s where s.id = p_sessao_id and s.user_id = ator
      and (s.not_after is null or s.not_after > clock_timestamp())) then
      if gravou then raise insufficient_privilege; end if;
      erro := 'nao_autenticado';
    end if;
  end if;

  if not gravar or gravou or erro is not null then
    select id into ator_auditado from public.usuario where id = ator;
    insert into auditoria.evento
      (id, ator_usuario_id, operador_restrito, acao, tipo_objeto, objeto_id, resultado, request_id)
      values (gen_random_uuid(), ator_auditado, case when ator_auditado is null then 'sistema.auth_nativo' end,
        acao, 'paciente', case when erro is null then p_paciente_id end,
        case when erro is null then 'permitido' else 'negado' end, p_request_id);
  end if;
  if erro is not null then return jsonb_build_object('erro', jsonb_build_object('codigo', erro)); end if;
  return resposta;
end $$;

revoke all on function api.origens_avisos_familia(uuid,text[]),
  api.origens_avisos_plano_familia(uuid),
  api.origens_avisos_compromisso_familia(uuid),
  api.avisos_familia(uuid,uuid,uuid,text,uuid,integer,timestamptz,text,uuid) from public, anon, authenticated, service_role;
grant execute on function api.avisos_familia(uuid,uuid,uuid,text,uuid,integer,timestamptz,text,uuid) to authenticated;

select set_config('role', current_setting('ffcmapp.avisos_familia_migrador'), true);
revoke create on schema api from ffcmapp_portal_familia_owner;
revoke ffcmapp_portal_familia_owner from current_user granted by current_user;
commit;
