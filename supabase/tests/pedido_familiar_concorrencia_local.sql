-- Última prova no contêiner descartável. O commit torna as fixtures visíveis aos dois backends.
\set ON_ERROR_STOP on
\c - supabase_admin
begin;
\ir pedido_familiar_fixture.sql
create extension if not exists dblink;
commit;
set search_path=public,extensions,pg_catalog;
select dblink_connect(nome,format('host=%L port=%L dbname=%L user=%L application_name=%L',
  current_setting('unix_socket_directories'),current_setting('port'),current_database(),current_user,nome))
  from unnest(array['pf1','pf2']) nome;

create function pg_temp.pf_disputa(atores text[],acoes text[],extras jsonb[],teto text default null) returns void language plpgsql as $$
declare
 caso uuid:='7f300000-0000-4000-8000-000000000001';
 t jsonb; nome text; pid integer; pids integer[]; consultas text[]; reqs uuid[];
 bloqueado boolean:=false; primeiro jsonb; segundo jsonb; alvo uuid;
begin
 for i in 1..2 loop
   nome:='pf'||i;
   perform pg_temp.tf_claims(atores[i]);
   t:=pg_temp.tf_assinar(pg_temp.pf_entrada(
     case when teto='autor' and i=2 then '7f300000-0000-4000-8000-000000000002'::uuid else caso end,
     acoes[i],extras[i]),'pedido_familiar.'||acoes[i]);
   reqs[i]:=(t#>>'{entrada,request_id}')::uuid;
   consultas[i]:=format('select api.pedido_familiar(%L::jsonb)',t);
   select n into strict pid from dblink(nome,'select pg_backend_pid()') x(n integer);
   pids[i]:=pid;
   perform dblink_exec(nome,format('begin; set local statement_timeout=''15s'';
     set local request.jwt.claims=%L; set local role authenticated',current_setting('request.jwt.claims')));
 end loop;
 select r into strict primeiro from dblink('pf1',consultas[1]) x(r jsonb);
 perform pg_temp.pf_ok(primeiro?'itens','primeira sessão legítima');
 perform pg_temp.pf_ok(dblink_send_query('pf2',consultas[2])=1,'segunda sessão');
 for i in 1..150 loop
   bloqueado:=pids[1]=any(pg_blocking_pids(pids[2]));
   exit when bloqueado;
   perform pg_sleep(0.02);
 end loop;
 perform pg_temp.pf_ok(bloqueado,'sem disputa observada');
 perform dblink_exec('pf1','commit');
 select r into strict segundo from dblink_get_result('pf2') x(r jsonb);
 perform * from dblink_get_result('pf2') x(r jsonb);
 perform dblink_exec('pf2','commit');
 if teto is not null then
   perform pg_temp.pf_ok(segundo='{"erro":{"codigo":"limite_excedido"}}'::jsonb
     and exists(select 1 from identidade.pedido_familiar where id=(extras[1]->>'id')::uuid and estado='pendente')
     and not exists(select 1 from identidade.pedido_familiar where id=(extras[2]->>'id')::uuid)
     and exists(select 1 from auditoria.evento where tipo_objeto='pedido_familiar' and request_id=reqs[2] and resultado='negado'
       and paciente_id is null and objeto_id is null),'última vaga '||teto);
 elsif acoes[1]='pedir' then
   select id into strict alvo from identidade.pedido_familiar
     where paciente_id=caso and email_hmac=extras[1]->>'email_hmac' and estado='pendente';
   perform pg_temp.pf_ok(primeiro#>>'{itens,0,id}'<>segundo#>>'{itens,0,id}'
     and (select count(*) from identidade.recibo_familiar where pedido_id=alvo)=2
     and (select count(*) from auditoria.evento where request_id=any(reqs) and objeto_id=alvo
       and acao='pedido_familiar.pedir' and resultado='permitido')=2,'protocolos e pendência');
 else
   select pedido_id into strict alvo from identidade.recibo_familiar where id=(extras[1]->>'recibo_id')::uuid;
   perform pg_temp.pf_ok(segundo#>>'{erro,codigo}'='sem_permissao'
     and (select estado from identidade.pedido_familiar where id=alvo)=
       (case when acoes[1]='aprovar' then 'aprovado' else 'recusado' end)
     and (select count(*) from identidade.convite_familiar where id=alvo)=
       (case when acoes[1]='aprovar' then 1 else 0 end)
     and (select count(*) from auditoria.evento where objeto_id=alvo and resultado='permitido'
       and acao in ('pedido_familiar.aprovar','pedido_familiar.recusar'))=1
     and exists(select 1 from auditoria.evento where request_id=reqs[1] and objeto_id=alvo
       and ator_usuario_id=pg_temp.pf_id(atores[1]) and resultado='permitido')
     and exists(select 1 from auditoria.evento where tipo_objeto='pedido_familiar' and request_id=reqs[2] and objeto_id is null
       and paciente_id is null and ator_usuario_id=pg_temp.pf_id(atores[2]) and resultado='negado'),
     'decisão única com tentativa negada');
 end if;
end $$;

-- Uma transação por leitura de fila, liberando FOR SHARE antes da disputa.
select pg_temp.pf_disputa(array['M','M2'],array['pedir','pedir'],
  array[pg_temp.pf_dados(repeat('d',43)),pg_temp.pf_dados(repeat('d',43))]);
create temp table alvo as select jsonb_build_object('recibo_id',
  pg_temp.pf_rpc('C','7f300000-0000-4000-8000-000000000001','fila')#>>'{itens,0,recibo_id}') as decisao;
select pg_temp.pf_disputa(array['A','C'],array['recusar','aprovar'],array[decisao,decisao]) from alvo;
select pg_temp.pf_disputa(array['M','M2'],array['pedir','pedir'],
  array[pg_temp.pf_dados(repeat('e',43)),pg_temp.pf_dados(repeat('e',43))]);
update alvo set decisao=jsonb_build_object('recibo_id',
  pg_temp.pf_rpc('A','7f300000-0000-4000-8000-000000000001','fila')#>>'{itens,0,recibo_id}');
select pg_temp.pf_disputa(array['C','A'],array['aprovar','aprovar'],array[decisao,decisao]) from alvo;
-- Última vaga individual, mesmo ator em dois casos. Depois, dois autores no mesmo caso.
select pg_temp.pf_conceder('M','7f300000-0000-4000-8000-000000000002');
select pg_temp.pf_preencher('M',1,4);
select pg_temp.pf_disputa(array['M','M'],array['pedir','pedir'],
  array[pg_temp.pf_dados(repeat('h',43)),pg_temp.pf_dados(repeat('i',43))],'autor');
select pg_temp.pf_ok((select count(*) from identidade.pedido_familiar where estado='pendente')=5,'cinco abertas');
select pg_temp.pf_preencher('M2',6,10);
select pg_temp.pf_preencher('M3',11,15);
select pg_temp.pf_preencher('M4',16,19);
select pg_temp.pf_disputa(array['M5','M6'],array['pedir','pedir'],
  array[pg_temp.pf_dados(repeat('j',43)),pg_temp.pf_dados(repeat('k',43))],'caso');
select pg_temp.pf_ok((select count(*) from identidade.pedido_familiar where estado='pendente')=20,'vinte abertas');
select dblink_disconnect('pf1'),dblink_disconnect('pf2');
do $$ begin raise notice 'PEDIDO_DUPLICATA_RECUSA_APROVACAO_CONCORRENTES_OK'; end $$;
