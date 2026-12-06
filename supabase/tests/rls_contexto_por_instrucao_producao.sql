-- RLS com o contexto de acesso avaliado uma vez por instrução (migration 20261214650000), sobre o
-- esquema de produção:
--   1. catálogo: as 20 políticas de `cadastro.paciente` trazem só a chamada embrulhada; nenhuma
--      política do banco fica com chamada direta; nenhuma no WITH CHECK;
--   2. paridade: para cada papel dono dessas políticas e cada perfil fictício, os casos visíveis
--      são os mesmos com a política nova e com a antiga (restaurada na própria transação), em dois
--      estados: normal e com sessões e vínculos revogados. Perfis: Administradora (A), CM (C),
--      Profissional com vínculo (P) e sem (S), Financeiro (F), Família dedicada (M), Família
--      gerenciada com conta interna (G) e pedido sem claims (X);
--   3. positivos e negativos explícitos;
--   4. no plano de cada papel dono, a forma nova nunca deixa o contexto num filtro por linha (o efeito
--      nas RPCs, onde a antiga avaliava por linha, está em rls_contexto_por_instrucao_medicao.sql).
-- Janela documentada na migration: a decisão vale para a instrução inteira; a seguinte reavalia
-- (aqui, a revogação feita antes de cada leitura é vista na leitura seguinte).
\set ON_ERROR_STOP on
\c - supabase_admin
begin;
\ir tela_ficha_fixture.sql

-- Família gerenciada (G): conta interna ativa (sem concessão de equipe, como no fluxo real), sessão
-- `interno` e vínculo com o caso 1.
insert into tf_ator values ('G','7f000000-0000-4000-8000-0000000000e2','7f100000-0000-4000-8000-0000000000e2','familia');
insert into auth.users(id,email,email_confirmed_at,aud,role,raw_app_meta_data)
 values('7f000000-0000-4000-8000-0000000000e2','familia-g@example.test',clock_timestamp(),'authenticated','authenticated',
  jsonb_build_object('ffcm_provisionamento_id','7f600000-0000-4000-8000-0000000000e2'));
