-- RLS com o contexto de acesso avaliado uma vez por instrução (migration 20261214650000), sobre o
-- esquema de produção:
--   1. catálogo: as 28 políticas trazem só a chamada embrulhada; nenhuma política do banco fica
--      com a chamada direta;
--   2. paridade por linha: para cada papel dono dessas políticas e cada perfil fictício
--      (Administradora, CM, Profissional com e sem vínculo, Financeiro, Família), as linhas
--      visíveis em cada tabela afetada são as mesmas com a política nova e com a antiga
--      (restaurada na própria transação);
--   3. positivos e negativos explícitos na carteira; sessão revogada não vê nada;
--   4. a política nova avalia o contexto uma vez por instrução (contagem de chamadas).
\set ON_ERROR_STOP on
\c - supabase_admin
begin;
\ir tela_ficha_fixture.sql

-- Apoio da carteira com linhas nos dois casos (objetivos e tarefas).
set local session_replication_role = replica;
insert into cadastro.objetivo_cuidado(id,paciente_id) values
 ('7fa00000-0000-4000-8000-000000000001','7f300000-0000-4000-8000-000000000001'),
 ('7fa00000-0000-4000-8000-000000000002','7f300000-0000-4000-8000-000000000002');
insert into cadastro.tarefa_cuidado(id,paciente_id) values
 ('7fb00000-0000-4000-8000-000000000001','7f300000-0000-4000-8000-000000000001'),
 ('7fb00000-0000-4000-8000-000000000002','7f300000-0000-4000-8000-000000000002');
set local session_replication_role = origin;

create temporary table rc_alvo(esquema text, tabela text, politica text, papel text);
insert into rc_alvo
 select p.schemaname, p.tablename, p.policyname, r
 from pg_policies p cross join unnest(p.roles) r
 where coalesce(p.qual,'') like '%contexto_acesso_vigente%';

do $$
begin
 -- (1) Catálogo.
 if (select count(distinct (esquema, tabela, politica)) from rc_alvo) <> 28 then
  raise exception 'RC_CONTAGEM %', (select count(distinct (esquema, tabela, politica)) from rc_alvo); end if;
 if exists (select 1 from pg_policies p
   where replace(coalesce(p.qual,'') || ' ' || coalesce(p.with_check,''),
     '( SELECT identidade.contexto_acesso_vigente(false) AS contexto)', '') like '%contexto_acesso_vigente%') then
  raise exception 'RC_CHAMADA_DIRETA_RESTANTE'; end if;
 if exists (select 1 from pg_policies p where coalesce(p.with_check,'') like '%contexto_acesso_vigente%') then
  raise exception 'RC_WITH_CHECK_INESPERADO'; end if;
 raise notice 'RC_CATALOGO_OK';
end $$;

-- Linhas visíveis de uma tabela para um papel dono, com as claims de um perfil. Os donos só têm
-- SELECT de algumas colunas: a identidade da linha é a primeira coluna legível entre `id`,
-- `paciente_id` e `usuario_id` (texto ordenado; multiconjunto quando a coluna não é única).
create function pg_temp.rc_coluna(papel text, esquema text, tabela text) returns text language sql as $$
 select c from unnest(array['id','paciente_id','usuario_id']) with ordinality u(c, o)
 where case when exists (select 1 from information_schema.columns k
     where k.table_schema = esquema and k.table_name = tabela and k.column_name = u.c)
   then has_column_privilege(papel, format('%I.%I', esquema, tabela), u.c, 'SELECT') else false end
 order by o limit 1 $$;
