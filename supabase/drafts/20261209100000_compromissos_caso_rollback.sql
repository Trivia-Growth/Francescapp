-- Reversão completa de 20261209100000_compromissos_caso.sql (J5/J6). Não executar sem autorização.
-- Antes: desligar ffcm.agenda_caso.ativo. Os compromissos e pedidos registrados são descartados;
-- exportar antes se houver dado a preservar. A auditoria já registrada permanece.
begin;
set local lock_timeout = '5s';
revoke execute on function operacao.compromissos_avisos_familia(uuid) from ffcmapp_portal_familia_owner;
drop function api.compromissos_caso(uuid,uuid,jsonb), api.compromissos_familia(uuid,uuid,uuid,jsonb),
  operacao.compromissos_avisos_familia(uuid), operacao.remarcacao_decidir(uuid,text,jsonb),
  operacao.remarcacoes_listar(uuid,text,jsonb), operacao.compromissos_gravar(uuid,text,jsonb),
  operacao.compromissos_listar(uuid,text,jsonb), operacao.compromissos_pacientes(uuid[]),
  operacao.compromissos_nomes_equipe(uuid[]), operacao.compromissos_vigentes(uuid[]),
  operacao.compromisso_envelope_valido(jsonb), operacao.compromisso_vinculado(uuid,text,uuid),
  operacao.compromisso_gere(uuid,text,uuid), operacao.compromisso_ativo(boolean),
  operacao.compromissos_autenticar(uuid,uuid,jsonb,text,boolean);
drop policy compromissos_configuracao on identidade.configuracao_sistema;
drop policy compromissos_usuario on public.usuario;
drop policy compromissos_vinculo on cadastro.acesso_paciente;
drop policy compromissos_paciente on cadastro.paciente;
drop policy compromissos_nome on identidade.acesso_gerenciado;
drop policy compromissos_email on identidade.concessao_equipe;
drop policy compromissos_auditoria on auditoria.evento;
alter table cadastro.compromisso_caso_versao drop constraint compromisso_versao_pedido_fk;
drop table cadastro.pedido_remarcacao, cadastro.compromisso_caso_versao, cadastro.compromisso_caso;
drop function cadastro.compromisso_caso_imutavel(), cadastro.pedido_remarcacao_transicao();
revoke all on identidade.configuracao_sistema, public.usuario, cadastro.acesso_paciente, cadastro.paciente,
  identidade.acesso_gerenciado, identidade.concessao_equipe, auditoria.evento
  from ffcmapp_compromissos_caso_owner;
revoke usage on schema public, cadastro, identidade, auditoria, auth_privado, api, operacao
  from ffcmapp_compromissos_caso_owner;
revoke execute on all functions in schema api, identidade, auth_privado, cadastro from ffcmapp_compromissos_caso_owner;
drop role ffcmapp_compromissos_caso_owner;
delete from identidade.configuracao_sistema where chave = 'ffcm.agenda_caso.ativo';
commit;
-- 20261209100100_compromissos_busca.sql: executar antes do bloco acima.
-- drop function operacao.compromissos_busca(integer);
