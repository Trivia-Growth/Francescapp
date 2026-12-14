\set ON_ERROR_STOP on
-- Contraprova de 20261219950000_diario_retificacao_mantem_audiencia, sobre o ESQUEMA VIVO de
-- produção, ANTES da migration (scripts/testar-diario-retificacao-audiencia-producao-local.sh).
-- Transação desfeita no fim. Mostra o defeito: a RPC aceita retificar um registro publicado
-- trocando a audiência, e a família continua vendo a versão anterior.
\c - supabase_admin
begin;
\ir diario_retificacao_audiencia_apoio.sql
do $$
#variable_conflict use_variable
declare
 p uuid:='11000000-0000-4000-8000-0000000000b1'; sp uuid:='22000000-0000-4000-8000-0000000000b1';
 f uuid:='11000000-0000-4000-8000-0000000000f1'; sf uuid:='22000000-0000-4000-8000-0000000000f1';
 caso uuid:='44000000-0000-4000-8000-0000000000d1'; e1 uuid:=gen_random_uuid(); r jsonb;
begin
 r:=public.dr_gravar(p,sp,caso,e1,0,'evolucao_profissional','publicado','equipe_e_familia');
 if r->>'ok' is distinct from 'true' then raise exception 'DR_CP_FIXTURE %',r; end if;
 r:=public.dr_gravar(p,sp,caso,e1,1,'evolucao_profissional','retificado','equipe');
 if r->>'ok' is distinct from 'true' then raise exception 'DR_CP_RESTRICAO_NAO_ACEITA %',r; end if;
 if public.dr_versoes(e1)<>2 then raise exception 'DR_CP_SEM_V2'; end if;
 -- A família continua vendo a v1, que a equipe quis tirar da audiência dela.
 if public.dr_versao_lida(public.dr_ler(f,sf,caso),e1) is distinct from 1 then
  raise exception 'DR_CP_FAMILIA_NAO_VE_V1';
 end if;
 raise notice 'DR_CONTRAPROVA_DEFEITO_OK';
end $$;
rollback;
