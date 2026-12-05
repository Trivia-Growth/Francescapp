-- Rollback de 20261206700000_meus_casos_gestao_caso.sql (J4a). Rascunho: não é migration,
-- não roda sozinho e só deve ser aplicado com autorização explícita do solicitante.
-- Restaura o gate só da Administradora no Acesso da família e remove "Meus casos".
-- O histórico de auditoria gravado não é apagado.
begin;
set local lock_timeout = '5s';

drop function api.meus_casos(uuid, uuid, jsonb);
drop function operacao.meus_casos(uuid, uuid, jsonb);
drop policy meus_casos_usuario on public.usuario;
drop policy meus_casos_vinculo on cadastro.acesso_paciente;
drop policy meus_casos_paciente on cadastro.paciente;
drop policy meus_casos_acompanhamento on cadastro.acompanhamento_caso;
drop policy meus_casos_escala on cadastro.turno_escala_versao;
drop policy meus_casos_turno on cadastro.turno;
drop policy meus_casos_nome on identidade.acesso_gerenciado;
drop policy meus_casos_email on identidade.concessao_equipe;
drop policy meus_casos_auditoria on auditoria.evento;
drop owned by ffcmapp_meus_casos_owner;
drop role ffcmapp_meus_casos_owner;

-- Acesso da família: restaurar as definições de
--   identidade.preautorizar_acesso_familiar_privado  → 20261119250000_convite_familiar.sql
--   identidade.cancelar_preautorizacao_familiar_privado(uuid, uuid, jsonb)
--                                                    → 20261120420000_cancelar_preautorizacao_revoga_acesso.sql
--   api.listar_preautorizacoes_familiares_privado    → 20261120440000_listar_preautorizacoes_familiares.sql
--     (como ffcmapp_cancelar_preautorizacao_owner, com o mesmo SET temporário daquela migration)
--   api.cancelar_preautorizacao_familiar_privado(jsonb)
--                                                    → 20261120430000_cancelar_preautorizacao_wrapper.sql
--     (como ffcmapp_cancelar_preautorizacao_owner)
--   policy cancelar_preaut_acesso_update               → 20261120430000 (drop e create com o texto original)
-- e revogar o que a J4a concedeu:
--   revoke select (usuario_id) on identidade.convite_familiar from ffcmapp_cancelar_preautorizacao_owner;
--   drop policy meus_casos_preaut_colisao on cadastro.acesso_paciente;
--   revoke select (id, paciente_id) on cadastro.acesso_paciente from ffcmapp_convite_familiar_owner;
-- copiando os corpos daqueles arquivos com `create or replace`, e só então:
-- drop function cadastro.gere_caso(uuid, uuid);
rollback;
