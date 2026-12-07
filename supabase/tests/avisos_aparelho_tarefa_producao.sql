\set ON_ERROR_STOP on
-- Item 36 sobre o ESQUEMA DE PRODUÇÃO restaurado, depois de todas as migrations novas
-- (scripts/local/base-producao.sh). A migration dos avisos (20261215300000) só cria o trigger de
-- "tarefa atribuída" se `cadastro.tarefa_atribuicao` (#300, 20261215200000) já existir: aqui se
-- prova que, na ordem do lote, ele existe, está ligado e chama a função dos avisos. A lógica do
-- aviso é provada em supabase/tests/avisos_aparelho_local.sql. Só leitura de catálogo.
do $$
begin
  if not exists (
    select 1 from pg_trigger t
    join pg_proc p on p.oid = t.tgfoid
    join pg_namespace n on n.oid = p.pronamespace
    where t.tgrelid = 'cadastro.tarefa_atribuicao'::regclass and t.tgname = 'avisos_aparelho_tarefa'
      and not t.tgisinternal and t.tgenabled = 'O'
      and n.nspname = 'operacao' and p.proname = 'avisos_aparelho_tarefa'
  ) then raise exception 'AVISOS_APARELHO_SEM_TRIGGER_DE_TAREFA'; end if;
  if (select valor from identidade.configuracao_sistema where chave = 'ffcm.avisos_aparelho.ativo')
    is distinct from 'false'::jsonb then raise exception 'AVISOS_APARELHO_NASCE_LIGADO'; end if;
  if has_table_privilege('authenticated', 'identidade.inscricao_aparelho', 'select,insert,update,delete')
    or has_table_privilege('authenticated', 'operacao.aviso_aparelho_fila', 'select,insert,update,delete')
  then raise exception 'AVISOS_APARELHO_TABELA_EXPOSTA'; end if;
  raise notice 'AVISOS_APARELHO_PRODUCAO_OK';
end $$;
