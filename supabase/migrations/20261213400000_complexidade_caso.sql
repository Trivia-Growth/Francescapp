-- FR-118 · A classificação é operacional. A justificativa cifrada fica restrita à Gestão do caso.
begin;
set local lock_timeout = '5s';

insert into identidade.configuracao_sistema
  (id, chave, valor, tipo, rotulo, descricao, exposicao, minimo, maximo)
select gen_random_uuid(), 'ffcm.complexidade.pesos.' || nivel, to_jsonb(peso),
  'numero', 'Peso da complexidade ' || lower(rotulo),
  'Pontos por caso deste nível na carga ponderada da Central.', 'servidor', 1, 100
from (values ('baixa', 'Baixa', 1), ('moderada', 'Moderada', 2), ('intensiva', 'Intensiva', 3))
  as pesos(nivel, rotulo, peso);

create table cadastro.complexidade_caso (
  id uuid not null unique,
  paciente_id uuid not null references cadastro.paciente(id),
  versao integer not null check (versao > 0),
  nivel text not null check (nivel in ('baixa', 'moderada', 'intensiva')),
  justificativa jsonb not null check (jsonb_typeof(justificativa) = 'object'),
  registrada_em timestamptz not null default statement_timestamp(),
  ator_usuario_id uuid not null references public.usuario(id),
  auditoria_id uuid not null references auditoria.evento(id),
  primary key (paciente_id, versao)
);
alter table cadastro.complexidade_caso enable row level security;
alter table cadastro.complexidade_caso force row level security;
revoke all on cadastro.complexidade_caso from public, anon, authenticated, service_role;

create role ffcmapp_complexidade_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_complexidade_owner to current_user with inherit false, set true;
grant usage, create on schema api to ffcmapp_complexidade_owner;
grant usage on schema auth_privado, operacao, cadastro, auditoria to ffcmapp_complexidade_owner;
grant execute on function auth_privado.uid(), cadastro.gere_caso(uuid, uuid) to ffcmapp_complexidade_owner;
grant select, insert on cadastro.complexidade_caso to ffcmapp_complexidade_owner;
grant select (id), update (id) on cadastro.paciente to ffcmapp_complexidade_owner;
grant select (paciente_id, situacao, versao) on cadastro.acompanhamento_caso to ffcmapp_complexidade_owner;
grant select (paciente_id, usuario_id, revogada_em), update (revogada_em)
  on cadastro.acesso_paciente to ffcmapp_complexidade_owner;
grant insert (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id, rota)
  on auditoria.evento to ffcmapp_complexidade_owner;

create policy complexidade_paciente_leitura on cadastro.paciente for select to ffcmapp_complexidade_owner
  using (cadastro.gere_caso((select auth_privado.uid()), id));
create policy complexidade_paciente_trava on cadastro.paciente for update to ffcmapp_complexidade_owner
  using (true) with check (false);
create policy complexidade_acesso_leitura on cadastro.acesso_paciente for select to ffcmapp_complexidade_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null);
create policy complexidade_acesso_trava on cadastro.acesso_paciente for update to ffcmapp_complexidade_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null) with check (false);
create policy complexidade_acompanhamento on cadastro.acompanhamento_caso for select to ffcmapp_complexidade_owner
  using (cadastro.gere_caso((select auth_privado.uid()), paciente_id));
create policy complexidade_leitura on cadastro.complexidade_caso for select to ffcmapp_complexidade_owner
  using (cadastro.gere_caso((select auth_privado.uid()), paciente_id));
create policy complexidade_gravacao on cadastro.complexidade_caso for insert to ffcmapp_complexidade_owner
  with check (ator_usuario_id = (select auth_privado.uid()) and cadastro.gere_caso(ator_usuario_id, paciente_id));
create policy complexidade_auditoria on auditoria.evento for insert to ffcmapp_complexidade_owner
  with check (ator_usuario_id = (select auth_privado.uid()) and tipo_objeto = 'paciente'
    and acao in ('api.complexidade_caso.consultar', 'api.complexidade_caso.classificar'));

-- O dono da Central recebe somente os três atributos necessários à soma.
grant select (paciente_id, versao, nivel) on cadastro.complexidade_caso to ffcmapp_central_atencao_owner;
create policy complexidade_carga on cadastro.complexidade_caso for select to ffcmapp_central_atencao_owner
  using (true);