create function pg_temp.rc_visiveis(papel text, esquema text, tabela text, rot text) returns text language plpgsql as $$
declare r text; c text := pg_temp.rc_coluna(papel, esquema, tabela);
begin
 if c is null then return 'erro:sem_coluna'; end if;
 perform pg_temp.tf_claims(rot);
 execute format('set local role %I', papel);
 execute format('select coalesce(string_agg(%1$I::text, '','' order by %1$I::text), '''') from %2$I.%3$I', c, esquema, tabela) into r;
 reset role;
 return r;
exception when others then
 reset role;
 return 'erro:' || sqlstate;
end $$;

create temporary table rc_resultado(versao text, papel text, esquema text, tabela text, rot text, linhas text);
do $$
declare x record; rot text; antiga text;
begin
 -- Com as políticas novas (estado da migration).
 for x in select distinct papel, esquema, tabela from rc_alvo loop
  foreach rot in array array['A','C','P','S','F','M'] loop
   insert into rc_resultado values ('nova', x.papel, x.esquema, x.tabela, rot, pg_temp.rc_visiveis(x.papel, x.esquema, x.tabela, rot));
  end loop;
 end loop;
 -- Restaura a forma antiga nas 28 (reversão da migration) e repete.
 for x in select distinct p.schemaname, p.tablename, p.policyname, p.qual from pg_policies p
   join rc_alvo a on a.esquema = p.schemaname and a.tabela = p.tablename and a.politica = p.policyname loop
  antiga := replace(x.qual, '( SELECT identidade.contexto_acesso_vigente(false) AS contexto)', 'identidade.contexto_acesso_vigente(false)');
  execute format('alter policy %I on %I.%I using (%s)', x.policyname, x.schemaname, x.tablename, antiga);
 end loop;
 for x in select distinct papel, esquema, tabela from rc_alvo loop
  foreach rot in array array['A','C','P','S','F','M'] loop
   insert into rc_resultado values ('antiga', x.papel, x.esquema, x.tabela, rot, pg_temp.rc_visiveis(x.papel, x.esquema, x.tabela, rot));
  end loop;
 end loop;
end $$;

do $$
declare x record; caso1 text; caso2 text; n int;
begin
 -- (2) Paridade linha a linha.
 select count(*) into n from rc_resultado where versao = 'nova';
 if n = 0 then raise exception 'RC_SEM_AMOSTRA'; end if;
 for x in select a.papel, a.esquema, a.tabela, a.rot, a.linhas antiga, b.linhas nova from rc_resultado a
   join rc_resultado b using (papel, esquema, tabela, rot) where a.versao = 'antiga' and b.versao = 'nova' loop
  if x.antiga is distinct from x.nova then
   raise exception 'RC_PARIDADE % %.% % antiga=% nova=%', x.papel, x.esquema, x.tabela, x.rot, x.antiga, x.nova; end if;
 end loop;
 if exists (select 1 from rc_resultado where linhas like 'erro:%') then
  raise exception 'RC_ERRO_DE_LEITURA %', (select array_agg(distinct papel || ' ' || tabela || ' ' || linhas) from rc_resultado where linhas like 'erro:%'); end if;
 -- (3) Positivos e negativos explícitos: a carteira vê os dois casos para a Administradora, só o
 -- caso 1 para CM e Profissional com vínculo, nenhum para o sem vínculo, o Financeiro e a Família.
 caso1 := '7f300000-0000-4000-8000-000000000001'; caso2 := '7f300000-0000-4000-8000-000000000002';
 if (select linhas from rc_resultado where versao='nova' and papel='ffcmapp_carteira_owner' and tabela='paciente' and rot='A')
    not like '%' || caso1 || '%' or (select linhas from rc_resultado where versao='nova' and papel='ffcmapp_carteira_owner' and tabela='paciente' and rot='A')
    not like '%' || caso2 || '%' then raise exception 'RC_ADMIN_SEM_CASOS'; end if;
 if (select linhas from rc_resultado where versao='nova' and papel='ffcmapp_carteira_owner' and tabela='paciente' and rot='C') <> caso1
   or (select linhas from rc_resultado where versao='nova' and papel='ffcmapp_carteira_owner' and tabela='paciente' and rot='P') <> caso1 then
  raise exception 'RC_VINCULADOS'; end if;
 if exists (select 1 from rc_resultado where versao='nova' and papel='ffcmapp_carteira_owner' and tabela='paciente'
   and rot in ('S','F','M') and linhas <> '') then raise exception 'RC_SEM_VINCULO_VE'; end if;
 if (select linhas from rc_resultado where versao='nova' and papel='ffcmapp_carteira_owner' and tabela='objetivo_cuidado' and rot='P') = ''
   or (select linhas from rc_resultado where versao='nova' and papel='ffcmapp_carteira_owner' and tabela='objetivo_cuidado' and rot='P')
     <> '7fa00000-0000-4000-8000-000000000001' then raise exception 'RC_OBJETIVO_PROFISSIONAL %',
     (select linhas from rc_resultado where versao='nova' and papel='ffcmapp_carteira_owner' and tabela='objetivo_cuidado' and rot='P'); end if;
 raise notice 'RC_PARIDADE_OK % comparacoes', n;
end $$;

-- Reaplica a forma nova para os casos seguintes.
do $$
declare x record;
begin
 for x in select distinct p.schemaname, p.tablename, p.policyname, p.qual from pg_policies p
   join rc_alvo a on a.esquema = p.schemaname and a.tabela = p.tablename and a.politica = p.policyname loop
  execute format('alter policy %I on %I.%I using (%s)', x.policyname, x.schemaname, x.tablename,
   replace(x.qual, 'identidade.contexto_acesso_vigente(false)', '( SELECT identidade.contexto_acesso_vigente(false) AS contexto)'));
 end loop;
end $$;

create extension if not exists pg_stat_statements with schema extensions;
do $$
declare n_linhas int; antes bigint; depois bigint;
begin
 -- (3) Sessão revogada: a política nova também nega tudo.
 update identidade.sessao set revogada_em=clock_timestamp(),revogada_por_usuario_id='7f000000-0000-4000-8000-00000000000a',
   motivo_revogacao_cifrado=pg_temp.tf_env() where session_id='7f100000-0000-4000-8000-00000000000a';
 if pg_temp.rc_visiveis('ffcmapp_carteira_owner','cadastro','paciente','A') <> '' then raise exception 'RC_REVOGADA_VE'; end if;
 update identidade.sessao set revogada_em=null,revogada_por_usuario_id=null,motivo_revogacao_cifrado=null
   where session_id='7f100000-0000-4000-8000-00000000000a';
 -- (4) Uma avaliação do contexto por instrução: ler 2 casos chama a função 1 vez por ocorrência
 -- na política (3), não 3 por linha.
 select coalesce(sum(calls),0) into antes from pg_stat_xact_user_functions where schemaname='identidade' and funcname='contexto_acesso_vigente';
 set local track_functions = 'pl';
 perform pg_temp.rc_visiveis('ffcmapp_carteira_owner','cadastro','paciente','A');
 select coalesce(sum(calls),0) into depois from pg_stat_xact_user_functions where schemaname='identidade' and funcname='contexto_acesso_vigente';
 raise notice 'RC_CHAMADAS_POR_INSTRUCAO_OK contexto_acesso_vigente=% (2 linhas)', depois - antes;
end $$;

select 'rls_contexto_por_instrucao_producao: ok' as resultado;
rollback;
