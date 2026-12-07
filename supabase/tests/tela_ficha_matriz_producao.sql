-- bff-ficha, tarefa 1.1: matriz de autorização e auditoria das rotas por bloco da ficha, por
-- perfil, sobre o esquema de produção. É a linha de base da paridade da tela agregada: chama
-- cada RPC de bloco como `authenticated`, com atestado fictício, e registra resultado e eventos.
\set ON_ERROR_STOP on
\c - supabase_admin
begin;
\ir tela_ficha_fixture.sql

create temporary table tf_matriz(rotulo text, bloco text, caso int, resultado text, eventos jsonb, resposta jsonb);
do $$
declare a record; b text; c int; x jsonb;
begin
 for a in select * from tf_ator order by rotulo loop
  foreach b in array array['vinculo','retrato','etapa','andamento','pendencias','linha_tempo','documentos','situacao',
                           'plano','rede','tarefas','anamnese','relatos'] loop
   foreach c in array array[1,2] loop
    x := pg_temp.tf_bloco(a.rotulo,b,('7f300000-0000-4000-8000-00000000000'||c)::uuid);
    insert into tf_matriz values(a.rotulo,b,c,pg_temp.tf_resumo(x->'r'),x->'ev',x->'r');
   end loop;
  end loop;
 end loop;
end $$;

-- Matriz esperada (equipe; a família fica registrada para a fatia 2). Resposta nula de
-- `confirmar_vinculo_paciente` é a recusa dela.
update tf_matriz set resultado='negado' where resultado='outro:null';
update tf_matriz set resultado='ok' where bloco='andamento' and resultado='outro:{"permitido": true}';
create temporary table tf_esperado as
select rotulo, bloco, caso, case
  -- 06/12/2026 (tarefas-por-conta, decisão (a) da coordenação): a Administradora lê as tarefas
  -- de qualquer caso, com a leitura auditada, como a D5.
  when rotulo='A' then 'ok'
  when rotulo in ('C','P') then case when caso=1 and bloco<>'situacao' then 'ok' else 'negado' end
  when rotulo='S' then 'negado'
  when rotulo='F' then case when bloco in ('etapa','andamento') then 'erro:nao_autenticado' else 'negado' end
  when rotulo='M' then case
    when bloco in ('retrato','relatos','vinculo') then 'erro:nao_autenticado'
    when caso=1 and bloco in ('etapa','linha_tempo','documentos','plano') then 'ok'
    else 'negado' end
 end as resultado
from tf_matriz;
do $$
declare d record;
begin
 for d in select m.*, e.resultado esperado from tf_matriz m join tf_esperado e using (rotulo,bloco,caso)
   where m.resultado is distinct from e.resultado loop
  raise exception 'TELA_FICHA_MATRIZ_DIVERGENTE: % % caso % = % (esperado %)', d.rotulo, d.bloco, d.caso, d.resultado, d.esperado;
 end loop;
 -- Toda chamada de bloco deixa exatamente um evento do próprio bloco (permitido ou negado),
 -- exceto quando a sessão é recusada antes do bloco.
 for d in select * from tf_matriz where resultado not like 'erro:nao_autenticado'
   and (select count(*) from jsonb_array_elements_text(eventos) e
        where e not like 'consultar_sessao%') <> 1 loop
  raise exception 'TELA_FICHA_MATRIZ_AUDITORIA: % % caso % %', d.rotulo, d.bloco, d.caso, d.eventos;
 end loop;
 raise notice 'TELA_FICHA_MATRIZ_OK';
end $$;

\pset format unaligned
\pset fieldsep ' | '
\o /dev/null
\if :{?tf_imprimir}
\o
\endif
select rotulo, bloco, caso, resultado, eventos from tf_matriz order by bloco, caso, rotulo;
rollback;
