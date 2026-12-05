-- RASCUNHO, não é migration. Desfaz 20261212500000_revogar_conta_gerenciada (rodar como `postgres`).
-- Recusa se houver conta revogada: desfazer o estado reabriria a entrada sem decisão de ninguém.
-- Reative as contas pela tela (ou decida caso a caso) antes de rodar. Preserva auditoria.evento.
-- As duas funções de `ffcmapp_acessos_owner` são removidas pelo próprio dono (SET temporário, como
-- no reverter.sql do release): o `postgres` não é dono delas e um DROP direto falharia.
-- O histórico (supabase_migrations) fica com quem roda o release.
begin;
set local lock_timeout = '5s';
do $$ begin
 if exists (select 1 from identidade.acesso_gerenciado where estado = 'revogado') then
  raise exception 'ROLLBACK_RECUSADO_CONTA_REVOGADA';
 end if;
end $$;
select set_config('ffcmapp.rollback_252_migrador', current_user, true);
do $$
declare tinha boolean := pg_has_role(current_user, 'ffcmapp_acessos_owner', 'SET');
begin
 if not tinha then
  if exists (select 1 from pg_auth_members where roleid = 'ffcmapp_acessos_owner'::regrole
   and member = current_user::regrole and grantor = current_user::regrole) then
   raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET';
  end if;
  execute format('grant ffcmapp_acessos_owner to %I with inherit false, set true granted by %I',
   current_user, current_user);
 end if;
 perform set_config('ffcmapp.rollback_252_tinha_set', tinha::text, true);
end $$;
set local role ffcmapp_acessos_owner;
drop function api.revogacao_acesso_gerenciado_privado(jsonb);
drop function identidade.estado_conta_gerenciada(uuid);
select set_config('role', current_setting('ffcmapp.rollback_252_migrador'), true);
drop function auth_privado.aplicar_estado_conta_gerenciada(uuid);
drop policy acessos_revogacao_auditoria on auditoria.evento;
revoke insert(motivo_cifrado) on auditoria.evento from ffcmapp_acessos_owner;
drop policy acessos_excecao_tecnica on identidade.excecao_tecnica;
revoke select(usuario_id) on identidade.excecao_tecnica from ffcmapp_acessos_owner;
drop policy acessos_sessao_revogada_encerrar on identidade.sessao;
drop policy acessos_sessao_revogada_select on identidade.sessao;
revoke update(encerrada_em) on identidade.sessao from ffcmapp_acessos_owner;
drop policy acessos_usuario_revogacao on public.usuario;
-- `update(versao)` já existia antes (20261125150000) e o FOR SHARE do contexto depende dele.
revoke update(ativo, atualizado_em) on public.usuario from ffcmapp_acessos_owner;
-- O histórico é registro de auditoria: guardado fora da tabela antes de remover, se necessário.
drop table identidade.revogacao_acesso_gerenciado;
alter table identidade.acesso_gerenciado drop constraint acesso_gerenciado_revogado_usuario_chk;
alter table identidade.acesso_gerenciado drop constraint acesso_gerenciado_estado_check;
alter table identidade.acesso_gerenciado add constraint acesso_gerenciado_estado_check
 check (estado in ('reservado','aguardando_confirmacao_email','aguardando_google','ativo','conflito','falha_confirmada'));
do $$ begin
 if current_setting('ffcmapp.rollback_252_tinha_set') = 'false' then
  execute format('revoke ffcmapp_acessos_owner from %I granted by %I', current_user, current_user);
 end if;
end $$;
commit;
