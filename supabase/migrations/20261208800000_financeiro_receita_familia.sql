begin;
set local lock_timeout = '5s';
-- J12a das jornadas por perfil (FR-110). Decisões do dono de 04/12/2026: a família paga em modelo
-- misto (mensalidade do acompanhamento mais avulsos, turnos ou sessões extras); os avulsos são
-- lançados pelo Financeiro com sugestão a partir do realizado (turnos encerrados); o Financeiro
-- registra contrato e mensalidade por caso, cobranças e recebimentos, e responde "quanto cada
-- família pagou" por caso e por mês. A família NÃO vê nada financeiro (decisão 12) e o Financeiro
-- não vê nada clínico (D1).
--
-- Três tabelas append-only no molde da despesa (20261126200400): uma linha por versão, `id` da
-- linha distinto do identificador lógico, retificação com motivo cifrado e nenhum UPDATE ou
-- DELETE (gatilho). A versão 1 continua consultável com autor e data depois de retificada.
--
--   financeiro.contrato_familia  valor mensal, valor do turno avulso (opcional, sugere o avulso),
--                                vigência e dia de vencimento, por caso. Um contrato vigente por
--                                caso de cada vez.
--   financeiro.cobranca          competência (1º dia do mês), mensalidade (ligada ao contrato) ou
--                                avulso (origem opcional: turno encerrado; `compromisso` fica
--                                reservado para a sessão realizada da J5/J12c). Cancelar é
--                                retificar com `cancelada`.
--   financeiro.recebimento       valor, data, forma e referência (cifrada), ligado opcionalmente
--                                a uma cobrança. Cancelar é retificar com `cancelado`.
--
-- Pronto para a J12b (nota fiscal liga a `cobranca_id`, estável entre versões) e a J12c (a
-- origem `compromisso` e o turno já são as unidades do repasse).
--
-- Acesso: SÓ o perfil `financeiro` e o Administrador, com audiência financeira viva (atestado,
-- sessão e concessão). O profissional ainda marcado com `habilitado_financeiro` é negado aqui:
-- receita da família não é despesa do caso, e o requisito nega Profissional e CM. A família é
-- negada pelo mesmo gate. A negativa é do banco, não da casca.
--
-- O papel dono (`ffcmapp_financeiro_receita_owner`) lê do cadastro só o turno (identificador,
-- caso, horários, situação e período), nunca o conteúdo da ficha, e não tem grant em tabela
-- clínica nenhuma.

-- 1. Tabelas ---------------------------------------------------------------------------------
create table financeiro.contrato_familia (
  id uuid primary key,
  contrato_id uuid not null,
  versao integer not null check (versao between 1 and 2147483647),
  paciente_id uuid not null references cadastro.paciente (id) on delete no action,
  valor_mensal_centavos bigint not null check (valor_mensal_centavos between 1 and 1000000000),
  valor_turno_avulso_centavos bigint check (valor_turno_avulso_centavos between 1 and 1000000000),
  vigencia_inicio date not null,
  vigencia_fim date,
  dia_vencimento smallint not null check (dia_vencimento between 1 and 28),
  motivo_retificacao_cifrado jsonb,
  autor_usuario_id uuid not null references public.usuario (id) on delete no action,
  registrado_em timestamptz not null default clock_timestamp(),
  unique (contrato_id, versao),
  constraint contrato_vigencia_chk check (vigencia_fim is null or vigencia_fim >= vigencia_inicio),
  constraint contrato_retificacao_tem_motivo_chk check ((versao > 1) = (motivo_retificacao_cifrado is not null))
);
create index contrato_familia_caso_idx on financeiro.contrato_familia (paciente_id, contrato_id, versao);

create table financeiro.cobranca (
  id uuid primary key,
  cobranca_id uuid not null,
  versao integer not null check (versao between 1 and 2147483647),
  paciente_id uuid not null references cadastro.paciente (id) on delete no action,
  competencia date not null check (extract(day from competencia) = 1),
  tipo text not null check (tipo in ('mensalidade', 'avulso')),
  contrato_id uuid,
  origem_tipo text check (origem_tipo in ('turno', 'compromisso')),
  origem_id uuid,
  descricao_cifrada jsonb,
  valor_centavos bigint not null check (valor_centavos between 1 and 1000000000),
  vencimento date not null,
  cancelada boolean not null default false,
  motivo_retificacao_cifrado jsonb,
  autor_usuario_id uuid not null references public.usuario (id) on delete no action,
  registrado_em timestamptz not null default clock_timestamp(),
  unique (cobranca_id, versao),
  constraint cobranca_mensalidade_tem_contrato_chk check ((tipo = 'mensalidade') = (contrato_id is not null)),
  constraint cobranca_origem_so_avulso_chk check (tipo = 'avulso' or origem_tipo is null),
  constraint cobranca_origem_completa_chk check ((origem_tipo is null) = (origem_id is null)),
  constraint cobranca_retificacao_tem_motivo_chk check ((versao > 1) = (motivo_retificacao_cifrado is not null)),
  constraint cobranca_original_ativa_chk check (versao > 1 or not cancelada)
);
create index cobranca_caso_idx on financeiro.cobranca (paciente_id, cobranca_id, versao);
create index cobranca_competencia_idx on financeiro.cobranca (competencia, paciente_id);
-- Uma mensalidade por CASO e competência, qualquer que seja o contrato: dois contratos que se
-- sucedem no mesmo mês não geram cobrança dupla (o valor do mês, se for misto, é ajustado
-- corrigindo a mensalidade lançada). A cancelada continua ocupando o mês: volta por correção.
-- Um avulso por turno (ou sessão) realizado. Só a versão 1 entra: as versões seguintes repetem
-- caso, competência e origem, que a correção não muda.
create unique index cobranca_mensalidade_unica on financeiro.cobranca (paciente_id, competencia)
  where versao = 1 and tipo = 'mensalidade';
