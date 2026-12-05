-- RASCUNHO DE REVERSÃO de 20261206400000_financeiro_perfil_proprio e
-- 20261206400100_grant_financeiro_perfil_teste. Só com autorização do dono, como `postgres`,
-- numa transação única (psql --single-transaction), e somente diante de regressão confirmada.
--
-- Dados: toda conta `financeiro` volta a ser `profissional` COM a marca financeira (a forma de
-- antes da fatia 7), e as sessões abertas dela são encerradas. Ela volta a precisar de vínculo
-- por caso para ver despesas (regra de 02/12/2026) e volta a receber a lateral clínica.
-- Esquema: as três funções voltam ao texto anterior, a policy da despesa volta a liberar só o
-- administrador, os wrappers de catálogo e conversão e seus papéis saem, e os CHECKs de perfil
-- voltam às listas antigas. Provada na fase E de supabase/tests/financeiro_perfil_proprio_producao.sql.
set local lock_timeout = '5s';

create function pg_temp.fp_desfazer(p_assinatura text, p_atual text, p_anterior text, p_vezes integer) returns void
language plpgsql as $f$
declare
  alvo oid := to_regprocedure(p_assinatura); fonte text; dono text; esquema text;
  migrador text := current_user; tinha_set boolean; tinha_create boolean;
begin
  if alvo is null then raise exception 'FP_FUNCAO_AUSENTE: %', p_assinatura; end if;
  select p.prosrc, r.rolname, n.nspname into fonte, dono, esquema
    from pg_proc p join pg_roles r on r.oid = p.proowner join pg_namespace n on n.oid = p.pronamespace
    where p.oid = alvo;
  -- Já revertida: o texto novo sumiu e o anterior está lá. Qualquer outro estado (a função
  -- mudou depois desta fatia) aborta a transação inteira, antes de mexer em conta ou papel.
  if position(p_atual in fonte) = 0 and position(p_anterior in fonte) > 0 then return; end if;
  if (length(fonte) - length(replace(fonte, p_atual, ''))) / length(p_atual) <> p_vezes then
    raise exception 'FP_REVERSAO_DIVERGENTE: %', p_assinatura;
  end if;
  tinha_set := pg_has_role(migrador, dono, 'SET');
  if not tinha_set then
    execute format('grant %I to %I with inherit false, set true granted by %I', dono, migrador, migrador);
  end if;
  tinha_create := has_schema_privilege(dono, esquema, 'CREATE');
  if not tinha_create then execute format('grant create on schema %I to %I', esquema, dono); end if;
  perform set_config('role', dono, true);
  execute replace(pg_get_functiondef(alvo), fonte, replace(fonte, p_atual, p_anterior));
  perform set_config('role', migrador, true);
  if not tinha_create then execute format('revoke create on schema %I from %I', esquema, dono); end if;
  if not tinha_set then execute format('revoke %I from %I granted by %I', dono, migrador, migrador); end if;
end $f$;
select pg_temp.fp_desfazer('operacao.criar_concessao_equipe_privado(jsonb)',
  $a$coalesce(e->>'perfil','') not in ('administrador','profissional','financeiro')$a$,
  $d$coalesce(e->>'perfil','') not in ('administrador','profissional')$d$, 1);
select pg_temp.fp_desfazer('operacao.autorizar_execucao_turno(jsonb,text[])',
  $a$if ctx is null or ctx->>'perfil' = 'financeiro' then raise insufficient_privilege;end if;$a$,
  $d$if ctx is null then raise insufficient_privilege;end if;$d$, 1);
select pg_temp.fp_desfazer('operacao.financeiro_audiencia_privada(uuid,uuid)',
  $a$and (c.perfil in ('administrador', 'financeiro') or c.habilitado_financeiro) for share;$a$,
  $d$and (c.perfil = 'administrador' or c.habilitado_financeiro) for share;$d$, 2);
select pg_temp.fp_desfazer('operacao.financeiro_despesa_privada(jsonb)',
  $a$where u.id = ator and u.ativo and u.perfil in ('administrador', 'financeiro'))$a$,
  $d$where u.id = ator and u.ativo and u.perfil = 'administrador')$d$, 2);

