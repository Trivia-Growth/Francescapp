-- Plano genérico nas leituras caras da Carteira (bff-lista, frente A; coordenação 06/12/2026).
--
-- Medição local (main 65a57f82, `pg_stat_statements.track_planning`): o custo dominante destas
-- funções é PLANEJAR, não executar. A consulta grande de `api.enriquecer_lista_casos` leva ~76 ms
-- de plano para ~23 ms de execução por chamada; a de `api.consultar_resumo_carteira`, ~27 ms para
-- ~25 ms (o resumo aparece na Central, na Lista e na Ficha). No modo padrão o PL/pgSQL usa plano
-- sob medida nas primeiras chamadas de cada conexão e, no enriquecimento, nunca adota o genérico.
-- Num ensaio sobre o esquema de produção (10 chamadas na mesma conexão): enriquecimento de
-- 77–86 ms para 23 ms depois da primeira chamada; resumo de 51 para 26 ms.
--
-- Só muda a escolha de plano (`plan_cache_mode` da função): mesma consulta, mesmo resultado,
-- mesma autorização e auditoria. Reversão: `alter function ... reset plan_cache_mode`.
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.plano_generico_migrador', current_user, true),
  set_config('ffcmapp.plano_generico_set', pg_has_role(current_user, 'ffcmapp_carteira_owner', 'SET')::text, true);
do $$
begin
  if current_setting('ffcmapp.plano_generico_set') = 'false' then
    if exists (select 1 from pg_auth_members where roleid = 'ffcmapp_carteira_owner'::regrole
        and member = current_user::regrole and grantor = current_user::regrole) then
      raise exception 'MEMBERSHIP_CARTEIRA_EXISTENTE_SEM_SET';
    end if;
    execute format('grant ffcmapp_carteira_owner to %I with inherit false, set true granted by %I',
      current_user, current_user);
  end if;
end $$;

set local role ffcmapp_carteira_owner;
alter function api.enriquecer_lista_casos(jsonb) set plan_cache_mode = force_generic_plan;
alter function api.consultar_resumo_carteira(uuid, uuid) set plan_cache_mode = force_generic_plan;
select set_config('role', current_setting('ffcmapp.plano_generico_migrador'), true);

do $$
begin
  if current_setting('ffcmapp.plano_generico_set') = 'false' then
    execute format('revoke ffcmapp_carteira_owner from %I granted by %I', current_user, current_user);
  end if;
end $$;
commit;
