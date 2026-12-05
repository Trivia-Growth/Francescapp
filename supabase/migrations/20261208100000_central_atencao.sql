-- J3 (FR-100, FR-101): regra de atenção num único lugar e indicadores da Central.
--
-- Decisões do solicitante (04/12/2026) e defaults da coordenação aplicados aqui:
-- 1. Caso pede atenção por pendência vencida, plano vencido, família sem retorno ou nenhum
--    registro há X dias. X nasce em 7 (`ffcm.atencao.dias_sem_registro`), entre 1 e 90, e a
--    Administradora o ajusta em Configuração, com versão e auditoria do catálogo existente.
-- 2. `plano_vencido` só existe com J9; até lá o motivo fica ausente, não falso.
-- 3. "Registro" é evolução da equipe vigente (publicada ou retificada) no Diário ou turno
--    encerrado. O relato da família não conta: o silêncio medido é o da equipe.
-- 4. "Família sem retorno" é relato familiar vigente com retorno solicitado e sem evolução
--    vigente da equipe, com audiência familiar, respondendo a ele.
-- 5. A Central não lê nem devolve nenhum valor financeiro.
--
-- Só metadados operacionais e envelopes de nome entram: nenhum conteúdo do Diário, motivo
-- ou texto clínico é lido. O papel dono é exclusivo destas funções e não inicia sessão.
-- Reversão: drop das funções `api.`/`operacao.` abaixo, das policies e do papel; a chave de
-- configuração pode ficar (ninguém mais a lê).
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.central_migrador', current_user, true);

insert into identidade.configuracao_sistema
  (id, chave, valor, tipo, rotulo, descricao, exposicao, minimo, maximo)
values (gen_random_uuid(), 'ffcm.atencao.dias_sem_registro', '7', 'numero',
  'Dias sem registro para pedir atenção',
  'Na Central, um caso sem evolução da equipe no Diário nem turno encerrado há mais dias que este número aparece em "Pedem atenção". É regra operacional, não avaliação clínica.',
  'servidor', 1, 90)
on conflict (chave) do nothing;

create role ffcmapp_central_atencao_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_central_atencao_owner to current_user with inherit false, set true;
grant usage on schema public, cadastro, identidade, auditoria, auth_privado to ffcmapp_central_atencao_owner;
grant usage, create on schema api, operacao to ffcmapp_central_atencao_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt() to ffcmapp_central_atencao_owner;

-- Os owners das funções existentes concedem somente EXECUTE.
do $$
declare papel text; concedidos text[] := '{}';
begin
  foreach papel in array array['ffcmapp_auth_nativo_owner', 'ffcmapp_atestado_verificador_owner',
    'ffcmapp_sinal_operacional_owner'] loop
    if not pg_has_role(current_user, papel, 'SET') then
      execute format('grant %I to %I with inherit false, set true granted by %I', papel, current_user, current_user);
      concedidos := array_append(concedidos, papel);
    end if;
  end loop;
  perform set_config('ffcmapp.central_owners_temporarios', concedidos::text, true);
end $$;
set local role ffcmapp_auth_nativo_owner;
grant execute on function api.consultar_sessao_nativa(uuid) to ffcmapp_central_atencao_owner;
select set_config('role', current_setting('ffcmapp.central_migrador'), true);
set local role ffcmapp_atestado_verificador_owner;
grant execute on function identidade.verificar_assinatura_atestado(text,text,jsonb,jsonb,text)
  to ffcmapp_central_atencao_owner;
select set_config('role', current_setting('ffcmapp.central_migrador'), true);
set local role ffcmapp_sinal_operacional_owner;
grant execute on function cadastro.sinal_operacional_caso(uuid) to ffcmapp_central_atencao_owner;
select set_config('role', current_setting('ffcmapp.central_migrador'), true);