create unique index cobranca_origem_unica on financeiro.cobranca (origem_tipo, origem_id)
  where versao = 1 and origem_id is not null;

create table financeiro.recebimento (
  id uuid primary key,
  recebimento_id uuid not null,
  versao integer not null check (versao between 1 and 2147483647),
  paciente_id uuid not null references cadastro.paciente (id) on delete no action,
  cobranca_id uuid,
  valor_centavos bigint not null check (valor_centavos between 1 and 1000000000),
  data date not null,
  forma text not null check (forma in ('pix', 'boleto', 'transferencia', 'cartao', 'dinheiro', 'outro')),
  referencia_cifrada jsonb,
  cancelado boolean not null default false,
  motivo_retificacao_cifrado jsonb,
  autor_usuario_id uuid not null references public.usuario (id) on delete no action,
  registrado_em timestamptz not null default clock_timestamp(),
  unique (recebimento_id, versao),
  constraint recebimento_retificacao_tem_motivo_chk check ((versao > 1) = (motivo_retificacao_cifrado is not null)),
  constraint recebimento_original_ativo_chk check (versao > 1 or not cancelado)
);
create index recebimento_caso_idx on financeiro.recebimento (paciente_id, recebimento_id, versao);
create index recebimento_data_idx on financeiro.recebimento (data, paciente_id);

create function financeiro.receita_imutavel() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = '0A000', message = 'RECEITA_IMUTAVEL';
end $$;
revoke all on function financeiro.receita_imutavel() from public, anon, authenticated, service_role;
create trigger contrato_familia_imutavel before update or delete on financeiro.contrato_familia
  for each row execute function financeiro.receita_imutavel();
create trigger cobranca_imutavel before update or delete on financeiro.cobranca
  for each row execute function financeiro.receita_imutavel();
create trigger recebimento_imutavel before update or delete on financeiro.recebimento
  for each row execute function financeiro.receita_imutavel();

alter table financeiro.contrato_familia enable row level security;
alter table financeiro.contrato_familia force row level security;
alter table financeiro.cobranca enable row level security;
alter table financeiro.cobranca force row level security;
alter table financeiro.recebimento enable row level security;
alter table financeiro.recebimento force row level security;
revoke all on financeiro.contrato_familia, financeiro.cobranca, financeiro.recebimento
  from public, anon, authenticated, service_role;

-- 2. Papel dono ------------------------------------------------------------------------------
create role ffcmapp_financeiro_receita_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_financeiro_receita_owner to current_user with inherit false, set true;
grant usage, create on schema api to ffcmapp_financeiro_receita_owner;
grant usage on schema public, cadastro, operacao, auditoria, auth_privado, financeiro to ffcmapp_financeiro_receita_owner;
grant execute on function auth_privado.uid(), auth_privado.jwt() to ffcmapp_financeiro_receita_owner;
grant select (id, perfil, ativo) on public.usuario to ffcmapp_financeiro_receita_owner;
grant select (id, paciente_id, aberto_em, encerrado_em, situacao, periodo) on cadastro.turno to ffcmapp_financeiro_receita_owner;
grant select, insert on financeiro.contrato_familia, financeiro.cobranca, financeiro.recebimento to ffcmapp_financeiro_receita_owner;
grant select, insert, delete on operacao.requisicao to ffcmapp_financeiro_receita_owner;
grant insert (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id) on auditoria.evento to ffcmapp_financeiro_receita_owner;

create policy financeiro_receita_usuario on public.usuario for select to ffcmapp_financeiro_receita_owner
  using (id = (select auth_privado.uid()));
create policy financeiro_receita_turno on cadastro.turno for select to ffcmapp_financeiro_receita_owner using (true);
create policy financeiro_receita_contrato on financeiro.contrato_familia to ffcmapp_financeiro_receita_owner using (true) with check (true);
create policy financeiro_receita_cobranca on financeiro.cobranca to ffcmapp_financeiro_receita_owner using (true) with check (true);
create policy financeiro_receita_recebimento on financeiro.recebimento to ffcmapp_financeiro_receita_owner using (true) with check (true);
-- Defesa em profundidade: mesmo que um caminho futuro chegue às tabelas com este papel, a linha
-- só aparece (e só entra) para conta ativa Administradora ou Financeiro.
create policy financeiro_receita_contrato_perfil on financeiro.contrato_familia as restrictive to ffcmapp_financeiro_receita_owner
  using (exists(select 1 from public.usuario u where u.id = (select auth_privado.uid()) and u.ativo and u.perfil in ('administrador', 'financeiro')))
  with check (exists(select 1 from public.usuario u where u.id = (select auth_privado.uid()) and u.ativo and u.perfil in ('administrador', 'financeiro')));