update identidade.sessao s set encerrada_em = greatest(clock_timestamp(), s.admitida_em)
  from public.usuario u where u.id = s.usuario_id and u.perfil = 'financeiro'
    and s.revogada_em is null and s.encerrada_em is null;
update identidade.concessao_equipe set perfil = 'profissional', habilitado_financeiro = true,
    habilitacao_financeira_versao = habilitacao_financeira_versao + 1,
    habilitacao_financeira_em = clock_timestamp(), versao = versao + 1, atualizada_em = clock_timestamp()
  where perfil = 'financeiro';
update public.usuario set perfil = 'profissional', versao = versao + 1, atualizado_em = clock_timestamp()
  where perfil = 'financeiro';

drop policy if exists financeiro_owner_despesa_vinculo on financeiro.despesa_lancamento;
create policy financeiro_owner_despesa_vinculo on financeiro.despesa_lancamento as restrictive for all to ffcmapp_financeiro_owner
 using (
  exists(select 1 from public.usuario u where u.id=(select auth_privado.uid()) and u.ativo and u.perfil='administrador')
  or exists(select 1 from cadastro.acesso_paciente ap where ap.usuario_id=(select auth_privado.uid())
   and ap.paciente_id=financeiro.despesa_lancamento.paciente_id and ap.revogada_em is null))
 with check (
  exists(select 1 from public.usuario u where u.id=(select auth_privado.uid()) and u.ativo and u.perfil='administrador')
  or exists(select 1 from cadastro.acesso_paciente ap where ap.usuario_id=(select auth_privado.uid())
   and ap.paciente_id=financeiro.despesa_lancamento.paciente_id and ap.revogada_em is null));

drop function if exists api.financeiro_catalogo_privado(jsonb);
drop function if exists api.financeiro_conversao_privado(jsonb);
drop policy if exists financeiro_catalogo_usuario on public.usuario;
drop policy if exists financeiro_catalogo_concessao on identidade.concessao_equipe;
drop policy if exists financeiro_catalogo_paciente on cadastro.paciente;
drop policy if exists financeiro_catalogo_acesso on cadastro.acesso_paciente;
drop policy if exists financeiro_catalogo_auditoria on auditoria.evento;
drop policy if exists financeiro_conversao_usuario on public.usuario;
drop policy if exists financeiro_conversao_usuario_update on public.usuario;
drop policy if exists financeiro_conversao_concessao on identidade.concessao_equipe;
drop policy if exists financeiro_conversao_concessao_update on identidade.concessao_equipe;
drop policy if exists financeiro_conversao_acesso on cadastro.acesso_paciente;
drop policy if exists financeiro_conversao_sessao on identidade.sessao;
drop policy if exists financeiro_conversao_sessao_update on identidade.sessao;
drop policy if exists financeiro_conversao_requisicao on operacao.requisicao;
drop policy if exists financeiro_conversao_auditoria on auditoria.evento;
drop policy if exists financeiro_conversao_acesso_gerenciado on identidade.acesso_gerenciado;
drop trigger if exists acesso_paciente_sem_conta_financeira on cadastro.acesso_paciente;
drop function if exists cadastro.acesso_paciente_sem_conta_financeira();
-- DROP OWNED tira os objetos e os privilégios concedidos a cada papel (inclusive o EXECUTE dos
-- auxiliares de atestado e audiência); exige os privilégios do papel, emprestados só aqui.
do $$
declare papel text;
begin
  foreach papel in array array['ffcmapp_financeiro_catalogo_owner', 'ffcmapp_financeiro_conversao_owner'] loop
    if exists(select 1 from pg_roles where rolname = papel) then
      if not pg_has_role(current_user, papel, 'USAGE') then
        execute format('grant %I to %I with inherit true granted by %I', papel, current_user, current_user);
      end if;
      execute format('drop owned by %I', papel);
      execute format('drop role %I', papel);
    end if;
  end loop;
end $$;

alter table identidade.concessao_equipe drop constraint concessao_equipe_perfil_check;
alter table identidade.concessao_equipe add constraint concessao_equipe_perfil_check
  check (perfil in ('administrador', 'profissional'));
alter table public.usuario drop constraint usuario_perfil_check;
alter table public.usuario add constraint usuario_perfil_check
  check (perfil in ('administrador', 'profissional', 'familia'));