create policy complexidade_pesos on identidade.configuracao_sistema for select to ffcmapp_central_atencao_owner
  using (chave in ('ffcm.complexidade.pesos.baixa', 'ffcm.complexidade.pesos.moderada',
    'ffcm.complexidade.pesos.intensiva'));

select set_config('ffcmapp.b5_migrador', current_user, true);
do $$
begin
  if not pg_has_role(current_user, 'ffcmapp_central_atencao_owner', 'SET') then
    if exists (select 1 from pg_auth_members where roleid = 'ffcmapp_central_atencao_owner'::regrole
      and member = current_user::regrole and grantor = current_user::regrole) then
      raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET';
    end if;
    execute format('grant ffcmapp_central_atencao_owner to %I with inherit false, set true granted by %I',
      current_user, current_user);
    perform set_config('ffcmapp.b5_membro_temporario', 'true', true);
  end if;
end $$;
grant create on schema operacao to ffcmapp_central_atencao_owner;
set local role ffcmapp_central_atencao_owner;
grant execute on function operacao.central_admitir(uuid,uuid,jsonb,text,text[]) to ffcmapp_complexidade_owner;

-- Aplica só o delta da carga, preservando os demais indicadores e os atributos da função.
do $$
declare
  alvo constant regprocedure := 'operacao.indicadores_operacao(uuid,uuid,jsonb)'::regprocedure;
  corpo text := (select prosrc from pg_proc where oid = alvo);
  novo text := corpo;
  trecho record;
