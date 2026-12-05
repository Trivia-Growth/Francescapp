-- J14 (FR-112) sobre J5: compromissos que quem chama pode ver, para a busca global.
-- Mesmo alcance da J5: Administradora todos os casos; profissional só casos com vínculo vigente
-- (completo = false para compromisso de colega sem gestão do caso); família só audiência
-- equipe_e_familia dos casos com acesso vigente (completo = false). Outros perfis: vazio.
-- Sem sessão nem atestado aqui: quem chama (RPC da J14) já os confere. Sem texto livre nem
-- envelope: o termo casa pelo nome do paciente (decifrado na Edge da J14) ou pelo tipo.
begin;
set local lock_timeout = '5s';
select set_config('ffcmapp.compromissos_busca_migrador', current_user, true);
grant ffcmapp_compromissos_caso_owner to current_user with inherit false, set true;
grant usage, create on schema operacao to ffcmapp_compromissos_caso_owner;
set local role ffcmapp_compromissos_caso_owner;

create function operacao.compromissos_busca(p_limite integer)
returns table (compromisso_id uuid, paciente_id uuid, inicio timestamptz, fim timestamptz,
  tipo text, situacao text, completo boolean)
language sql stable security definer set search_path = '' set row_security = on as $$
  with ator as (
    select u.id, u.perfil from public.usuario u
    where u.id = (select auth_privado.uid()) and u.ativo
      and u.perfil in ('administrador', 'profissional', 'familia')
      and operacao.compromisso_ativo(u.perfil = 'familia')
  ), casos as (
    select p.id as paciente_id from cadastro.paciente p join ator a on a.perfil = 'administrador'
    union
    select ac.paciente_id from cadastro.acesso_paciente ac join ator a on ac.usuario_id = a.id
    where a.perfil in ('profissional', 'familia') and ac.revogada_em is null
  )
  select v.compromisso_id, v.paciente_id, v.inicio, v.fim, v.tipo, v.situacao,
    a.perfil <> 'familia'
      and (operacao.compromisso_gere(a.id, a.perfil, v.paciente_id) or v.profissional_usuario_id = a.id)
  from operacao.compromissos_vigentes(array(select c.paciente_id from casos c)) v
  cross join ator a
  where p_limite between 1 and 101
    and v.fim >= statement_timestamp() - interval '30 days'
    and (a.perfil <> 'familia' or v.audiencia = 'equipe_e_familia')
  order by abs(extract(epoch from v.inicio - statement_timestamp())), v.compromisso_id
  limit greatest(least(coalesce(p_limite, 0), 101), 0)
$$;
revoke all on function operacao.compromissos_busca(integer) from public, anon, authenticated, service_role;
-- O owner da J14 nasce em migration posterior (#235), que repete estes grants. Aqui só se já
-- existir. EXECUTE sai do dono da função (o migrador não é superusuário em produção) e USAGE
-- do schema sai do migrador, que controla `operacao`.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'ffcmapp_busca_owner') then
    grant execute on function operacao.compromissos_busca(integer) to ffcmapp_busca_owner;
  end if;
end $$;

select set_config('role', current_setting('ffcmapp.compromissos_busca_migrador'), true);
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'ffcmapp_busca_owner') then
    grant usage on schema operacao to ffcmapp_busca_owner;
  end if;
end $$;
revoke create on schema operacao from ffcmapp_compromissos_caso_owner;
revoke ffcmapp_compromissos_caso_owner from current_user;
commit;
