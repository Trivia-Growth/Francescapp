-- Execute após sessao.sql, exclusivamente no banco descartável do ensaio.
begin;
-- O dump só de esquema carece dos dados do lote de teste. Os gatilhos ficam suspensos
-- somente nesta transação de fixture; as requisições testam o banco com os gatilhos ativos.
set local session_replication_role = replica;
insert into cadastro.paciente (id, nome_cifrado, criado_por_usuario_id)
select id, '{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}',
       '10000000-0000-4000-8000-000000000001'
from (values ('41000000-0000-4000-8000-000000000001'::uuid),
             ('41000000-0000-4000-8000-000000000002'::uuid)) pacientes(id);
insert into cadastro.acesso_paciente
  (id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
values ('51000000-0000-4000-8000-000000000001', '41000000-0000-4000-8000-000000000001',
        '10000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001',
        '{"formato":1,"key_id":"fixture","nonce":"fixture","ciphertext":"fixture","tag":"fixture"}');
commit;