create policy financeiro_receita_cobranca_perfil on financeiro.cobranca as restrictive to ffcmapp_financeiro_receita_owner
  using (exists(select 1 from public.usuario u where u.id = (select auth_privado.uid()) and u.ativo and u.perfil in ('administrador', 'financeiro')))
  with check (exists(select 1 from public.usuario u where u.id = (select auth_privado.uid()) and u.ativo and u.perfil in ('administrador', 'financeiro')));
create policy financeiro_receita_recebimento_perfil on financeiro.recebimento as restrictive to ffcmapp_financeiro_receita_owner
  using (exists(select 1 from public.usuario u where u.id = (select auth_privado.uid()) and u.ativo and u.perfil in ('administrador', 'financeiro')))
  with check (exists(select 1 from public.usuario u where u.id = (select auth_privado.uid()) and u.ativo and u.perfil in ('administrador', 'financeiro')));
create policy financeiro_receita_requisicao on operacao.requisicao to ffcmapp_financeiro_receita_owner
  using (ator_usuario_id = (select auth_privado.uid()) and operacao in ('api.registrar_contrato_familia',
    'api.retificar_contrato_familia', 'api.registrar_cobranca', 'api.retificar_cobranca',
    'api.registrar_recebimento', 'api.retificar_recebimento'))
  with check (ator_usuario_id = (select auth_privado.uid()) and operacao in ('api.registrar_contrato_familia',
    'api.retificar_contrato_familia', 'api.registrar_cobranca', 'api.retificar_cobranca',
    'api.registrar_recebimento', 'api.retificar_recebimento'));
create policy financeiro_receita_auditoria on auditoria.evento for insert to ffcmapp_financeiro_receita_owner
  with check (ator_usuario_id = (select auth_privado.uid())
    and tipo_objeto in ('receita_financeira', 'contrato_familia', 'cobranca', 'recebimento'));

-- 3. RPC única -------------------------------------------------------------------------------
-- Ações atestadas:
--   leituras  api.consultar_receita_caso {paciente_id}: todas as versões dos três registros.
--             api.consultar_extrato_receita {competencia}: por caso, contrato vigente, cobrado,
--             recebido e turnos encerrados ainda sem decisão de cobrança.
--             api.sugerir_avulsos {paciente_id, competencia}: turnos encerrados no mês (fuso de
--             São Paulo), com a cobrança que já os usou, se houver.
--   escritas  registrar/retificar de contrato, cobrança e recebimento, com idempotência
--             (operacao.requisicao) e auditoria, no molde da despesa.
create function api.financeiro_receita_privado(p_transporte jsonb) returns jsonb
language plpgsql security definer set search_path = '' set row_security = on as $$
#variable_conflict use_variable
declare
  e jsonb := p_transporte->'entrada'; ctx jsonb; ator uuid; sessao uuid; req uuid; acao text;
  fim timestamptz; objeto text; permitidas text[]; alvo uuid; linha uuid; paciente uuid;
  auditoria_id uuid; anterior operacao.requisicao; repeticao boolean := false; codigo text;
  resultado jsonb; competencia date; mes_fim date; versao integer;
  v_valor bigint; v_valor_avulso bigint; v_inicio date; v_fim date; v_dia integer; v_tipo text;
  v_contrato uuid; v_origem_tipo text; v_origem uuid; v_texto jsonb; v_cancelado boolean;
  v_motivo jsonb; v_data date; v_forma text; v_cobranca uuid;
  c_contrato financeiro.contrato_familia; c_cobranca financeiro.cobranca; c_recebimento financeiro.recebimento;
