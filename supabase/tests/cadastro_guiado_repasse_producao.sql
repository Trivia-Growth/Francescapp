\set ON_ERROR_STOP on
-- Somente no ensaio descartável de scripts/local/base-producao.sh.
begin;

do $prova$
declare
 papel text;
 tabela regclass;
begin
 foreach papel in array array['anon','authenticated','service_role'] loop
  foreach tabela in array array[
    'cadastro.acesso_paciente'::regclass,
    'cadastro.tarefa_cuidado'::regclass,
    'cadastro.tarefa_cuidado_versao'::regclass,
    'cadastro.tarefa_atribuicao'::regclass
  ] loop
   if has_any_column_privilege(papel, tabela, 'INSERT') then
    raise exception 'Gravação direta do repasse exposta a % em %', papel, tabela;
   end if;
  end loop;
  if has_function_privilege(papel, 'operacao.criar_paciente_privado(jsonb)', 'EXECUTE') then
   raise exception 'Implementação de cadastro exposta a %', papel;
  end if;
 end loop;

 if not exists (
  select 1 from pg_policies
  where schemaname = 'cadastro' and tablename = 'tarefa_cuidado'
    and policyname = 'tarefa_insert_so_profissional' and permissive = 'RESTRICTIVE'
 ) or not exists (
  select 1 from pg_policies
  where schemaname = 'cadastro' and tablename = 'tarefa_cuidado_versao'
    and policyname = 'tarefa_versao_insert_so_profissional' and permissive = 'RESTRICTIVE'
 ) then raise exception 'Bloqueios de gravação normal do #300 devem ser preservados'; end if;
end $prova$;

-- A entrada direta usa o mesmo wrapper da API. Um envelope sem atestado
-- não pode invocar as permissões do papel restrito de cadastro.
set local role authenticated;
do $prova$
begin
 perform api.criar_paciente('{"entrada":{"cadastro_guiado":{}}}'::jsonb);
 raise exception 'Admissão sem atestado aceita pelo wrapper';
exception when insufficient_privilege then null;
end $prova$;
reset role;

rollback;
\echo CADASTRO_GUIADO_ACL_OK
