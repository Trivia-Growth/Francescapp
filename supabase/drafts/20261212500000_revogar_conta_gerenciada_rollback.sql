-- RASCUNHO, não é migration. Desfaz 20261212500000_revogar_conta_gerenciada.
-- Recusa se houver conta revogada: desfazer o estado reabriria a entrada sem decisão de ninguém.
-- Reative as contas pela tela (ou decida caso a caso) antes de rodar.
begin;
set local lock_timeout = '5s';
do $$ begin
 if exists (select 1 from identidade.acesso_gerenciado where estado = 'revogado') then
  raise exception 'ROLLBACK_RECUSADO_CONTA_REVOGADA';
 end if;
end $$;
drop function api.revogacao_acesso_gerenciado_privado(jsonb);
drop function auth_privado.aplicar_estado_conta_gerenciada(uuid);
drop function identidade.estado_conta_gerenciada(uuid);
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
commit;
