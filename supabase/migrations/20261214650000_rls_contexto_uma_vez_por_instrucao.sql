-- RLS: contexto de acesso avaliado uma vez por instrução, não por linha (bff-lista, frente A2;
-- coordenação 06/12/2026).
--
-- 28 políticas FOR SELECT chamavam `identidade.contexto_acesso_vigente(false)` direto no USING
-- (3 a 6 vezes cada em `cadastro.paciente`). Como a chamada não depende da linha, mas também não
-- vinha embrulhada num `(select …)`, o PostgreSQL revalidava a sessão inteira a cada linha lida
-- (~6 consultas, ~1–1,5 ms por linha). Com 200 casos fictícios: resumo da Carteira da
-- Administradora 1.003 → 88 ms, enriquecimento do CM 1.202 → 64 ms, sobre o esquema de produção.
--
-- Única mudança: cada `identidade.contexto_acesso_vigente(false)` dessas políticas vira
-- `(SELECT identidade.contexto_acesso_vigente(false) AS contexto)`, que o PostgreSQL avalia uma vez
-- por instrução (InitPlan). Mesma função, mesmos argumentos, mesmos predicados e papéis; a função
-- não lê a linha e, com `p_admitir = false`, só lê. Nenhuma outra política é tocada.
-- Reversão: o inverso da troca nas mesmas 28 políticas (`supabase/tests/rls_contexto_por_instrucao_producao.sql`
-- exercita a ida e a volta).
begin;
set local lock_timeout = '5s';
-- Expressões das políticas desparseadas com nomes totalmente qualificados e reaplicadas no mesmo
-- caminho de busca.
set local search_path = '';
select set_config('ffcmapp.rls_contexto_migrador', current_user, true),
  set_config('ffcmapp.rls_contexto_set', pg_has_role(current_user, 'ffcmapp_agenda_google_owner', 'SET')::text, true);
do $$
begin
  if current_setting('ffcmapp.rls_contexto_set') = 'false' then
    if exists (select 1 from pg_catalog.pg_auth_members where roleid = 'ffcmapp_agenda_google_owner'::pg_catalog.regrole
        and member = current_user::pg_catalog.regrole and grantor = current_user::pg_catalog.regrole) then
      raise exception 'MEMBERSHIP_AGENDA_GOOGLE_EXISTENTE_SEM_SET';
    end if;
    execute pg_catalog.format('grant ffcmapp_agenda_google_owner to %I with inherit false, set true granted by %I',
      current_user, current_user);
  end if;
end $$;

create temporary table rls_contexto_alvo(esquema text, tabela text, politica text, chamadas int) on commit drop;
insert into rls_contexto_alvo values
  ('cadastro','diario_registro','casos_diario',1),
  ('cadastro','encaminhamento','carteira_encaminhamento',1),
  ('cadastro','objetivo_cuidado','casos_objetivo',1),
  ('cadastro','paciente','anamnese_owner_paciente',3),
  ('cadastro','paciente','audio_transcricao_paciente',3),
  ('cadastro','paciente','carteira_nativa_paciente',3),
  ('cadastro','paciente','contexto_owner_paciente',3),
  ('cadastro','paciente','diario_owner_paciente',6),
  ('cadastro','paciente','documento_owner_paciente',3),
  ('cadastro','paciente','documento_owner_paciente_familiar',3),
  ('cadastro','paciente','encaminhamento_owner_paciente',3),
  ('cadastro','paciente','exportacao_paciente',3),
  ('cadastro','paciente','linha_tempo_leitura_paciente',6),
  ('cadastro','paciente','orientacao_owner_paciente',3),
  ('cadastro','paciente','orientacao_owner_paciente_familiar',3),
  ('cadastro','paciente','pendencia_owner_paciente',3),
  ('cadastro','paciente','plano_crise_owner_paciente',3),
  ('cadastro','paciente','plano_owner_paciente',3),
  ('cadastro','paciente','plano_owner_paciente_familiar',3),
  ('cadastro','paciente','rede_owner_paciente',3),
  ('cadastro','paciente','saude_owner_paciente',3),
  ('cadastro','paciente','tarefa_owner_paciente',3),
  ('cadastro','paciente','turno_owner_paciente',3),
  ('cadastro','tarefa_cuidado','casos_tarefa',1),
  ('cadastro','turno','casos_turno',1),
  ('identidade','acesso_gerenciado','casos_responsavel_gerenciado',1),
  ('identidade','agenda_google_vinculo_paciente','casos_vinculo_agenda',2),
  ('identidade','concessao_equipe','casos_responsavel_concessao',1);
grant select on rls_contexto_alvo to ffcmapp_agenda_google_owner;

do $$
declare
  chamada constant text := 'identidade.contexto_acesso_vigente(false)';
  embrulho constant text := '( SELECT identidade.contexto_acesso_vigente(false) AS contexto)';
  alvo record;
  pol record;
  novo text;
  feitas int := 0;
begin
  for alvo in select * from pg_temp.rls_contexto_alvo order by esquema, tabela, politica loop
    select p.qual, p.with_check, p.cmd into pol from pg_catalog.pg_policies p
      where p.schemaname = alvo.esquema and p.tablename = alvo.tabela and p.policyname = alvo.politica;
    if not found then raise exception 'RLS_CONTEXTO_POLITICA_AUSENTE %.%.%', alvo.esquema, alvo.tabela, alvo.politica; end if;
    if pol.cmd <> 'SELECT' or pol.with_check is not null
      or (pg_catalog.length(pol.qual) - pg_catalog.length(pg_catalog.replace(pol.qual, chamada, ''))) / pg_catalog.length(chamada) <> alvo.chamadas
      or pg_catalog.strpos(pol.qual, 'SELECT identidade.contexto_acesso_vigente') > 0
      or pol.qual ~ 'contexto_acesso_vigente\((?!false\))' then
      raise exception 'RLS_CONTEXTO_POLITICA_DIVERGENTE %.%.%', alvo.esquema, alvo.tabela, alvo.politica;
    end if;
    novo := pg_catalog.replace(pol.qual, chamada, embrulho);
    if alvo.tabela = 'agenda_google_vinculo_paciente' then
      execute 'set local role ffcmapp_agenda_google_owner';
    end if;
    execute pg_catalog.format('alter policy %I on %I.%I using (%s)', alvo.politica, alvo.esquema, alvo.tabela, novo);
    if alvo.tabela = 'agenda_google_vinculo_paciente' then
      perform pg_catalog.set_config('role', pg_catalog.current_setting('ffcmapp.rls_contexto_migrador'), true);
    end if;
    feitas := feitas + 1;
  end loop;
  if feitas <> 28 then raise exception 'RLS_CONTEXTO_CONTAGEM %', feitas; end if;
  -- Nenhuma política do banco fica com a chamada direta.
  if exists (select 1 from pg_catalog.pg_policies p
      where pg_catalog.replace(pg_catalog.replace(coalesce(p.qual, '') || ' ' || coalesce(p.with_check, ''), embrulho, ''),
        'SELECT identidade.contexto_acesso_vigente', '') like '%contexto_acesso_vigente%') then
    raise exception 'RLS_CONTEXTO_CHAMADA_DIRETA_RESTANTE';
  end if;
end $$;

do $$
begin
  if current_setting('ffcmapp.rls_contexto_set') = 'false' then
    execute pg_catalog.format('revoke ffcmapp_agenda_google_owner from %I granted by %I', current_user, current_user);
  end if;
end $$;
commit;