insert into auth.sessions(id,user_id) values('7f100000-0000-4000-8000-0000000000e2','7f000000-0000-4000-8000-0000000000e2');
insert into public.usuario(id,perfil) values('7f000000-0000-4000-8000-0000000000e2','familia');
insert into identidade.acesso_gerenciado(operacao_id,usuario_id,nome_cifrado,email_cifrado,motivo_cifrado,email_hmac,funcao,metodo,estado,
  concessao_id,criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
 values('7f600000-0000-4000-8000-0000000000e2','7f000000-0000-4000-8000-0000000000e2',pg_temp.tf_env(),pg_temp.tf_env(),pg_temp.tf_env(),
  identidade.email_auth_hmac_nativo('7f000000-0000-4000-8000-0000000000e2'),'familia','interno','ativo',
  null,'7f000000-0000-4000-8000-00000000000a','rc-g',repeat('a',43));
insert into identidade.sessao(session_id,usuario_id,metodo)
 values('7f100000-0000-4000-8000-0000000000e2','7f000000-0000-4000-8000-0000000000e2','interno');
set local session_replication_role = replica;
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
 values(gen_random_uuid(),'7f300000-0000-4000-8000-000000000001','7f000000-0000-4000-8000-0000000000e2',
  '7f000000-0000-4000-8000-00000000000a',pg_temp.tf_env());
set local session_replication_role = origin;

do $$
declare c jsonb;
begin
 perform pg_temp.tf_claims('G');
 c := identidade.contexto_acesso_vigente(false);
 if c->>'perfil' is distinct from 'familia' or c->>'metodo' is distinct from 'interno' then
  raise exception 'RC_FAMILIA_GERENCIADA_SEM_CONTEXTO %', c; end if;
end $$;

create temporary table rc_alvo as
 select p.policyname politica, r papel from pg_policies p cross join unnest(p.roles) r
 where p.schemaname = 'cadastro' and p.tablename = 'paciente' and coalesce(p.qual,'') like '%contexto_acesso_vigente%';

do $$
begin
 -- (1) Catálogo.
 if (select count(distinct politica) from rc_alvo) <> 20 then
  raise exception 'RC_CONTAGEM %', (select count(distinct politica) from rc_alvo); end if;
 if exists (select 1 from pg_policies p, lateral (select coalesce(p.qual,'') || ' ' || coalesce(p.with_check,'') e) x
   where (select count(*) from regexp_matches(x.e, 'contexto_acesso_vigente\(', 'g'))
     <> (select count(*) from regexp_matches(x.e, 'SELECT \(?identidade\.contexto_acesso_vigente\(', 'g'))) then
  raise exception 'RC_CHAMADA_DIRETA_RESTANTE'; end if;
 if exists (select 1 from pg_policies p where p.schemaname='cadastro' and p.tablename='paciente'
   and coalesce(p.qual,'') like '%contexto_acesso_vigente%'
   and p.qual not like '%( SELECT identidade.contexto_acesso_vigente(false) AS contexto)%') then
  raise exception 'RC_POLITICA_SEM_FORMA_NOVA'; end if;
 if exists (select 1 from pg_policies p where coalesce(p.with_check,'') like '%contexto_acesso_vigente%') then
  raise exception 'RC_WITH_CHECK_INESPERADO'; end if;
 raise notice 'RC_CATALOGO_OK';
end $$;

-- Casos visíveis em `cadastro.paciente` para um papel dono, com as claims de um perfil (X: nenhuma).
create function pg_temp.rc_visiveis(papel text, rot text) returns text language plpgsql as $$
declare r text;
begin
 if rot = 'X' then perform set_config('request.jwt.claims', '', true);
 else perform pg_temp.tf_claims(rot); end if;
 execute format('set local role %I', papel);
 select coalesce(string_agg(id::text, ',' order by id), '') into r from cadastro.paciente;
 reset role;
 return r;
exception when others then
 reset role;
 return 'erro:' || sqlstate;
end $$;
create function pg_temp.rc_trocar(para_nova boolean) returns void language plpgsql as $$
declare x record;
begin
 for x in select distinct p.policyname, p.qual from pg_policies p join rc_alvo a on a.politica = p.policyname
   where p.schemaname = 'cadastro' and p.tablename = 'paciente' loop
  execute format('alter policy %I on cadastro.paciente using (%s)', x.policyname,
   case when para_nova then replace(x.qual, 'identidade.contexto_acesso_vigente(false)', '( SELECT identidade.contexto_acesso_vigente(false) AS contexto)')
   else replace(x.qual, '( SELECT identidade.contexto_acesso_vigente(false) AS contexto)', 'identidade.contexto_acesso_vigente(false)') end);
 end loop;
end $$;
create function pg_temp.rc_revogar(sim boolean) returns void language plpgsql as $$
begin
 -- Sessão da Administradora e da Família gerenciada revogadas; vínculo do Profissional revogado.
 update identidade.sessao set revogada_em = case when sim then clock_timestamp() end,
   revogada_por_usuario_id = case when sim then '7f000000-0000-4000-8000-00000000000c'::uuid end,
   motivo_revogacao_cifrado = case when sim then pg_temp.tf_env() end
  where session_id in ('7f100000-0000-4000-8000-00000000000a','7f100000-0000-4000-8000-0000000000e2');
 update cadastro.acesso_paciente set revogada_em = case when sim then clock_timestamp() end,
   revogado_por_usuario_id = case when sim then '7f000000-0000-4000-8000-00000000000a'::uuid end,
   motivo_revogacao_cifrado = case when sim then pg_temp.tf_env() end
  where usuario_id = '7f000000-0000-4000-8000-00000000000b';
end $$;

create temporary table rc_resultado(versao text, estado text, papel text, rot text, linhas text);
do $$
declare versao text; estado text; papel text; rot text;
begin
 foreach versao in array array['nova','antiga'] loop
  perform pg_temp.rc_trocar(versao = 'nova');
  foreach estado in array array['normal','revogado'] loop
   perform pg_temp.rc_revogar(estado = 'revogado');
   for papel in select distinct a.papel from rc_alvo a loop
    foreach rot in array array['A','C','P','S','F','M','G','X'] loop
     insert into rc_resultado values (versao, estado, papel, rot, pg_temp.rc_visiveis(papel, rot));
    end loop;
   end loop;
  end loop;
  perform pg_temp.rc_revogar(false);
 end loop;
 perform pg_temp.rc_trocar(true);
end $$;

do $$
declare x record; n int; caso1 constant text := '7f300000-0000-4000-8000-000000000001';
 vis text;
begin
 -- (2) Paridade.
 select count(*) into n from rc_resultado where versao = 'nova';
 for x in select a.estado, a.papel, a.rot, a.linhas antiga, b.linhas nova from rc_resultado a
   join rc_resultado b using (estado, papel, rot) where a.versao = 'antiga' and b.versao = 'nova' loop
  if x.antiga is distinct from x.nova then
   raise exception 'RC_PARIDADE % % % antiga=% nova=%', x.estado, x.papel, x.rot, x.antiga, x.nova; end if;
 end loop;
 if exists (select 1 from rc_resultado where linhas like 'erro:%') then
  raise exception 'RC_ERRO_DE_LEITURA %', (select array_agg(distinct papel || ' ' || rot || ' ' || linhas) from rc_resultado where linhas like 'erro:%'); end if;
 -- (3) Positivos e negativos explícitos.
 select linhas into vis from rc_resultado where versao='nova' and estado='normal' and papel='ffcmapp_carteira_owner' and rot='A';
 if vis not like '%7f300000-0000-4000-8000-000000000001%' or vis not like '%7f300000-0000-4000-8000-000000000002%' then raise exception 'RC_ADMIN %', vis; end if;
 if exists (select 1 from rc_resultado where versao='nova' and estado='normal' and papel='ffcmapp_carteira_owner'
   and rot in ('C','P') and linhas <> caso1) then raise exception 'RC_VINCULADOS'; end if;
 if exists (select 1 from rc_resultado where versao='nova' and papel='ffcmapp_carteira_owner'
   and rot in ('S','F','M','G','X') and linhas <> '') then raise exception 'RC_CARTEIRA_FORA_DO_ALCANCE'; end if;
 -- Sem claims nenhum papel vê caso; sessão revogada (A, G) não vê nada em papel nenhum. O vínculo
 -- revogado (P) tira o caso onde a política codifica o vínculo (carteira); nas políticas de domínio
 -- que só exigem sessão de equipe válida, o vínculo é conferido no corpo das funções (inalterado).
 if exists (select 1 from rc_resultado where versao='nova' and rot='X' and linhas <> '') then raise exception 'RC_SEM_CLAIMS_VE'; end if;
 if exists (select 1 from rc_resultado where versao='nova' and estado='revogado' and rot in ('A','G') and linhas <> '') then
  raise exception 'RC_SESSAO_REVOGADA_VE %', (select array_agg(papel || ' ' || rot) from rc_resultado where versao='nova' and estado='revogado' and rot in ('A','G') and linhas <> ''); end if;
 if (select linhas from rc_resultado where versao='nova' and estado='revogado' and papel='ffcmapp_carteira_owner' and rot='P') <> '' then
  raise exception 'RC_VINCULO_REVOGADO_VE'; end if;
 -- Família: alguma política familiar entrega o caso 1 à Família gerenciada, e nenhuma entrega o caso 2.
 if not exists (select 1 from rc_resultado where versao='nova' and estado='normal' and rot='G' and linhas = caso1) then
  raise exception 'RC_FAMILIA_GERENCIADA_SEM_CASO %', (select array_agg(papel || '=' || linhas) from rc_resultado where versao='nova' and estado='normal' and rot='G'); end if;
 if exists (select 1 from rc_resultado where versao='nova' and rot in ('M','G') and linhas like '%000000000002%') then
  raise exception 'RC_FAMILIA_OUTRO_CASO'; end if;
 raise notice 'RC_PARIDADE_OK % comparacoes', n;
end $$;

-- Plano da leitura de `cadastro.paciente` sob o owner da carteira (Administradora): na forma nova,
-- o contexto aparece só como saída de InitPlan (avaliado uma vez por instrução); na antiga, dentro
-- de um filtro avaliado por linha. Conferido no plano, que não depende de contagem por amostra.
create function pg_temp.rc_plano(papel text) returns text language plpgsql as $$
declare linha text; plano text := '';
begin
 perform pg_temp.tf_claims('A');
 execute format('set local role %I', papel);
 for linha in execute 'explain (verbose, costs off) select id from cadastro.paciente' loop
  plano := plano || linha || E'\n';
 end loop;
 reset role;
 return plano;
end $$;

do $$
declare nova text; antiga text; filtro_nova int; filtro_antiga int; papel text; por_linha text[] := '{}';
begin
 -- (4) Plano por papel dono, nas duas formas. Na nova, o contexto nunca fica num filtro avaliado por
 -- linha, qualquer que seja a forma da consulta. Na antiga, a leitura simples pode ter o EXISTS içado
 -- pelo planejador (registrado no aviso); a avaliação por linha aparecia nas consultas das RPCs
 -- (laços aninhados com o sinal por caso), medida em `rls_contexto_por_instrucao_medicao.sql`.
 for papel in select distinct a.papel from rc_alvo a order by 1 loop
  nova := pg_temp.rc_plano(papel);
  perform pg_temp.rc_trocar(false);
  antiga := pg_temp.rc_plano(papel);
  perform pg_temp.rc_trocar(true);
  select count(*) into filtro_nova from regexp_split_to_table(nova, E'\n') l
   where l ~ '(Filter|Cond):' and l like '%contexto_acesso_vigente%';
  select count(*) into filtro_antiga from regexp_split_to_table(antiga, E'\n') l
   where l ~ '(Filter|Cond):' and l like '%contexto_acesso_vigente%';
  if filtro_nova <> 0 then raise exception 'RC_PLANO_NOVO_POR_LINHA % %', papel, nova; end if;
  if filtro_antiga > 0 then por_linha := por_linha || papel; end if;
 end loop;
 raise notice 'RC_PLANO_OK forma nova sem contexto em filtro por linha nos % papéis; na antiga havia em %: %',
  (select count(distinct a.papel) from rc_alvo a), cardinality(por_linha), por_linha;
end $$;

select 'rls_contexto_por_instrucao_producao: ok' as resultado;
rollback;