begin
  ctx := operacao.financeiro_atestado_privada(p_transporte, array[
    'api.consultar_receita_caso', 'api.consultar_extrato_receita', 'api.sugerir_avulsos',
    'api.registrar_contrato_familia', 'api.retificar_contrato_familia',
    'api.registrar_cobranca', 'api.retificar_cobranca',
    'api.registrar_recebimento', 'api.retificar_recebimento']);
  if ctx is null then raise exception using errcode = '42501', message = 'SEM_PERMISSAO'; end if;
  ator := (ctx->>'ator')::uuid; sessao := (ctx->>'sessao')::uuid;
  req := (ctx->>'request_id')::uuid; acao := ctx->>'operacao';
  fim := (ctx->>'expira_em')::timestamptz;
  objeto := case
    when acao like '%contrato_familia' then 'contrato_familia'
    when acao in ('api.registrar_cobranca', 'api.retificar_cobranca') then 'cobranca'
    when acao like '%recebimento' then 'recebimento'
    else 'receita_financeira' end;

  -- Gate: audiência financeira viva E perfil Administrador ou Financeiro. O profissional marcado
  -- (habilitado_financeiro) passa na audiência, mas não aqui.
  if not operacao.financeiro_audiencia_privada(ator, sessao)
    or not exists(select 1 from public.usuario u where u.id = ator and u.ativo and u.perfil in ('administrador', 'financeiro'))
    or fim <= clock_timestamp() then
    if exists(select 1 from public.usuario where id = ator) then
      insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
        values(gen_random_uuid(), ator, acao, objeto, null, 'negado', req);
      if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
    end if;
    return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', 'sem_permissao'), 'request_id', req);
  end if;

  -- Leituras ------------------------------------------------------------------------------
  if acao in ('api.consultar_receita_caso', 'api.consultar_extrato_receita', 'api.sugerir_avulsos') then
    permitidas := case acao
      when 'api.consultar_receita_caso' then array['request_id', 'paciente_id', 'atestado']
      when 'api.consultar_extrato_receita' then array['request_id', 'competencia', 'atestado']
      else array['request_id', 'paciente_id', 'competencia', 'atestado'] end;
    if e - permitidas <> '{}'::jsonb then
      raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA';
    end if;
    begin
      paciente := (e->>'paciente_id')::uuid;
      competencia := (e->>'competencia')::date;
    exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
      raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA';
    end;
    if (acao <> 'api.consultar_extrato_receita' and paciente is null)
      or (acao <> 'api.consultar_receita_caso' and (competencia is null
        or coalesce(e->>'competencia', '') !~ '^[0-9]{4}-[0-9]{2}-01$')) then
      raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA';
    end if;
    mes_fim := (competencia + interval '1 month')::date;

    if acao = 'api.consultar_receita_caso' then
      resultado := jsonb_build_object(
        'contratos', coalesce((select jsonb_agg(to_jsonb(c) order by c.registrado_em, c.id)
          from (select * from financeiro.contrato_familia x where x.paciente_id = paciente
            order by x.registrado_em, x.id limit 500) c), '[]'::jsonb),
        'cobrancas', coalesce((select jsonb_agg(to_jsonb(c) order by c.registrado_em, c.id)
          from (select * from financeiro.cobranca x where x.paciente_id = paciente
            order by x.registrado_em, x.id limit 2000) c), '[]'::jsonb),
        'recebimentos', coalesce((select jsonb_agg(to_jsonb(c) order by c.registrado_em, c.id)
          from (select * from financeiro.recebimento x where x.paciente_id = paciente
            order by x.registrado_em, x.id limit 2000) c), '[]'::jsonb));
    elsif acao = 'api.sugerir_avulsos' then
      select coalesce(jsonb_agg(jsonb_build_object('turno_id', t.id, 'aberto_em', t.aberto_em,
          'encerrado_em', t.encerrado_em, 'periodo', t.periodo,
          'cobranca_id', (select b.cobranca_id from financeiro.cobranca b
            where b.origem_tipo = 'turno' and b.origem_id = t.id and b.versao = 1))
          order by t.encerrado_em, t.id), '[]'::jsonb)
        into resultado
        from (select q.id, q.aberto_em, q.encerrado_em, q.periodo from cadastro.turno q
          where q.paciente_id = paciente and q.situacao = 'encerrado'
            and (q.encerrado_em at time zone 'America/Sao_Paulo')::date >= competencia
            and (q.encerrado_em at time zone 'America/Sao_Paulo')::date < mes_fim
          order by q.encerrado_em, q.id limit 500) t;
    else
      -- Extrato do mês: só a versão corrente de cada registro conta, e o cancelado não soma.
      with contratos as (
        select distinct on (c.contrato_id) c.* from financeiro.contrato_familia c
        order by c.contrato_id, c.versao desc
      ), vigentes as (
        select distinct on (c.paciente_id) c.paciente_id, c.contrato_id, c.valor_mensal_centavos,
            c.valor_turno_avulso_centavos, c.dia_vencimento
          from contratos c
          where c.vigencia_inicio < mes_fim and (c.vigencia_fim is null or c.vigencia_fim >= competencia)
          order by c.paciente_id, c.vigencia_inicio desc
      ), cobrancas as (
        select distinct on (b.cobranca_id) b.* from financeiro.cobranca b
          where b.competencia = competencia
          order by b.cobranca_id, b.versao desc
      ), recebimentos as (
        select distinct on (r.recebimento_id) r.* from financeiro.recebimento r
          order by r.recebimento_id, r.versao desc
      ), turnos as (
        select t.paciente_id, count(*) filter (where not exists(select 1 from financeiro.cobranca b
            where b.origem_tipo = 'turno' and b.origem_id = t.id and b.versao = 1)) as sem_cobranca
          from cadastro.turno t
          where t.situacao = 'encerrado'
            and (t.encerrado_em at time zone 'America/Sao_Paulo')::date >= competencia
            and (t.encerrado_em at time zone 'America/Sao_Paulo')::date < mes_fim
          group by t.paciente_id
      ), casos as (
        select v.paciente_id from vigentes v
        union select b.paciente_id from cobrancas b
        union select r.paciente_id from recebimentos r where r.data >= competencia and r.data < mes_fim and not r.cancelado
        union select t.paciente_id from turnos t
      )
      select coalesce(jsonb_agg(jsonb_build_object(
          'paciente_id', k.paciente_id,
          'contrato', (select jsonb_build_object('contrato_id', v.contrato_id,
              'valor_mensal_centavos', v.valor_mensal_centavos,
              'valor_turno_avulso_centavos', v.valor_turno_avulso_centavos,
              'dia_vencimento', v.dia_vencimento) from vigentes v where v.paciente_id = k.paciente_id),
          'mensalidade_lancada', exists(select 1 from cobrancas b
              where b.paciente_id = k.paciente_id and b.tipo = 'mensalidade'),
          'cobrado_centavos', (select coalesce(sum(b.valor_centavos), 0) from cobrancas b
              where b.paciente_id = k.paciente_id and not b.cancelada),
          'recebido_centavos', (select coalesce(sum(r.valor_centavos), 0) from recebimentos r
              where r.paciente_id = k.paciente_id and not r.cancelado and r.data >= competencia and r.data < mes_fim),
          'turnos_sem_cobranca', coalesce((select t.sem_cobranca from turnos t where t.paciente_id = k.paciente_id), 0))
          order by k.paciente_id), '[]'::jsonb)
        into resultado
        from (select paciente_id from casos order by paciente_id limit 1000) k;
      resultado := jsonb_build_object('competencia', competencia, 'casos', resultado);
    end if;
    insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
      values(gen_random_uuid(), ator, acao, objeto, paciente, 'permitido', req);
    if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
    return jsonb_build_object('ok', true, 'dados', resultado, 'request_id', req);
  end if;

  -- Escritas: forma -----------------------------------------------------------------------
  permitidas := array['request_id', 'chave_idempotencia', 'digest_idempotencia', 'auditoria_id', 'atestado'] || case acao
    when 'api.registrar_contrato_familia' then array['contrato_id', 'paciente_id', 'valor_mensal_centavos',
      'valor_turno_avulso_centavos', 'vigencia_inicio', 'vigencia_fim', 'dia_vencimento']
    when 'api.retificar_contrato_familia' then array['contrato_id', 'retificacao_id', 'valor_mensal_centavos',
      'valor_turno_avulso_centavos', 'vigencia_inicio', 'vigencia_fim', 'dia_vencimento', 'motivo_retificacao_cifrado']
    when 'api.registrar_cobranca' then array['cobranca_id', 'paciente_id', 'competencia', 'tipo', 'contrato_id',
      'origem_tipo', 'origem_id', 'descricao_cifrada', 'valor_centavos', 'vencimento']
    when 'api.retificar_cobranca' then array['cobranca_id', 'retificacao_id', 'descricao_cifrada', 'valor_centavos',
      'vencimento', 'cancelada', 'motivo_retificacao_cifrado']
    when 'api.registrar_recebimento' then array['recebimento_id', 'paciente_id', 'cobranca_id', 'valor_centavos',
      'data', 'forma', 'referencia_cifrada']
    else array['recebimento_id', 'retificacao_id', 'cobranca_id', 'valor_centavos', 'data', 'forma',
      'referencia_cifrada', 'cancelado', 'motivo_retificacao_cifrado'] end;
  if e - permitidas <> '{}'::jsonb
    or coalesce(length(btrim(e->>'chave_idempotencia')) between 1 and 256, false) is not true
    or coalesce(e->>'digest_idempotencia', '') !~ '^[A-Za-z0-9_-]{43}$'
    -- Valores em centavos: número JSON inteiro positivo até 1 bilhão. O avulso do contrato é
    -- opcional (null ou ausente).
    or (e ? 'valor_mensal_centavos' and (jsonb_typeof(e->'valor_mensal_centavos') is distinct from 'number'
      or coalesce(e->>'valor_mensal_centavos', '') !~ '^[1-9][0-9]{0,9}$'))
    or (e ? 'valor_centavos' and (jsonb_typeof(e->'valor_centavos') is distinct from 'number'
      or coalesce(e->>'valor_centavos', '') !~ '^[1-9][0-9]{0,9}$'))
    or (coalesce(jsonb_typeof(e->'valor_turno_avulso_centavos'), 'null') <> 'null'
      and (jsonb_typeof(e->'valor_turno_avulso_centavos') <> 'number'
        or coalesce(e->>'valor_turno_avulso_centavos', '') !~ '^[1-9][0-9]{0,9}$'))
    or (e ? 'dia_vencimento' and (jsonb_typeof(e->'dia_vencimento') is distinct from 'number'
      or coalesce(e->>'dia_vencimento', '') !~ '^[1-9][0-9]?$'))
    or (e ? 'cancelada' and jsonb_typeof(e->'cancelada') is distinct from 'boolean')
    or (e ? 'cancelado' and jsonb_typeof(e->'cancelado') is distinct from 'boolean')
    or (e ? 'motivo_retificacao_cifrado' and jsonb_typeof(e->'motivo_retificacao_cifrado') is distinct from 'object')
    or coalesce(jsonb_typeof(e->'descricao_cifrada'), 'null') not in ('null', 'object')
    or coalesce(jsonb_typeof(e->'referencia_cifrada'), 'null') not in ('null', 'object')
    or (e ? 'competencia' and coalesce(e->>'competencia', '') !~ '^[0-9]{4}-[0-9]{2}-01$') then
    raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA';
  end if;
  begin
    if objeto = 'contrato_familia' then
      alvo := (e->>'contrato_id')::uuid;
    elsif objeto = 'cobranca' then
      alvo := (e->>'cobranca_id')::uuid; v_contrato := (e->>'contrato_id')::uuid;
    else
      alvo := (e->>'recebimento_id')::uuid; v_cobranca := (e->>'cobranca_id')::uuid;
    end if;
    linha := coalesce((e->>'retificacao_id')::uuid, alvo);
    paciente := (e->>'paciente_id')::uuid;
    auditoria_id := (e->>'auditoria_id')::uuid;
    v_valor := coalesce((e->>'valor_mensal_centavos')::bigint, (e->>'valor_centavos')::bigint);
    v_valor_avulso := (e->>'valor_turno_avulso_centavos')::bigint;
    v_inicio := (e->>'vigencia_inicio')::date; v_fim := (e->>'vigencia_fim')::date;
    v_dia := (e->>'dia_vencimento')::integer;
    competencia := (e->>'competencia')::date;
    v_tipo := e->>'tipo'; v_origem_tipo := e->>'origem_tipo'; v_origem := (e->>'origem_id')::uuid;
    v_texto := coalesce(e->'descricao_cifrada', e->'referencia_cifrada');
    if jsonb_typeof(v_texto) = 'null' then v_texto := null; end if;
    v_cancelado := coalesce((e->>'cancelada')::boolean, (e->>'cancelado')::boolean, false);
    v_motivo := e->'motivo_retificacao_cifrado';
    v_data := coalesce((e->>'vencimento')::date, (e->>'data')::date);
    v_forma := e->>'forma';
  exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow
    or numeric_value_out_of_range or data_exception then
    raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA';
  end;
  if alvo is null or linha is null or auditoria_id is null or v_valor is null or v_valor > 1000000000
    or v_valor_avulso > 1000000000
    or (acao like 'api.retificar_%' and (e->>'retificacao_id' is null or v_motivo is null))
    or (objeto = 'contrato_familia' and (v_inicio is null or coalesce(v_dia between 1 and 28, false) is not true
      or (v_fim is not null and v_fim < v_inicio)))
    or (objeto = 'cobranca' and v_data is null)
    or (acao = 'api.registrar_cobranca' and (paciente is null or competencia is null
      or v_tipo is null or v_tipo not in ('mensalidade', 'avulso')
      or (v_tipo = 'mensalidade') <> (v_contrato is not null)
      or (v_tipo = 'mensalidade' and v_origem_tipo is not null)
      or (v_origem_tipo is null) <> (v_origem is null)
      -- A sessão realizada como origem entra com a J5/J12c; até lá, só turno encerrado.
      or (v_origem_tipo is not null and v_origem_tipo <> 'turno')))
    or (objeto = 'recebimento' and (v_data is null or v_forma is null
      or v_forma not in ('pix', 'boleto', 'transferencia', 'cartao', 'dinheiro', 'outro')))
    or (acao like 'api.registrar_%' and acao <> 'api.registrar_cobranca' and paciente is null) then
    raise exception using errcode = '22023', message = 'ENTRADA_INVALIDA';
  end if;

  -- Idempotência ---------------------------------------------------------------------------
  insert into operacao.requisicao(id, ator_usuario_id, operacao, chave_idempotencia, digest_entrada, estado, resultado_id, resultado_versao)
    values(gen_random_uuid(), ator, acao, e->>'chave_idempotencia', e->>'digest_idempotencia', 'concluida', linha, 1)
    on conflict (ator_usuario_id, operacao, chave_idempotencia) do nothing returning * into anterior;
  if not found then
    select * into anterior from operacao.requisicao r where r.ator_usuario_id = ator
      and r.operacao = acao and r.chave_idempotencia = e->>'chave_idempotencia';
    if anterior.digest_entrada is distinct from e->>'digest_idempotencia'
      or anterior.estado is distinct from 'concluida' or anterior.resultado_id is distinct from linha
      or not (exists(select 1 from financeiro.contrato_familia x where x.id = linha)
        or exists(select 1 from financeiro.cobranca x where x.id = linha)
        or exists(select 1 from financeiro.recebimento x where x.id = linha)) then
      insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
        values(gen_random_uuid(), ator, acao, objeto, alvo, 'negado', req);
      if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
      return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', 'conflito_idempotencia'), 'request_id', req);
    end if;
    repeticao := true;
  else
    -- Regras de negócio ----------------------------------------------------------------------
    begin
      if acao = 'api.registrar_contrato_familia' or acao = 'api.retificar_contrato_familia' then
        if acao = 'api.retificar_contrato_familia' then
          select * into c_contrato from financeiro.contrato_familia d where d.contrato_id = alvo
            and d.versao = (select max(z.versao) from financeiro.contrato_familia z where z.contrato_id = alvo);
          if not found then codigo := 'conflito'; else paciente := c_contrato.paciente_id; versao := c_contrato.versao + 1; end if;
        else
          versao := 1;
          if exists(select 1 from financeiro.contrato_familia d where d.contrato_id = alvo) then codigo := 'conflito'; end if;
        end if;
        if codigo is null then
          -- Um contrato vigente por caso de cada vez. A trava transacional por caso serializa
          -- dois lançamentos concorrentes do mesmo caso; a sobreposição é lida depois dela.
          perform pg_advisory_xact_lock(hashtextextended('financeiro.contrato_familia:' || paciente::text, 0));
          if exists(select 1 from (select distinct on (d.contrato_id) d.* from financeiro.contrato_familia d
              where d.paciente_id = paciente and d.contrato_id <> alvo order by d.contrato_id, d.versao desc) o
            where o.vigencia_inicio <= coalesce(v_fim, 'infinity'::date)
              and coalesce(o.vigencia_fim, 'infinity'::date) >= v_inicio) then
            codigo := 'conflito';
          end if;
          -- Corrigir a vigência não pode deixar mensalidade já lançada (e não cancelada) fora
          -- dela: o reajuste é encerrar este contrato e registrar outro, não reescrever o passado.
          if codigo is null and acao = 'api.retificar_contrato_familia' and exists(
              select 1 from (select distinct on (b.cobranca_id) b.* from financeiro.cobranca b
                where b.contrato_id = alvo order by b.cobranca_id, b.versao desc) m
              where not m.cancelada and (m.competencia < date_trunc('month', v_inicio)::date
                or (v_fim is not null and m.competencia > v_fim))) then
            codigo := 'conflito';
          end if;
        end if;
        if codigo is null then
          insert into financeiro.contrato_familia(id, contrato_id, versao, paciente_id, valor_mensal_centavos,
            valor_turno_avulso_centavos, vigencia_inicio, vigencia_fim, dia_vencimento, motivo_retificacao_cifrado, autor_usuario_id)
            values(linha, alvo, versao, paciente, v_valor, v_valor_avulso, v_inicio, v_fim, v_dia,
              case when versao > 1 then v_motivo end, ator);
        end if;
      elsif acao = 'api.registrar_cobranca' then
        -- Mesma trava do contrato: a mensalidade não corre contra uma correção de vigência.
        if v_tipo = 'mensalidade' then
          perform pg_advisory_xact_lock(hashtextextended('financeiro.contrato_familia:' || paciente::text, 0));
        end if;
        if exists(select 1 from financeiro.cobranca d where d.cobranca_id = alvo) then codigo := 'conflito';
        elsif v_tipo = 'mensalidade' and not exists(select 1 from (select distinct on (d.contrato_id) d.*
            from financeiro.contrato_familia d where d.contrato_id = v_contrato order by d.contrato_id, d.versao desc) o
          where o.paciente_id = paciente and o.vigencia_inicio < (competencia + interval '1 month')::date
            and (o.vigencia_fim is null or o.vigencia_fim >= competencia)) then
          codigo := 'conflito';
        -- O avulso do turno é do mês em que o turno encerrou (fuso de São Paulo).
        elsif v_origem_tipo = 'turno' and not exists(select 1 from cadastro.turno t where t.id = v_origem
            and t.paciente_id = paciente and t.situacao = 'encerrado'
            and (t.encerrado_em at time zone 'America/Sao_Paulo')::date >= competencia
            and (t.encerrado_em at time zone 'America/Sao_Paulo')::date < (competencia + interval '1 month')::date) then
          codigo := 'conflito';
        else
          insert into financeiro.cobranca(id, cobranca_id, versao, paciente_id, competencia, tipo, contrato_id,
            origem_tipo, origem_id, descricao_cifrada, valor_centavos, vencimento, autor_usuario_id)
            values(linha, alvo, 1, paciente, competencia, v_tipo, v_contrato, v_origem_tipo, v_origem,
              v_texto, v_valor, v_data, ator);
        end if;
      elsif acao = 'api.retificar_cobranca' then
        select * into c_cobranca from financeiro.cobranca d where d.cobranca_id = alvo
          and d.versao = (select max(z.versao) from financeiro.cobranca z where z.cobranca_id = alvo);
        if not found then codigo := 'conflito';
        else
          -- Caso, competência, tipo, contrato e origem não mudam: retificar corrige valor,
          -- vencimento e descrição, ou cancela (e descancela).
          insert into financeiro.cobranca(id, cobranca_id, versao, paciente_id, competencia, tipo, contrato_id,
            origem_tipo, origem_id, descricao_cifrada, valor_centavos, vencimento, cancelada,
            motivo_retificacao_cifrado, autor_usuario_id)
            values(linha, alvo, c_cobranca.versao + 1, c_cobranca.paciente_id, c_cobranca.competencia,
              c_cobranca.tipo, c_cobranca.contrato_id, c_cobranca.origem_tipo, c_cobranca.origem_id,
              v_texto, v_valor, v_data, v_cancelado, v_motivo, ator);
        end if;
      else
        if acao = 'api.retificar_recebimento' then
          select * into c_recebimento from financeiro.recebimento d where d.recebimento_id = alvo
            and d.versao = (select max(z.versao) from financeiro.recebimento z where z.recebimento_id = alvo);
          if not found then codigo := 'conflito'; else paciente := c_recebimento.paciente_id; versao := c_recebimento.versao + 1; end if;
        else
          versao := 1; v_cancelado := false;
          if exists(select 1 from financeiro.recebimento d where d.recebimento_id = alvo) then codigo := 'conflito'; end if;
        end if;
        -- A cobrança ligada precisa ser do mesmo caso.
        if codigo is null and v_cobranca is not null
          and not exists(select 1 from financeiro.cobranca b where b.cobranca_id = v_cobranca and b.paciente_id = paciente) then
          codigo := 'conflito';
        end if;
        if codigo is null then
          insert into financeiro.recebimento(id, recebimento_id, versao, paciente_id, cobranca_id, valor_centavos,
            data, forma, referencia_cifrada, cancelado, motivo_retificacao_cifrado, autor_usuario_id)
            values(linha, alvo, versao, paciente, v_cobranca, v_valor, v_data, v_forma, v_texto, v_cancelado,
              case when versao > 1 then v_motivo end, ator);
        end if;
      end if;
    exception when unique_violation or check_violation or foreign_key_violation or not_null_violation then
      codigo := 'conflito';
    end;
    if codigo is not null then
      delete from operacao.requisicao where id = anterior.id;
      insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
        values(gen_random_uuid(), ator, acao, objeto, alvo, 'negado', req);
      if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
      return jsonb_build_object('ok', false, 'erro', jsonb_build_object('codigo', codigo), 'request_id', req);
    end if;
  end if;

  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values(case when repeticao then gen_random_uuid() else auditoria_id end, ator, acao, objeto, alvo, 'permitido', req);
  if not found then raise exception using errcode = 'P0002', message = 'AUDITORIA_NAO_INSERIDA'; end if;
  -- Atestado vencido durante a escrita: nada fica (a transação inteira é desfeita).
  if fim <= clock_timestamp() then
    raise exception using errcode = 'PZ001', message = 'EXPIRACAO_INTERNA';
  end if;
  resultado := coalesce(
    (select to_jsonb(x) from financeiro.contrato_familia x where x.id = linha),
    (select to_jsonb(x) from financeiro.cobranca x where x.id = linha),
    (select to_jsonb(x) from financeiro.recebimento x where x.id = linha));
  return jsonb_build_object('ok', true, 'repeticao', repeticao, 'dados', resultado, 'request_id', req);