grant select (id, ativo, perfil) on public.usuario to ffcmapp_central_atencao_owner;
grant select (paciente_id, usuario_id, revogada_em) on cadastro.acesso_paciente to ffcmapp_central_atencao_owner;
grant select (id, nome_cifrado, nome_preferencia_cifrado, versao, criado_em)
  on cadastro.paciente to ffcmapp_central_atencao_owner;
grant select (paciente_id, versao, situacao, responsavel_usuario_id) on cadastro.acompanhamento_caso
  to ffcmapp_central_atencao_owner;
grant select (operacao_id, usuario_id, nome_cifrado, estado) on identidade.acesso_gerenciado
  to ffcmapp_central_atencao_owner;
grant select (id, usuario_id, email_cifrado, metodo, estado) on identidade.concessao_equipe
  to ffcmapp_central_atencao_owner;
grant select (paciente_id, versao, etapa) on cadastro.etapa_caso_transicao to ffcmapp_central_atencao_owner;
grant select (id, paciente_id, tipo, criado_em) on cadastro.diario_registro to ffcmapp_central_atencao_owner;
grant select (diario_registro_id, versao, estado, audiencia, retorno_solicitado, responde_registro_id, criado_em)
  on cadastro.diario_registro_versao to ffcmapp_central_atencao_owner;
grant select (paciente_id, aberto_em, encerrado_em, situacao) on cadastro.turno to ffcmapp_central_atencao_owner;
grant select (escala_id, versao, inicio_previsto) on cadastro.turno_escala_versao to ffcmapp_central_atencao_owner;
grant select (chave, valor) on identidade.configuracao_sistema to ffcmapp_central_atencao_owner;
grant insert (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id, rota)
  on auditoria.evento to ffcmapp_central_atencao_owner;

create policy central_atencao_usuario on public.usuario for select to ffcmapp_central_atencao_owner
  using (id = (select auth_privado.uid()));
create policy central_atencao_vinculo on cadastro.acesso_paciente for select to ffcmapp_central_atencao_owner
  using (usuario_id = (select auth_privado.uid()) and revogada_em is null);
-- As linhas abaixo só entram na projeção a partir de casos já delimitados pelo alcance do
-- chamador (Administradora: todos; profissional: vínculo vigente).
create policy central_atencao_paciente on cadastro.paciente for select to ffcmapp_central_atencao_owner using (true);
create policy central_atencao_acompanhamento on cadastro.acompanhamento_caso for select to ffcmapp_central_atencao_owner using (true);
create policy central_atencao_etapa on cadastro.etapa_caso_transicao for select to ffcmapp_central_atencao_owner using (true);
create policy central_atencao_diario on cadastro.diario_registro for select to ffcmapp_central_atencao_owner using (true);
create policy central_atencao_diario_versao on cadastro.diario_registro_versao for select to ffcmapp_central_atencao_owner using (true);
create policy central_atencao_turno on cadastro.turno for select to ffcmapp_central_atencao_owner using (true);
create policy central_atencao_escala on cadastro.turno_escala_versao for select to ffcmapp_central_atencao_owner using (true);
create policy central_atencao_nome on identidade.acesso_gerenciado for select to ffcmapp_central_atencao_owner
  using (estado = 'ativo');
create policy central_atencao_email on identidade.concessao_equipe for select to ffcmapp_central_atencao_owner
  using (estado = 'vinculada' and metodo = 'google_workspace');
create policy central_atencao_config on identidade.configuracao_sistema for select to ffcmapp_central_atencao_owner
  using (chave in ('ffcm.atencao.dias_sem_registro', 'ffcm.etapas_caso.ativo'));
create policy central_atencao_auditoria on auditoria.evento for insert to ffcmapp_central_atencao_owner with check (
  ator_usuario_id = (select auth_privado.uid()) and tipo_objeto = 'operacao' and objeto_id is null
  and ((acao = 'api.operacao_atencao' and rota = 'GET /api/operacao/atencao')
    or (acao = 'api.operacao_indicadores' and rota = 'GET /api/operacao/indicadores'))
);