begin
  for trecho in select * from (values
    ($antes$      from jsonb_array_elements(atencao) m
    ), carga as (
      select r.responsavel, count(*) as casos, count(k.paciente_id) as em_atencao,
        count(*) filter (where k.pendencia) as com_pendencia_vencida
      from responsaveis r left join marcados k on k.paciente_id = r.id$antes$,
     $depois$      from jsonb_array_elements(atencao) m
    ), pesos as (
      select padrao.nivel, coalesce((c.valor #>> '{}')::numeric, padrao.peso) as peso
      from (values ('baixa', 1), ('moderada', 2), ('intensiva', 3)) as padrao(nivel, peso)
      left join identidade.configuracao_sistema c
        on c.chave = 'ffcm.complexidade.pesos.' || padrao.nivel
    ), responsaveis_ponderados as (
      select r.*, p.peso
      from responsaveis r
      left join lateral (select c.nivel from cadastro.complexidade_caso c where c.paciente_id = r.id
        order by c.versao desc limit 1) atual on true
      join pesos p on p.nivel = coalesce(atual.nivel, 'baixa')
    ), carga as (
      select r.responsavel, count(*) as casos, count(k.paciente_id) as em_atencao,
        count(*) filter (where k.pendencia) as com_pendencia_vencida, sum(r.peso) as carga_ponderada
      from responsaveis_ponderados r left join marcados k on k.paciente_id = r.id$depois$),
    ($antes$      'carteira', jsonb_build_object(
        'casos_sem_responsavel', (select count(*) from responsaveis r where r.responsavel is null),
        'sem_responsavel_em_atencao', (select count(*) from responsaveis r$antes$,
     $depois$      'carteira', jsonb_build_object(
        'pesos_complexidade', (select jsonb_object_agg(nivel, peso) from pesos),
        'casos_sem_responsavel', (select count(*) from responsaveis r where r.responsavel is null),
        'carga_sem_responsavel', (select coalesce(sum(r.peso), 0) from responsaveis_ponderados r
          where r.responsavel is null),
        'sem_responsavel_em_atencao', (select count(*) from responsaveis r$depois$),
    ($antes$            'com_pendencia_vencida', c.com_pendencia_vencida,$antes$,
     $depois$            'com_pendencia_vencida', c.com_pendencia_vencida, 'carga_ponderada', c.carga_ponderada,$depois$)
  ) as trechos(antes, depois) loop
    if length(novo) - length(replace(novo, trecho.antes, '')) <> length(trecho.antes) then
      raise exception 'ANCORA_NAO_UNICA_INDICADORES_OPERACAO';
    end if;
    novo := replace(novo, trecho.antes, trecho.depois);
  end loop;
  execute replace(pg_get_functiondef(alvo), corpo, novo);
end $$;

reset role;
revoke create on schema operacao from ffcmapp_central_atencao_owner;
set local role ffcmapp_complexidade_owner;

create function api.complexidade_caso(p_sessao_id uuid, p_request_id uuid, p_operacao text, p_comando jsonb)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
declare
  ator uuid := auth_privado.uid();
  acao text := 'api.complexidade_caso.' || p_operacao;
  entrada jsonb := p_comando->'entrada';
  admissao jsonb;
  recusa text;
  gravar boolean := p_operacao = 'classificar';
  paciente uuid;
  situacao text;
  id_versao uuid;
  versao_esperada integer;
  nivel text;
  justificativa jsonb;
  atual cadastro.complexidade_caso%rowtype;
  evento uuid := gen_random_uuid();
begin
  if p_operacao is null or p_operacao not in ('consultar','classificar') then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  admissao := operacao.central_admitir(p_sessao_id, p_request_id, p_comando, acao,
    case when gravar then array['paciente_id','id','versao','nivel','justificativa'] else array['paciente_id'] end);
  recusa := admissao->>'erro';
  if recusa is not null then return jsonb_build_object('erro', jsonb_build_object('codigo', recusa)); end if;

  begin
    paciente := (entrada->>'paciente_id')::uuid;
    if gravar then
      id_versao := (entrada->>'id')::uuid;
      versao_esperada := (entrada->>'versao')::integer;
      nivel := entrada->>'nivel';
      justificativa := entrada->'justificativa';
    end if;
  exception when invalid_text_representation or numeric_value_out_of_range then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end;
  if paciente is null or (gravar and (
    id_versao is null or versao_esperada is null or versao_esperada not between 0 and 2147483646
    or nivel is null or nivel not in ('baixa','moderada','intensiva')
    or jsonb_typeof(justificativa) is distinct from 'object'
  )) then return '{"erro":{"codigo":"entrada_invalida"}}'; end if;

  if gravar then
    perform 1 from cadastro.paciente p where p.id = paciente for update;
  else
    perform 1 from cadastro.paciente p where p.id = paciente;
  end if;
  if not found then recusa := 'sem_permissao'; end if;
  if recusa is null and gravar and admissao->>'perfil' <> 'administrador' then
    perform 1 from cadastro.acesso_paciente a where a.paciente_id = paciente for share;
    if not found then recusa := 'sem_permissao'; end if;
  end if;
  if recusa is null and not cadastro.gere_caso(ator, paciente) then recusa := 'sem_permissao'; end if;
  if recusa is null then
    select a.situacao into situacao from cadastro.acompanhamento_caso a
      where a.paciente_id = paciente order by a.versao desc limit 1;
    if gravar and (coalesce(situacao, 'ativo') <> 'ativo'
      or (entrada#>>'{atestado,expira_em}')::timestamptz <= clock_timestamp()) then
      recusa := 'sem_permissao';
    else
      select c.* into atual from cadastro.complexidade_caso c
        where c.paciente_id = paciente order by c.versao desc limit 1;
      if gravar and versao_esperada <> coalesce(atual.versao, 0) then recusa := 'conflito_versao'; end if;
    end if;
  end if;

  insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id, rota)
    values (evento, ator, acao, 'paciente', case when recusa is null then paciente end,
      case when recusa is null then 'permitido' else 'negado' end, p_request_id,
      case when gravar then 'POST' else 'GET' end || ' /api/complexidade-caso');
  if recusa is not null then return jsonb_build_object('erro', jsonb_build_object('codigo', recusa)); end if;

  if gravar then
    insert into cadastro.complexidade_caso (id, paciente_id, versao, nivel, justificativa, ator_usuario_id, auditoria_id)
      values (id_versao, paciente, versao_esperada + 1, nivel, justificativa, ator, evento) returning * into atual;
  end if;
  return jsonb_build_object('id', atual.id, 'versao', coalesce(atual.versao, 0), 'nivel', atual.nivel,
    'justificativa', atual.justificativa, 'registrada_em', atual.registrada_em,
    'editavel', coalesce(situacao, 'ativo') = 'ativo');
end $$;

revoke all on function api.complexidade_caso(uuid,uuid,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function api.complexidade_caso(uuid,uuid,text,jsonb) to authenticated;
reset role;
revoke create on schema api from ffcmapp_complexidade_owner;
revoke ffcmapp_complexidade_owner from current_user;
do $$
begin
  if current_setting('ffcmapp.b5_membro_temporario', true) = 'true' then
    execute format('revoke ffcmapp_central_atencao_owner from %I granted by %I', current_user, current_user);
  end if;
end $$;
commit;
