-- Metadados de produção que o dump de esquema não traz (coletados em 01/12/2026, só leitura,
-- sem dados): buckets do Storage e jobs do pg_cron. Os jobs entram DESLIGADOS: o ensaio local
-- nunca executa expurgo agendado.
-- A imagem não roda as migrations do storage-api: storage.buckets mínimo, como os stand-ins de
-- Auth do ensaio. Só a configuração dos buckets, sem objetos.
create table if not exists storage.buckets (id text primary key, name text not null unique,
  public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('financeiro-comprovantes', 'financeiro-comprovantes', false, 5242880, array['image/jpeg','image/png','image/webp','application/pdf']),
  ('turno-ocorrencias', 'turno-ocorrencias', false, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
select cron.schedule('ffcm-audio-abandonado', '*/15 * * * *', 'select operacao.expurgar_audio_abandonado()');
select cron.schedule('ffcm-turno-localizacao-90-dias', '17 3 * * *', 'select operacao.expurgar_localizacao_turno()');
update cron.job set active = false where jobname like 'ffcm-%';
-- Papel de login do cofre: existe em produção (rolcanlogin) mas o dump de esquema não o cita.
-- Sem senha aqui; suas memberships só vêm com `preparar` (members.sql).
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'ffcmapp_vault_login') then
    create role ffcmapp_vault_login login noinherit;
  end if;
end $$;
