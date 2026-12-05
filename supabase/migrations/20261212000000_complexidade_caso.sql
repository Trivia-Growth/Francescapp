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

create or replace function operacao.indicadores_operacao(p_sessao_id uuid, p_request_id uuid, p_comando jsonb)
returns jsonb
language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  admissao jsonb := operacao.central_admitir(p_sessao_id, p_request_id, p_comando,
    'api.operacao_indicadores', array[]::text[]);
  ator uuid := auth_privado.uid();
  recusa text := admissao->>'erro';
  hoje date := (statement_timestamp() at time zone 'America/Sao_Paulo')::date;
  alcance uuid[];
  atencao jsonb;
  inicio timestamptz;
  fim timestamptz;
  dados jsonb;
begin
  -- Indicadores de toda a operação: somente a Administradora.
  if recusa is null and admissao->>'perfil' is distinct from 'administrador' then recusa := 'sem_permissao'; end if;
  if recusa is null then
    inicio := hoje::timestamp at time zone 'America/Sao_Paulo';
    fim := (hoje + 1)::timestamp at time zone 'America/Sao_Paulo';
    -- B1 (FR-114) reaproveita a regra única sobre os casos ativos.
    select array_agg(p.id) into alcance from (select p.id from cadastro.paciente p order by p.id limit 2001) p;
    if cardinality(alcance) > 2000 then recusa := 'limite_excedido'; end if;
  end if;
  if recusa is null then
    atencao := operacao.motivos_atencao(coalesce(alcance, '{}'));
    with situacoes as (
      select p.id, (select s.situacao from cadastro.acompanhamento_caso s where s.paciente_id = p.id
        order by s.versao desc limit 1) as situacao
      from cadastro.paciente p
    ), etapas as (
      select (select e.etapa from cadastro.etapa_caso_transicao e where e.paciente_id = s.id
        order by e.versao desc limit 1) as etapa
      from situacoes s where coalesce(s.situacao, 'ativo') not in ('encerrado', 'transferido')
    ), responsaveis as (
      select s.id, (select a.responsavel_usuario_id from cadastro.acompanhamento_caso a
        where a.paciente_id = s.id order by a.versao desc limit 1) as responsavel
      from situacoes s where coalesce(s.situacao, 'ativo') not in ('encerrado', 'transferido')
    ), marcados as (
      select (m->>'paciente_id')::uuid as paciente_id,
        (m->'motivos') @> '[{"motivo":"pendencia_vencida"}]'::jsonb as pendencia
      from jsonb_array_elements(atencao) m
    ), pesos as (
      select chave, (valor #>> '{}')::numeric as peso from identidade.configuracao_sistema
      where chave in ('ffcm.complexidade.pesos.baixa', 'ffcm.complexidade.pesos.moderada',
        'ffcm.complexidade.pesos.intensiva')
    ), responsaveis_ponderados as (
      select r.*, coalesce(p.peso, 1) as peso
      from responsaveis r
      left join lateral (select c.nivel from cadastro.complexidade_caso c where c.paciente_id = r.id
        order by c.versao desc limit 1) atual on true
      left join pesos p on p.chave = 'ffcm.complexidade.pesos.' || atual.nivel
    ), carga as (
      select r.responsavel, count(*) as casos, count(k.paciente_id) as em_atencao,
        count(*) filter (where k.pendencia) as com_pendencia_vencida, sum(r.peso) as carga_ponderada
      from responsaveis_ponderados r left join marcados k on k.paciente_id = r.id
      where r.responsavel is not null group by r.responsavel
      order by count(k.paciente_id) desc, count(*) desc, r.responsavel limit 100
    ), pedidos as (
      -- B2 (FR-115): relato familiar vigente com retorno solicitado, em caso ativo.
      select r.id, r.criado_em from cadastro.diario_registro r
      cross join lateral (select x.estado, x.retorno_solicitado from cadastro.diario_registro_versao x
        where x.diario_registro_id = r.id order by x.versao desc limit 1) v
      where r.tipo = 'relato_familiar' and v.estado in ('publicado', 'retificado') and v.retorno_solicitado
        and r.paciente_id in (select s.id from responsaveis s)
    ), respostas as (
      select v.responde_registro_id as relato, min((select min(y.criado_em) from cadastro.diario_registro_versao y
        where y.diario_registro_id = e.id and y.estado in ('publicado', 'retificado'))) as respondido_em
      from cadastro.diario_registro e
      cross join lateral (select x.estado, x.audiencia, x.responde_registro_id from cadastro.diario_registro_versao x
        where x.diario_registro_id = e.id order by x.versao desc limit 1) v
      where e.tipo = 'evolucao_profissional' and v.estado in ('publicado', 'retificado')
        and v.audiencia = 'equipe_e_familia' and v.responde_registro_id in (select p.id from pedidos p)
      group by v.responde_registro_id
    ), tempos as (
      select extract(epoch from (r.respondido_em - p.criado_em)) / 86400 as dias
      from pedidos p join respostas r on r.relato = p.id
      where r.respondido_em >= statement_timestamp() - interval '30 days'
    ), escala as (
      select e.inicio_previsto from cadastro.turno_escala_versao e
      where e.inicio_previsto >= inicio and e.inicio_previsto < fim
        and not exists (select 1 from cadastro.turno_escala_versao seguinte
          where seguinte.escala_id = e.escala_id and seguinte.versao > e.versao)
    )
    select jsonb_build_object(
      'data', to_char(hoje, 'YYYY-MM-DD'),
      'casos', jsonb_build_object(
        'total', (select count(*) from situacoes),
        'por_situacao', (select coalesce(jsonb_object_agg(x.situacao, x.n), '{}'::jsonb) from (
          select s.situacao, count(*) as n from situacoes s where s.situacao is not null group by s.situacao) x),
        'sem_situacao', (select count(*) from situacoes s where s.situacao is null),
        'por_etapa', case when exists (select 1 from identidade.configuracao_sistema c
            where c.chave = 'ffcm.etapas_caso.ativo' and c.valor = 'true'::jsonb)
          then (select coalesce(jsonb_object_agg(x.etapa, x.n), '{}'::jsonb) from (
            select e.etapa, count(*) as n from etapas e where e.etapa is not null group by e.etapa) x) end),
      'turnos', jsonb_build_object(
        'previstos_hoje', (select count(*) from escala),
        -- Plantão noturno segue em andamento; "não encerrado" é o aberto há mais de 24 h.
        'em_andamento', (select count(*) from cadastro.turno t where t.situacao = 'aberto'
          and t.aberto_em >= statement_timestamp() - interval '24 hours'),
        'encerrados_hoje', (select count(*) from cadastro.turno t
          where t.situacao = 'encerrado' and t.encerrado_em >= inicio and t.encerrado_em < fim),
        'nao_encerrados', (select count(*) from cadastro.turno t where t.situacao = 'aberto'
          and t.aberto_em < statement_timestamp() - interval '24 hours')),
      'familia', jsonb_build_object(
        'aguardando', (select count(*) from pedidos p where not exists (select 1 from respostas r where r.relato = p.id)),
        'mais_antigo', (select to_char(min(p.criado_em at time zone 'America/Sao_Paulo'), 'YYYY-MM-DD') from pedidos p
          where not exists (select 1 from respostas r where r.relato = p.id)),
        'respondidos_30d', (select count(*) from tempos),
        'mediana_dias_30d', (select round((percentile_cont(0.5) within group (order by t.dias))::numeric, 1)
          from tempos t)),
      'carteira', jsonb_build_object(
        'casos_sem_responsavel', (select count(*) from responsaveis r where r.responsavel is null),
        'carga_sem_responsavel', (select coalesce(sum(r.peso), 0) from responsaveis_ponderados r
          where r.responsavel is null),
        'sem_responsavel_em_atencao', (select count(*) from responsaveis r
          join marcados k on k.paciente_id = r.id where r.responsavel is null),
        'responsaveis', (select coalesce(jsonb_agg(jsonb_build_object(
            'responsavel_id', c.responsavel, 'casos', c.casos, 'em_atencao', c.em_atencao,
            'com_pendencia_vencida', c.com_pendencia_vencida, 'carga_ponderada', c.carga_ponderada,
            'nome', case when g.operacao_id is not null
              then jsonb_build_object('id', g.operacao_id, 'campo', 'nome', 'conteudo', g.nome_cifrado)
              when q.id is not null then jsonb_build_object('id', q.id, 'campo', 'email', 'conteudo', q.email_cifrado) end
          ) order by c.em_atencao desc, c.casos desc, c.responsavel), '[]'::jsonb)
          from carga c
          left join lateral (select x.operacao_id, x.nome_cifrado from identidade.acesso_gerenciado x
            where x.usuario_id = c.responsavel and x.estado = 'ativo' order by x.operacao_id limit 1) g on true
          left join lateral (select x.id, x.email_cifrado from identidade.concessao_equipe x
            where g.operacao_id is null and x.usuario_id = c.responsavel and x.estado = 'vinculada'
              and x.metodo = 'google_workspace' order by x.id limit 1) q on true))
    ) into dados;
  end if;
  if ator is not null and recusa is distinct from 'nao_autenticado' then
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, resultado, request_id, rota)
      values (gen_random_uuid(), ator, 'api.operacao_indicadores', 'operacao',
        case when recusa is null then 'permitido' else 'negado' end, p_request_id, 'GET /api/operacao/indicadores');
  end if;
  if recusa is not null then return jsonb_build_object('erro', jsonb_build_object('codigo', recusa)); end if;
  return dados;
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
