-- Rollback de 20261219960000_auditoria_acesso_administrativo.sql. Rascunho: não é migration, não
-- roda sozinho e só deve ser aplicado com autorização explícita do solicitante (termina em
-- `rollback`; trocar por `commit` só com essa autorização). Aplicar DEPOIS do rollback de
-- 20261219960100. Remove o gatilho, a função e o papel dedicado. MANTÉM a coluna
-- `auditoria.evento.acesso_administrativo` e os valores já gravados: apagar a coluna apagaria trilha.
begin;
set local lock_timeout = '5s';
drop trigger evento_marcar_caso_administrativo on auditoria.evento;
drop function auditoria.marcar_acesso_administrativo();
drop policy marcar_acesso_adm_acesso on cadastro.acesso_paciente;
drop policy marcar_acesso_adm_usuario on public.usuario;
revoke select (usuario_id, paciente_id, revogada_em) on cadastro.acesso_paciente from ffcmapp_marcar_acesso_adm_owner;
revoke select (id, perfil, ativo) on public.usuario from ffcmapp_marcar_acesso_adm_owner;
revoke usage on schema auditoria, cadastro, public from ffcmapp_marcar_acesso_adm_owner;
drop role ffcmapp_marcar_acesso_adm_owner;
rollback;
