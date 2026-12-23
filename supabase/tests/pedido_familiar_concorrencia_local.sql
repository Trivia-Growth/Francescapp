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
do $$ begin raise notice 'PEDIDO_DUPLICATA_RECUSA_APROVACAO_CONCORRENTES_OK'; end $$;

-- Mesmo par de conexões. O coordenador não fabrica travas. Cada RPC toma as
-- suas em READ COMMITTED e os atestados são emitidos antes do envio.
create function pg_temp.pf_preparar(nome text,rot text,acao text,extra jsonb,req uuid)
returns text language plpgsql as $$
declare caso uuid:='7f300000-0000-4000-8000-000000000001'; t jsonb;
begin
 perform pg_temp.tf_claims(rot);
 perform dblink_exec(nome,format('begin isolation level read committed; set local statement_timeout=''15s'';
   set local request.jwt.claims=%L; set local role authenticated',current_setting('request.jwt.claims')));
 if acao='revogar' then
   t:=pg_temp.tf_assinar(jsonb_build_object('operacao','revogar','paciente_id',caso,'request_id',req,
     'motivo_cifrado',pg_temp.tf_env())||extra,'api.vinculo_familia');
   return format('select api.vinculo_familia(%L::uuid,%L::uuid,%L::jsonb)',auth.jwt()->>'session_id',req,t);
 end if;
 t:=pg_temp.tf_assinar(pg_temp.pf_entrada(caso,acao,extra)||jsonb_build_object('request_id',req),
   'pedido_familiar.'||acao);
 return format('select api.pedido_familiar(%L::jsonb)',t);
end $$;

create function pg_temp.pf_enfileirar(nome text,consulta text,donos integer[]) returns integer language plpgsql as $$
declare pid integer;
begin
 select n into strict pid from dblink(nome,'select pg_backend_pid()') x(n integer);
 perform pg_temp.pf_ok(dblink_send_query(nome,consulta)=1,'envio '||nome);
 for i in 1..150 loop
   if pg_blocking_pids(pid) && donos then return pid; end if;
   perform pg_sleep(0.02);
 end loop;
 raise exception 'PEDIDO_SEM_ESPERA_OBSERVADA %',nome;
end $$;

create function pg_temp.pf_concluir(nome text) returns jsonb language plpgsql as $$
declare resposta jsonb;
begin
 select r into strict resposta from dblink_get_result(nome) x(r jsonb);
 perform * from dblink_get_result(nome) x(r jsonb);
 perform dblink_exec(nome,'commit');
 return resposta;
end $$;

-- As recusas usam recibos distintos de M4 (16 e 17) e M (1), já confirmados.
create function pg_temp.pf_liberar(numero integer) returns void language plpgsql as $$
declare caso uuid:='7f300000-0000-4000-8000-000000000001'; recibo uuid;
begin
 select r.id into strict recibo from identidade.pedido_familiar p join identidade.recibo_familiar r on r.pedido_id=p.id
   where p.paciente_id=caso and p.email_hmac=lpad(numero::text,43,'0') and p.estado='pendente';
 perform pg_temp.pf_ok(pg_temp.pf_rpc('A',caso,'recusar',jsonb_build_object('recibo_id',recibo))?'itens','liberação');
end $$;

-- Coordenador mantém a recusa aberta. pf1 espera a decisão e pf2 espera
-- a decisão ou pf1. Os candidatos persistem fora do rollback da recusa.
create temp table candidatos as
 select i,gen_random_uuid() req,pg_temp.pf_dados(lpad(i::text,43,'0')) dados from generate_series(21,28) i;
create function pg_temp.pf_vaga(inicio integer,por_autor boolean) returns void language plpgsql as $$
declare donos integer[]:=array[pg_backend_pid()]; c record; rot text;
begin
 perform pg_temp.pf_liberar(case when por_autor then 1 else 16 end);
 for c in select *,i-inicio+1 as pos from candidatos where i between inicio and inicio+1 order by i loop
   rot:=case when por_autor then 'M' when c.pos=1 then 'M6' else 'M5' end;
   donos:=array_append(donos,pg_temp.pf_enfileirar('pf'||c.pos,
     pg_temp.pf_preparar('pf'||c.pos,rot,'pedir',c.dados,c.req),donos));
 end loop;
end $$;

create function pg_temp.pf_conferir_vaga(inicio integer,por_autor boolean,confirmada boolean) returns void language plpgsql as $$
declare c record; resposta jsonb; ganhou boolean; rot text; caso uuid:='7f300000-0000-4000-8000-000000000001';
begin
 for c in select *,i-inicio+1 as pos from candidatos where i between inicio and inicio+1 order by i loop
   resposta:=pg_temp.pf_concluir('pf'||c.pos);
   ganhou:=confirmada and c.pos=1;
   rot:=case when por_autor then 'M' when c.pos=1 then 'M6' else 'M5' end;
   if ganhou then
     perform pg_temp.pf_ok(exists(select 1 from identidade.pedido_familiar p
       join identidade.recibo_familiar r on r.pedido_id=p.id join cadastro.acesso_paciente a on a.id=r.vinculo_id
       where p.id=(c.dados->>'id')::uuid and p.paciente_id=caso and p.estado='pendente'
         and a.usuario_id=pg_temp.pf_id(rot) and r.protocolo::text=resposta#>>'{itens,0,id}'),'vaga preenchida');
   else
     perform pg_temp.pf_ok(resposta='{"erro":{"codigo":"limite_excedido"}}'::jsonb
       and not exists(select 1 from identidade.pedido_familiar where id=(c.dados->>'id')::uuid),'sem vaga extra');
   end if;
   perform pg_temp.pf_ok(exists(select 1 from auditoria.evento where request_id=c.req and acao='pedido_familiar.pedir'
     and ator_usuario_id=pg_temp.pf_id(rot) and (case when ganhou then resultado='permitido' and objeto_id=(c.dados->>'id')::uuid
       else resultado='negado' and objeto_id is null and paciente_id is null end)),'auditoria da vaga');
 end loop;
 perform pg_temp.pf_ok((select estado from identidade.pedido_familiar where paciente_id=caso
     and email_hmac=lpad(case when por_autor then '1' else '16' end,43,'0'))=
       (case when confirmada then 'recusado' else 'pendente' end)
   and (select count(*) from identidade.pedido_familiar where paciente_id=caso and estado='pendente')=
       (case when por_autor then 19 else 20 end)
   and (select count(*) from identidade.recibo_familiar r join identidade.pedido_familiar p on p.id=r.pedido_id
     join cadastro.acesso_paciente a on a.id=r.vinculo_id where p.estado='pendente'
       and a.usuario_id=pg_temp.pf_id('M') and a.revogada_em is null)=5,'contagens após disputa');
end $$;

begin isolation level read committed;
select pg_temp.pf_vaga(21,false);
rollback;
select pg_temp.pf_conferir_vaga(21,false,false);
begin isolation level read committed;
select pg_temp.pf_vaga(23,false);
commit;
select pg_temp.pf_conferir_vaga(23,false,true);
do $$ begin raise notice 'PEDIDO_VAGA_CASO_ROLLBACK_COMMIT_OK'; end $$;

-- Deixar P1 com 19 para que só o teto do autor possa negar a nova inclusão.
select pg_temp.pf_liberar(17);
begin isolation level read committed;
select pg_temp.pf_vaga(25,true);
rollback;
select pg_temp.pf_conferir_vaga(25,true,false);
begin isolation level read committed;
select pg_temp.pf_vaga(27,true);
commit;
select pg_temp.pf_conferir_vaga(27,true,true);
do $$ begin raise notice 'PEDIDO_VAGA_AUTOR_ROLLBACK_COMMIT_OK'; end $$;

-- Manter sessão familiar válida em P2 mesmo sem P1. Confirmar a fixture
-- antes das chamadas remotas. Cada disputa consome um vínculo diferente.
begin;
select pg_temp.pf_conceder('M'||i,'7f300000-0000-4000-8000-000000000002') from unnest(array[2,3,4,6]) i;
commit;
create function pg_temp.pf_disputar_revogacao(rot text,operacao text,revoga_primeiro boolean) returns void language plpgsql as $$
declare
 caso uuid:='7f300000-0000-4000-8000-000000000001'; outro uuid:='7f300000-0000-4000-8000-000000000002';
 vinculo uuid; recibo uuid; pedido uuid; extra jsonb; ator text; req uuid:=gen_random_uuid(); rev uuid:=gen_random_uuid();
 q_rev text; q_fila text; pid integer; primeiro jsonb; segundo jsonb; resposta jsonb; retirada jsonb;
 antes bigint; convidados bigint;
begin
 select a.id,r.id,p.id into strict vinculo,recibo,pedido from cadastro.acesso_paciente a
   join identidade.recibo_familiar r on r.vinculo_id=a.id join identidade.pedido_familiar p on p.id=r.pedido_id
   where a.paciente_id=caso and a.usuario_id=pg_temp.pf_id(rot) and a.revogada_em is null
     and p.estado='pendente' order by p.email_hmac limit 1;
 select count(*) into antes from identidade.recibo_familiar;
 select count(*) into convidados from identidade.convite_familiar;
 if operacao='pedir' then
   extra:=pg_temp.pf_dados(lpad(rot,43,'0'));
   ator:=rot;
 else
   extra:=jsonb_build_object('recibo_id',recibo);
   ator:='C';
 end if;
 q_rev:=pg_temp.pf_preparar(case when revoga_primeiro then 'pf1' else 'pf2' end,
   'A','revogar',jsonb_build_object('acesso_id',vinculo),rev);
 q_fila:=pg_temp.pf_preparar(case when revoga_primeiro then 'pf2' else 'pf1' end,ator,operacao,extra,req);
 select n into strict pid from dblink('pf1','select pg_backend_pid()') x(n integer);
 select r into strict primeiro from dblink('pf1',case when revoga_primeiro then q_rev else q_fila end) x(r jsonb);
 perform pg_temp.pf_ok(case when revoga_primeiro then primeiro->>'repeticao'='false' else primeiro?'itens' end,
   'primeira RPC da disputa de revogação');
 perform pg_temp.pf_enfileirar('pf2',case when revoga_primeiro then q_fila else q_rev end,array[pid]);
 perform dblink_exec('pf1','commit');
 segundo:=pg_temp.pf_concluir('pf2');
 retirada:=case when revoga_primeiro then primeiro else segundo end;
 resposta:=case when revoga_primeiro then segundo else primeiro end;
 perform pg_temp.pf_ok(retirada=jsonb_build_object('acesso_id',vinculo,'repeticao',false)
   and exists(select 1 from cadastro.acesso_paciente where id=vinculo and revogada_em is not null
     and revogado_por_usuario_id=pg_temp.pf_id('A'))
   and exists(select 1 from auditoria.evento ev where request_id=rev and objeto_id=vinculo
     and ev.acao='api.revogar_vinculo_familia' and resultado='permitido'),'revogação administrativa efetiva');
 if revoga_primeiro then
   perform pg_temp.pf_ok(resposta='{"erro":{"codigo":"sem_permissao"}}'::jsonb
     and exists(select 1 from auditoria.evento ev where request_id=req and resultado='negado'
       and ator_usuario_id=pg_temp.pf_id(ator) and ev.acao='pedido_familiar.'||operacao
       and objeto_id is null and paciente_id is null),'operação obsoleta negada e auditada');
 else
   perform pg_temp.pf_ok(resposta?'itens' and exists(select 1 from auditoria.evento ev where request_id=req
     and ator_usuario_id=pg_temp.pf_id(ator) and ev.acao='pedido_familiar.'||operacao and resultado='permitido'
     and objeto_id=coalesce((extra->>'id')::uuid,pedido)),'operação anterior preservada');
 end if;
 perform pg_temp.pf_ok((select count(*) from identidade.recibo_familiar)=antes+
     (case when operacao='pedir' and not revoga_primeiro then 1 else 0 end)
   and (select count(*) from identidade.convite_familiar)=convidados+
     (case when operacao='aprovar' and not revoga_primeiro then 1 else 0 end)
   and (select estado from identidade.pedido_familiar where id=pedido)=
     (case when operacao='aprovar' and not revoga_primeiro then 'aprovado' else 'pendente' end)
   and not exists(select 1 from cadastro.acesso_paciente a join identidade.pedido_familiar p on p.acesso_id=a.id
     where p.id in (pedido,(extra->>'id')::uuid))
   and exists(select 1 from identidade.recibo_familiar where id=recibo and vinculo_id=vinculo and pedido_id=pedido)
   and (exists(select 1 from identidade.convite_familiar where id=pedido))=(operacao='aprovar' and not revoga_primeiro),
   'histórico e convite na ordem confirmada');
 if operacao='aprovar' and not revoga_primeiro then
   perform pg_temp.pf_ok(exists(select 1 from identidade.convite_familiar c
     join identidade.pedido_familiar p on p.id=c.id and p.paciente_id=c.paciente_id
     where p.id=pedido and c.paciente_id=caso and c.estado='pendente'
       and c.acesso_preautorizado_id=p.acesso_id and c.acesso_autorizado_por=pg_temp.pf_id('C')
       and c.acesso_autorizado_em is not null and c.acesso_revogado_em is null),
     'pré-autorização do CM preservada após revogação do autor');
 end if;
 if operacao='pedir' then
   perform pg_temp.pf_ok((exists(select 1 from identidade.pedido_familiar where id=(extra->>'id')::uuid))=(not revoga_primeiro)
     and (revoga_primeiro or exists(select 1 from identidade.recibo_familiar where pedido_id=(extra->>'id')::uuid
       and vinculo_id=vinculo and protocolo::text=resposta#>>'{itens,0,id}')),'inclusão somente antes da revogação');
 end if;
 perform pg_temp.pf_ok(pg_temp.pf_rpc(rot,outro,'recibos')?'itens'
   and pg_temp.pf_rpc(rot,caso,'recibos')='{"erro":{"codigo":"sem_permissao"}}'::jsonb
   and pg_temp.pf_pedir(rot,99,caso)='{"erro":{"codigo":"sem_permissao"}}'::jsonb,
   'sessão válida sem leitura ou inclusão no caso revogado');
end $$;

select pg_temp.pf_disputar_revogacao('M6','pedir',true);
select pg_temp.pf_disputar_revogacao('M4','pedir',false);
do $$ begin raise notice 'PEDIDO_REVOGACAO_INCLUSAO_DUAS_ORDENS_OK'; end $$;
select pg_temp.pf_disputar_revogacao('M3','aprovar',true);
select pg_temp.pf_disputar_revogacao('M2','aprovar',false);
select dblink_disconnect('pf1'),dblink_disconnect('pf2');
do $$ begin raise notice 'PEDIDO_REVOGACAO_DECISAO_DUAS_ORDENS_OK'; end $$;
