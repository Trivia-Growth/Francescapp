-- Só no contêiner descartável. A guarda com dados também roda na matriz funcional.
\set ON_ERROR_STOP on
\c - postgres
select set_config('ffcmapp.ensaio_pedido_local','descartavel',false);
\ir ../drafts/20261223121700_pedido_familiar_rollback.sql
\ir ../migrations/20261223121700_pedido_familiar.sql
\ir ../drafts/20261223121700_pedido_familiar_rollback.sql
\ir ../migrations/20261223121700_pedido_familiar.sql
do $$ begin raise notice 'PEDIDO_REVERSAO_REAPLICACAO_OK'; end $$;
