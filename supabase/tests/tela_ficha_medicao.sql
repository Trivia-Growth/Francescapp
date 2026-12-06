-- bff-ficha: medição local (não é prova; não roda no base-producao). Compara, no banco, a
-- abertura completa da ficha pelas rotas por bloco com a tela agregada (primeira dobra +
-- um pedido de blocos), para a Administradora e o Profissional com vínculo.
-- Uso, sobre um contêiner de ensaio com a migration aplicada:
--   psql -X -U supabase_admin -d postgres -f supabase/tests/tela_ficha_medicao.sql
-- Cada "pedido" das rotas antigas conta também a porta de sessão que a Edge chama antes
-- (`consultar_sessao_pedido_nativa`), como em produção; GoTrue e cofre ficam fora (Edge).
\set ON_ERROR_STOP on
\c - supabase_admin
begin;
\ir tela_ficha_fixture.sql
update identidade.configuracao_sistema set valor='["administrador","profissional"]' where chave='ffcm.telas.ficha.perfis';
set local track_functions = 'all';

create temporary table tf_medida(modo text, rotulo text, rodada int, ms numeric, pedidos int, eventos bigint,
  contexto bigint, atestado bigint, sessao bigint);
grant all on tf_medida to authenticated;

create function pg_temp.tf_contadores() returns bigint[] language sql as $$
 select array[coalesce(sum(calls) filter (where funcname='contexto_acesso_vigente'),0),
  coalesce(sum(calls) filter (where funcname='verificar_assinatura_atestado'),0),
  coalesce(sum(calls) filter (where funcname in ('consultar_sessao_nativa','consultar_sessao_pedido_nativa','sessao_nativa_leitura','sessao_nativa')),0)]
 from pg_stat_xact_user_functions $$;

do $$
declare rot text; i int; b text; t0 timestamptz; c0 bigint[]; c1 bigint[]; e0 bigint; n int; sid uuid; req uuid;
 e jsonb; r jsonb; antigos text[];
begin
 foreach rot in array array['A','P'] loop
  antigos := array['retrato','etapa','andamento','plano','pendencias','linha_tempo','documentos','rede','anamnese','relatos']
   || case when rot='A' then array['situacao'] else array['tarefas'] end;
  select a.sid into sid from tf_ator a where a.rotulo=rot;
  for i in 1..10 loop
   -- Antes: um pedido por bloco (andamento lê também o plano), cada um com a porta de sessão.
   c0 := pg_temp.tf_contadores(); e0 := (select count(*) from auditoria.evento); t0 := clock_timestamp(); n := 0;
   foreach b in array antigos loop
    perform pg_temp.tf_claims(rot);
    set local role authenticated;
    perform api.consultar_sessao_pedido_nativa(gen_random_uuid(),'GET /api/pacientes/~/x',false);
    reset role;
    perform pg_temp.tf_bloco(rot,b,'7f300000-0000-4000-8000-000000000001');
    n := n + 1;
   end loop;
   c1 := pg_temp.tf_contadores();
   insert into tf_medida values('rotas',rot,i,extract(epoch from clock_timestamp()-t0)*1000,n,
    (select count(*) from auditoria.evento)-e0,c1[1]-c0[1],c1[2]-c0[2],c1[3]-c0[3]);
   -- Depois: primeira dobra + um pedido com os blocos de baixo.
   c0 := pg_temp.tf_contadores(); e0 := (select count(*) from auditoria.evento); t0 := clock_timestamp();
   foreach b in array array['primeira','blocos'] loop
    perform pg_temp.tf_claims(rot);
    req := gen_random_uuid();
    e := jsonb_build_object('request_id',req,'paciente_id','7f300000-0000-4000-8000-000000000001')
      || case when b='blocos' then jsonb_build_object('nomes',case when rot='A' then '["plano","rede","anamnese","relatos"]'::jsonb
        else '["plano","rede","tarefas","anamnese","relatos"]'::jsonb end) else '{}'::jsonb end;
    e := pg_temp.tf_assinar(e,case when b='blocos' then 'api.tela_ficha_blocos' else 'api.tela_ficha' end);
    set local role authenticated;
    r := case when b='blocos' then api.tela_ficha_blocos(sid,req,e) else api.tela_ficha(sid,req,e) end;
    reset role;
    if r ? 'erro' then raise exception 'MEDICAO_RECUSA %',r; end if;
   end loop;
   c1 := pg_temp.tf_contadores();
   insert into tf_medida values('tela',rot,i,extract(epoch from clock_timestamp()-t0)*1000,2,
    (select count(*) from auditoria.evento)-e0,c1[1]-c0[1],c1[2]-c0[2],c1[3]-c0[3]);
  end loop;
 end loop;
end $$;

select modo, rotulo, count(*) rodadas,
 round(percentile_cont(0.5) within group (order by ms)::numeric,1) ms_p50,
 round(percentile_cont(0.95) within group (order by ms)::numeric,1) ms_p95,
 max(pedidos) pedidos_rpc, round(avg(eventos),1) eventos, round(avg(contexto),1) contexto_acesso_vigente,
 round(avg(atestado),1) verificar_atestado, round(avg(sessao),1) funcoes_sessao
from tf_medida where rodada > 1 group by 1,2 order by 2,1;
rollback;
