-- Reversão funcional de B3, para ensaio. Desativa o registro e retira o modelo e a
-- área do catálogo. Contatos e tarefas já gravados ficam no histórico, com a audiência
-- interna ainda protegida pela trigger. O Diário e as tarefas normais continuam ativos.
-- Executar com autorização de release; a transação termina desfeita.
begin;
set local lock_timeout = '5s';

update identidade.configuracao_sistema
set valor = valor - 'Contato de coordenação | Coordenação do caso | Registre o que foi alinhado e o próximo passo.'
where chave = 'ffcm.registro.modelos' and tipo = 'lista';

update identidade.configuracao_sistema
set valor = valor - 'Coordenação do caso'
where chave = 'ffcm.diario.areas_sintese' and tipo = 'lista';

do $$
declare
  dono constant text := 'ffcmapp_contato_coordenacao_owner';
  migrador text := current_user;
  tinha_set boolean := pg_has_role(migrador, dono, 'SET');
begin
  if not tinha_set then
    if exists (select 1 from pg_auth_members where roleid = dono::regrole
      and member = migrador::regrole and grantor = migrador::regrole) then
      raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET';
    end if;
    execute format('grant %I to %I with inherit false, set true granted by %I', dono, migrador, migrador);
  end if;

  perform set_config('role', dono, true);
  revoke execute on function api.registrar_contato_coordenacao(jsonb,jsonb) from authenticated;
  perform set_config('role', migrador, true);

  if not tinha_set then
    execute format('revoke %I from %I granted by %I', dono, migrador, migrador);
  end if;
end $$;

rollback;
