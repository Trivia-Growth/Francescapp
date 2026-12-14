-- Acesso administrativo na trilha de auditoria · decisão do dono de 14/12/2026.
--
-- "O administrador pode ver e editar todos os casos e todas as funções", com auditoria. A leitura
-- da Administradora sem vínculo já gera evento desde a D5 (20261207900000), e as escritas abertas
-- em 20261219700100 também gravam evento. Falta distinguir, na própria linha, o acesso feito sem
-- vínculo. Hoje isso só se deduz cruzando o perfil do ator com o vínculo daquele instante, e o
-- vínculo pode mudar depois.
--
-- Desenho (ponto único, sem tocar no corpo das ~40 funções que auditam):
--   - coluna `auditoria.evento.acesso_administrativo`, booleana, padrão falso (só metadado no PG 17);
--   - gatilho BEFORE INSERT próprio, que roda DEPOIS de `evento_marcar_caso` (ordem alfabética
--     dos nomes) e por isso já enxerga o `paciente_id` resolvido;
--   - verdadeiro quando o ator é administrador ativo e NÃO tem vínculo vigente com o caso do
--     evento. O gatilho SEMPRE sobrescreve o valor recebido: nenhum dono de módulo forja nem omite
--     o marcador. UPDATE e DELETE continuam proibidos pelos gatilhos de imutabilidade
--     (20261026150000).
--   - Sem conteúdo clínico: a coluna é um booleano, e o dono do gatilho lê só identificadores,
--     perfil, ativo e revogação. Nada cifrado.
--   - Evento sem `paciente_id` (institucional ou de tipo não resolvido) fica falso: não há caso.
--
-- Dono dedicado, sem login, sem BYPASSRLS, com leitura de colunas mínimas e policies próprias.
-- O dono do resolvedor de caso (`ffcmapp_marcar_caso_owner`) não ganha nada.
-- Reversão em supabase/drafts/20261219700000_auditoria_acesso_administrativo_rollback.sql
-- (remove gatilho, função e papel; MANTÉM a coluna para não apagar trilha).
begin;
set local lock_timeout = '5s';

alter table auditoria.evento add column acesso_administrativo boolean not null default false;
comment on column auditoria.evento.acesso_administrativo is
  'Verdadeiro quando o ator era administrador ativo sem vínculo vigente com o caso do evento '
  '(paciente_id) no instante da inserção. Calculado pelo gatilho evento_marcar_caso_administrativo, '
  'que sobrescreve qualquer valor informado. Falso em evento sem caso e em evento anterior a '
  '20261219700000.';

create role ffcmapp_marcar_acesso_adm_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant ffcmapp_marcar_acesso_adm_owner to current_user with inherit false, set true;
grant usage on schema auditoria, cadastro, public to ffcmapp_marcar_acesso_adm_owner;
grant select (id, perfil, ativo) on public.usuario to ffcmapp_marcar_acesso_adm_owner;
grant select (usuario_id, paciente_id, revogada_em) on cadastro.acesso_paciente to ffcmapp_marcar_acesso_adm_owner;
create policy marcar_acesso_adm_usuario on public.usuario
  for select to ffcmapp_marcar_acesso_adm_owner using (true);
create policy marcar_acesso_adm_acesso on cadastro.acesso_paciente
  for select to ffcmapp_marcar_acesso_adm_owner using (true);

create function auditoria.marcar_acesso_administrativo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.acesso_administrativo := new.ator_usuario_id is not null and new.paciente_id is not null
    and exists (select 1 from public.usuario u
      where u.id = new.ator_usuario_id and u.ativo and u.perfil = 'administrador')
    and not exists (select 1 from cadastro.acesso_paciente a
      where a.usuario_id = new.ator_usuario_id and a.paciente_id = new.paciente_id
        and a.revogada_em is null);
  return new;
end;
$$;
-- `evento_marcar_caso_administrativo` > `evento_marcar_caso` na ordem dos nomes: roda depois da
-- resolução do caso, dentro do mesmo INSERT. Criado antes da revogação e da troca de dono, como em
-- 20261120200000 (CREATE TRIGGER confere EXECUTE de quem cria).
create trigger evento_marcar_caso_administrativo
before insert on auditoria.evento
for each row execute function auditoria.marcar_acesso_administrativo();
revoke all on function auditoria.marcar_acesso_administrativo() from public, anon, authenticated, service_role;

-- Troca de dono: CREATE no schema só durante a troca, preservando CREATE preexistente
-- (mesmo método de 20261120200000).
select set_config('ffcmapp.marcar_acesso_adm_tinha_create', has_schema_privilege(
  'ffcmapp_marcar_acesso_adm_owner', 'auditoria', 'CREATE')::text, true);
do $$ begin
  if current_setting('ffcmapp.marcar_acesso_adm_tinha_create') = 'false' then
    grant create on schema auditoria to ffcmapp_marcar_acesso_adm_owner;
  end if;
end $$;
alter function auditoria.marcar_acesso_administrativo() owner to ffcmapp_marcar_acesso_adm_owner;
do $$ begin
  if current_setting('ffcmapp.marcar_acesso_adm_tinha_create') = 'false' then
    revoke create on schema auditoria from ffcmapp_marcar_acesso_adm_owner;
  end if;
end $$;

revoke ffcmapp_marcar_acesso_adm_owner from current_user;

do $$ begin
  if (select p.proowner::regrole::text from pg_proc p
      where p.oid = 'auditoria.marcar_acesso_administrativo()'::regprocedure)
    is distinct from 'ffcmapp_marcar_acesso_adm_owner'
    or not (select p.prosecdef from pg_proc p where p.oid = 'auditoria.marcar_acesso_administrativo()'::regprocedure)
    or (select r.rolbypassrls or r.rolcanlogin or r.rolsuper from pg_roles r
      where r.rolname = 'ffcmapp_marcar_acesso_adm_owner') then
    raise exception 'ACESSO_ADMINISTRATIVO_DONO_INESPERADO';
  end if;
  if (select array_agg(t.tgname::text order by t.tgname) from pg_trigger t
      where t.tgrelid = 'auditoria.evento'::regclass and not t.tgisinternal
        and t.tgname like 'evento_marcar%')
    is distinct from array['evento_marcar_caso', 'evento_marcar_caso_administrativo'] then
    raise exception 'ACESSO_ADMINISTRATIVO_ORDEM_GATILHOS';
  end if;
end $$;
commit;