set local role ffcmapp_central_atencao_owner;

-- Ponto de extensão da regra (J9, `plano_vencido`): sem reescrever `motivos_atencao`, a fatia
-- que instalar `operacao.planos_vencidos(uuid[]) returns table(paciente_id uuid, desde date)`
-- (data civil de São Paulo, alcance conferido também dentro dela) e conceder EXECUTE a
-- `ffcmapp_central_atencao_owner` passa a alimentar o motivo. Antes disso, nenhuma linha. O
-- texto executado é constante; só os ids viajam como parâmetro.
create function operacao.motivos_atencao_extensao(p_paciente_ids uuid[])
returns table(paciente_id uuid, motivo text, desde date)
language plpgsql stable security invoker set search_path = '' as $$
begin
  if to_regprocedure('operacao.planos_vencidos(uuid[])') is not null
    and has_function_privilege('operacao.planos_vencidos(uuid[])', 'execute') then
    return query execute
      'select v.paciente_id, ''plano_vencido''::text, v.desde from operacao.planos_vencidos($1) v'
      using p_paciente_ids;
  end if;
end $$;
revoke all on function operacao.motivos_atencao_extensao(uuid[]) from public, anon, authenticated, service_role;

-- Regra única (design 1). NÃO confia em quem chama para o alcance: filtra os casos pedidos
-- pelo alcance de `auth_privado.uid()` (Administradora ativa: todos; demais: vínculo vigente).
-- Fica fora do PostgREST; J4 a reutiliza concedendo EXECUTE ao próprio owner.
create function operacao.motivos_atencao(p_paciente_ids uuid[]) returns jsonb
language sql stable security definer set search_path = '' set row_security = on as $$
with parametros as (
  select (statement_timestamp() at time zone 'America/Sao_Paulo')::date as hoje,
    coalesce((select (c.valor #>> '{}')::integer from identidade.configuracao_sistema c
      where c.chave = 'ffcm.atencao.dias_sem_registro' and jsonb_typeof(c.valor) = 'number'
        and (c.valor #>> '{}') ~ '^[1-9][0-9]{0,2}$'), 7) as dias
), administradora as (
  select exists (select 1 from public.usuario u
    where u.id = (select auth_privado.uid()) and u.ativo and u.perfil = 'administrador') as e
), casos as materialized (
  select p.id, p.criado_em from cadastro.paciente p
  where p.id = any (p_paciente_ids) and cardinality(p_paciente_ids) <= 2000
    and ((select e from administradora) or exists (select 1 from cadastro.acesso_paciente a
      where a.paciente_id = p.id and a.usuario_id = (select auth_privado.uid()) and a.revogada_em is null))
    and coalesce((select s.situacao from cadastro.acompanhamento_caso s where s.paciente_id = p.id
      order by s.versao desc limit 1), 'ativo') not in ('encerrado', 'transferido')
), vigentes as materialized (
  select r.id, r.paciente_id, r.tipo, r.criado_em as registrado_em, v.criado_em as vigente_em,
    v.audiencia, v.retorno_solicitado, v.responde_registro_id
  from cadastro.diario_registro r
  cross join lateral (
    select x.estado, x.audiencia, x.retorno_solicitado, x.responde_registro_id, x.criado_em
    from cadastro.diario_registro_versao x where x.diario_registro_id = r.id
    order by x.versao desc limit 1
  ) v
  where r.paciente_id in (select c.id from casos c) and v.estado in ('publicado', 'retificado')
), pendencia as (
  select c.id as paciente_id, min(case
      when d->>'tipo' = 'revisao_proxima' then substr(d->>'chave_origem', 9)::date
      when d->>'tipo' = 'tarefa_atrasada'
        then ((d->>'tratada_em')::timestamptz at time zone 'America/Sao_Paulo')::date
      else nullif(d->>'desde', '')::date end) as desde
  from casos c
  cross join lateral jsonb_array_elements(cadastro.sinal_operacional_caso(c.id)->'pendencias') d
  where d->>'estado' <> 'resolvida'
    and case when d->>'tipo' = 'revisao_proxima'
      then substr(d->>'chave_origem', 9)::date < (select hoje from parametros) else true end
  group by c.id
), familia as (
  select f.paciente_id, min(f.registrado_em) as desde from vigentes f
  where f.tipo = 'relato_familiar' and f.retorno_solicitado
    and not exists (select 1 from vigentes e where e.responde_registro_id = f.id
      and e.tipo = 'evolucao_profissional' and e.audiencia = 'equipe_e_familia')
  group by f.paciente_id
), registro as (
  select c.id as paciente_id, c.criado_em, greatest(
    (select max(v.vigente_em) from vigentes v where v.paciente_id = c.id and v.tipo = 'evolucao_profissional'),
    (select max(t.encerrado_em) from cadastro.turno t where t.paciente_id = c.id)) as ultimo
  from casos c
), motivos as (
  select p.paciente_id, 'pendencia_vencida' as motivo, p.desde from pendencia p
  union all
  select f.paciente_id, 'familia_sem_retorno', (f.desde at time zone 'America/Sao_Paulo')::date from familia f
  union all
  select r.paciente_id, 'sem_registro', (r.ultimo at time zone 'America/Sao_Paulo')::date from registro r
  where (select hoje from parametros)
    - (coalesce(r.ultimo, r.criado_em) at time zone 'America/Sao_Paulo')::date > (select dias from parametros)
  union all
  select e.paciente_id, e.motivo, e.desde
  from operacao.motivos_atencao_extensao(array(select c.id from casos c)) e
  where e.paciente_id in (select c.id from casos c)
)
select coalesce(jsonb_agg(jsonb_build_object('paciente_id', m.paciente_id, 'motivos', m.lista)
  order by m.quantidade desc, m.mais_antigo nulls first, m.paciente_id), '[]'::jsonb)
from (
  select x.paciente_id, count(*) as quantidade, min(x.desde) as mais_antigo,
    jsonb_agg(jsonb_build_object('motivo', x.motivo, 'desde', to_char(x.desde, 'YYYY-MM-DD'))
      order by x.motivo) as lista
  from motivos x group by x.paciente_id
) m
$$;
revoke all on function operacao.motivos_atencao(uuid[]) from public, anon, authenticated, service_role;
-- J4 ("Meus casos") consome a mesma regra. Se o papel dela já existir, recebe só EXECUTE; se
-- nascer depois, a migration da J4 concede pelo mesmo caminho de owner temporário.
do $$
begin
  if to_regrole('ffcmapp_meus_casos_owner') is not null then
    grant execute on function operacao.motivos_atencao(uuid[]) to ffcmapp_meus_casos_owner;
  end if;
end $$;

-- Prova de sessão e atestado comum às duas leituras. Devolve o perfil ou o código de recusa.
create function operacao.central_admitir(
  p_sessao_id uuid, p_request_id uuid, p_comando jsonb, p_operacao text, p_campos text[]
) returns jsonb
language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  ator uuid := auth_privado.uid();
  sessao jsonb;
  perfil text;
  entrada jsonb := p_comando->'entrada';
  atestado jsonb := entrada->'atestado';
  emitido timestamptz;
  expira timestamptz;
begin
  if p_sessao_id is null or p_request_id is null or ator is null
    or p_sessao_id::text is distinct from auth_privado.jwt()->>'session_id' then
    return '{"erro":"nao_autenticado"}';
  end if;
  sessao := api.consultar_sessao_nativa(p_request_id);
  perfil := sessao#>>'{usuario,perfil}';
  if sessao->>'session_id' is distinct from p_sessao_id::text
    or sessao#>>'{usuario,id}' is distinct from ator::text
    or sessao#>>'{usuario,ativo}' is distinct from 'true' or perfil is null then
    return '{"erro":"nao_autenticado"}';
  end if;
  if pg_column_size(p_comando) > 8192
    or jsonb_typeof(atestado) is distinct from 'object'
    or entrada - (p_campos || array['atestado', 'request_id']) <> '{}'::jsonb
    or entrada->>'request_id' is distinct from p_request_id::text
    or atestado->>'operacao' is distinct from p_operacao
    or atestado->>'usuario_id' is distinct from ator::text
    or atestado->>'session_id' is distinct from p_sessao_id::text
    or atestado->>'request_id' is distinct from p_request_id::text
    or identidade.verificar_assinatura_atestado(
      p_comando->>'entrada_canonica', p_comando->>'dados_canonicos', entrada - 'atestado',
      atestado - 'mac', atestado->>'mac'
    ) is distinct from true then
    return '{"erro":"sem_permissao"}';
  end if;
  begin
    emitido := (atestado->>'emitido_em')::timestamptz;
    expira := (atestado->>'expira_em')::timestamptz;
  exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
    return '{"erro":"sem_permissao"}';
  end;
  if emitido is null or expira is null or not isfinite(emitido) or not isfinite(expira)
    or emitido > clock_timestamp() or expira <= clock_timestamp() or expira <= emitido
    or expira - emitido > interval '30 seconds' then
    return '{"erro":"sem_permissao"}';
  end if;
  return jsonb_build_object('perfil', perfil, 'ator', ator);
end $$;
revoke all on function operacao.central_admitir(uuid,uuid,jsonb,text,text[]) from public, anon, authenticated, service_role;

create function operacao.casos_em_atencao(p_sessao_id uuid, p_request_id uuid, p_comando jsonb)
returns jsonb
language plpgsql security definer set search_path = '' set row_security = on as $$
declare
  admissao jsonb := operacao.central_admitir(p_sessao_id, p_request_id, p_comando,
    'api.operacao_atencao', array['limite', 'cursor', 'paciente_id']);
  entrada jsonb := p_comando->'entrada';
  ator uuid := auth_privado.uid();
  perfil text := admissao->>'perfil';
  recusa text := admissao->>'erro';
  quantos integer;
  deslocamento integer;
  paciente uuid;
  alcance uuid[];
  todos jsonb;
  pagina jsonb;
  dados jsonb;
begin
  if recusa is null and perfil not in ('administrador', 'profissional') then recusa := 'sem_permissao'; end if;
  if recusa is null then
    if coalesce(entrada->>'limite', '20') !~ '^[1-9][0-9]?$' or (coalesce(entrada->>'limite', '20'))::integer > 50
      or coalesce(entrada->>'cursor', '0') !~ '^(0|[1-9][0-9]{0,3})$'
      or (entrada ? 'paciente_id' and coalesce(entrada->>'paciente_id', '')
        !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$') then
      recusa := 'entrada_invalida';
    else
      quantos := coalesce(entrada->>'limite', '20')::integer;
      deslocamento := coalesce(entrada->>'cursor', '0')::integer;
      paciente := (entrada->>'paciente_id')::uuid;
    end if;
  end if;
  if recusa is null then
    if perfil = 'administrador' then
      select array_agg(p.id) into alcance from (
        select p.id from cadastro.paciente p where paciente is null or p.id = paciente
        order by p.id limit 2001) p;
    else
      select array_agg(a.paciente_id) into alcance from (
        select distinct a.paciente_id from cadastro.acesso_paciente a
        where a.usuario_id = ator and a.revogada_em is null and (paciente is null or a.paciente_id = paciente)
        order by a.paciente_id limit 2001) a;
      if paciente is not null and alcance is null then recusa := 'sem_permissao'; end if;
    end if;
    if recusa is null and cardinality(alcance) > 2000 then recusa := 'limite_excedido'; end if;
  end if;
  if recusa is null then
    todos := operacao.motivos_atencao(coalesce(alcance, '{}'));
    select coalesce(jsonb_agg(c.valor order by c.ordem), '[]'::jsonb) into pagina
    from jsonb_array_elements(todos) with ordinality c(valor, ordem)
    where c.ordem > deslocamento and c.ordem <= deslocamento + quantos;
    dados := jsonb_build_object(
      'dias_sem_registro', coalesce((select (c.valor #>> '{}')::integer from identidade.configuracao_sistema c
        where c.chave = 'ffcm.atencao.dias_sem_registro' and jsonb_typeof(c.valor) = 'number'
          and (c.valor #>> '{}') ~ '^[1-9][0-9]{0,2}$'), 7),
      'total', jsonb_array_length(todos),
      'proximo_cursor', case when jsonb_array_length(todos) > deslocamento + quantos
        then (deslocamento + quantos)::text end,
      'casos', pagina,
      'pacientes', (select coalesce(jsonb_agg(jsonb_build_object(
          'paciente_id', p.id, 'nome', p.nome_cifrado,
          'nome_preferencia', p.nome_preferencia_cifrado, 'versao', p.versao)), '[]'::jsonb)
        from cadastro.paciente p where p.id in (
          select (c->>'paciente_id')::uuid from jsonb_array_elements(pagina) c)));
  end if;
  if ator is not null and recusa is distinct from 'nao_autenticado' then
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, resultado, request_id, rota)
      values (gen_random_uuid(), ator, 'api.operacao_atencao', 'operacao',
        case when recusa is null then 'permitido' else 'negado' end, p_request_id, 'GET /api/operacao/atencao');
  end if;
  if recusa is not null then return jsonb_build_object('erro', jsonb_build_object('codigo', recusa)); end if;
  return dados;
end $$;
revoke all on function operacao.casos_em_atencao(uuid,uuid,jsonb) from public, anon, authenticated, service_role;

create function operacao.indicadores_operacao(p_sessao_id uuid, p_request_id uuid, p_comando jsonb)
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
    ), carga as (
      select r.responsavel, count(*) as casos, count(k.paciente_id) as em_atencao,
        count(*) filter (where k.pendencia) as com_pendencia_vencida
      from responsaveis r left join marcados k on k.paciente_id = r.id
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
        'sem_responsavel_em_atencao', (select count(*) from responsaveis r
          join marcados k on k.paciente_id = r.id where r.responsavel is null),
        'responsaveis', (select coalesce(jsonb_agg(jsonb_build_object(
            'responsavel_id', c.responsavel, 'casos', c.casos, 'em_atencao', c.em_atencao,
            'com_pendencia_vencida', c.com_pendencia_vencida,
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
revoke all on function operacao.indicadores_operacao(uuid,uuid,jsonb) from public, anon, authenticated, service_role;

-- PostgREST expõe api. A implementação continua no schema privado.
create function api.operacao_atencao(p_sessao_id uuid, p_request_id uuid, p_comando jsonb)
returns jsonb language sql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
  select operacao.casos_em_atencao(p_sessao_id, p_request_id, p_comando)
$$;
create function api.operacao_indicadores(p_sessao_id uuid, p_request_id uuid, p_comando jsonb)
returns jsonb language sql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
  select operacao.indicadores_operacao(p_sessao_id, p_request_id, p_comando)
$$;
revoke all on function api.operacao_atencao(uuid,uuid,jsonb), api.operacao_indicadores(uuid,uuid,jsonb)
  from public, anon, authenticated, service_role;
grant execute on function api.operacao_atencao(uuid,uuid,jsonb), api.operacao_indicadores(uuid,uuid,jsonb)
  to authenticated;

select set_config('role', current_setting('ffcmapp.central_migrador'), true);
revoke create on schema api, operacao from ffcmapp_central_atencao_owner;
revoke ffcmapp_central_atencao_owner from current_user;
do $$
declare papel text;
begin
  foreach papel in array current_setting('ffcmapp.central_owners_temporarios')::text[] loop
    execute format('revoke %I from %I granted by %I', papel, current_user, current_user);
  end loop;
end $$;
commit;