end $$;
revoke all on function api.financeiro_receita_privado(jsonb) from public, anon, authenticated, service_role;
alter function api.financeiro_receita_privado(jsonb) owner to ffcmapp_financeiro_receita_owner;

-- 4. EXECUTE dos auxiliares de atestado e audiência (do dono da audiência) -----------------
select set_config('ffcmapp.fr_migrador', current_user, true);
select set_config('ffcmapp.fr_tinha_audiencia', pg_has_role(current_user, 'ffcmapp_financeiro_audiencia_owner', 'SET')::text, true);
do $$ begin
  if current_setting('ffcmapp.fr_tinha_audiencia') = 'false' then
    if exists(select 1 from pg_auth_members m join pg_roles r on r.oid = m.roleid join pg_roles u on u.oid = m.member join pg_roles g on g.oid = m.grantor
      where r.rolname = 'ffcmapp_financeiro_audiencia_owner' and u.rolname = current_user and g.rolname = current_user) then
      raise exception 'MEMBERSHIP_AUDIENCIA_CONCEDENTE_EXISTENTE_SEM_SET';
    end if;
    execute format('grant ffcmapp_financeiro_audiencia_owner to %I with inherit false, set true granted by %I', current_user, current_user);
  end if;
end $$;
set local role ffcmapp_financeiro_audiencia_owner;
grant execute on function operacao.financeiro_atestado_privada(jsonb, text[]), operacao.financeiro_audiencia_privada(uuid, uuid)
  to ffcmapp_financeiro_receita_owner;
select set_config('role', current_setting('ffcmapp.fr_migrador'), true);
do $$ begin
  if current_setting('ffcmapp.fr_tinha_audiencia') = 'false' then
    execute format('revoke ffcmapp_financeiro_audiencia_owner from %I granted by %I', current_user, current_user);
  end if;
end $$;
set local role ffcmapp_financeiro_receita_owner;
revoke all on function api.financeiro_receita_privado(jsonb) from public, anon, authenticated, service_role;
select set_config('role', current_setting('ffcmapp.fr_migrador'), true);
revoke create on schema api from ffcmapp_financeiro_receita_owner;
revoke ffcmapp_financeiro_receita_owner from current_user;
commit;
