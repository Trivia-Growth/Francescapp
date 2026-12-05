-- FR-108. O Hoje recebe apenas o indicativo de ciência no turno próprio.
-- A leitura consolidada já valida sessão, atestado e vínculo e audita o pedido.
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.j10_migrador', current_user, true);
grant ffcmapp_agenda_operacao_owner to current_user with inherit false, set true;
grant create on schema api to ffcmapp_agenda_operacao_owner;

grant select (turno_destinatario_id, paciente_id, usuario_id)
  on cadastro.diario_turno_destinatario to ffcmapp_agenda_operacao_owner;
grant select (turno_destinatario_id, usuario_id)
  on cadastro.diario_ciencia_turno to ffcmapp_agenda_operacao_owner;

create policy agenda_passagem_destinatario on cadastro.diario_turno_destinatario
  for select to ffcmapp_agenda_operacao_owner
  using (usuario_id = (select auth_privado.uid()));
create policy agenda_passagem_ciencia on cadastro.diario_ciencia_turno
  for select to ffcmapp_agenda_operacao_owner
  using (usuario_id = (select auth_privado.uid()));

set local role ffcmapp_agenda_operacao_owner;
create or replace function api.agenda_periodo(p_sessao_id uuid, p_request_id uuid, p_comando jsonb)
returns jsonb language sql security definer set search_path = '' set row_security = on
set lock_timeout = '5s' as $$
  with agenda as materialized (
    select operacao.agenda_periodo(p_sessao_id, p_request_id, p_comando) as resultado
  )
  select case when jsonb_typeof(resultado->'itens') = 'array' then
    jsonb_set(resultado, '{itens}', coalesce((
      select jsonb_agg(
        case when item->>'tipo' = 'aberto'
          and item->>'profissional_id' = auth_privado.uid()::text
          and exists (
            select 1 from cadastro.diario_turno_destinatario d
            where d.turno_destinatario_id = (item->>'id')::uuid
              and d.paciente_id = (item->>'paciente_id')::uuid
              and d.usuario_id = auth_privado.uid()
              and not exists (
                select 1 from cadastro.diario_ciencia_turno c
                where c.turno_destinatario_id = d.turno_destinatario_id
                  and c.usuario_id = d.usuario_id
              )
          )
          then item || '{"passagem_pendente":true}'::jsonb else item end
        order by ordem)
      from jsonb_array_elements(resultado->'itens') with ordinality as itens(item, ordem)
    ), '[]'::jsonb))
  else resultado end
  from agenda
$$;

select set_config('role', current_setting('ffcmapp.j10_migrador'), true);
revoke create on schema api from ffcmapp_agenda_operacao_owner;
revoke ffcmapp_agenda_operacao_owner from current_user;
commit;
