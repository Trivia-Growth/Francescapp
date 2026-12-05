begin;
set local lock_timeout = '5s';

-- FR-072 / DF-023: a composição já confirma a sessão de contas gerenciadas.
-- A RPC também precisa reconhecê-las, sob as mesmas regras do restante da equipe.
-- O atestado, a projeção por vínculo, os recibos e a auditoria continuam na mesma RPC.
do $migracao$
declare
  migrador text := current_user;
  tinha_set boolean := pg_has_role(migrador, 'ffcmapp_acessos_owner', 'SET');
  alvo constant regprocedure := 'operacao.avisos_privada(jsonb)'::regprocedure;
  definicao text := pg_get_functiondef(alvo);
  anterior constant text := '  if bloqueios_auth.travar(ator, sessao) is true then';
  corrigido constant text := $trecho$  if identidade.cadastro_gerenciado_proprio(false) then
    autorizado := coalesce(
      identidade.contexto_acesso_vigente(false)->>'perfil' in ('administrador', 'profissional'),
      false
    );
  elsif bloqueios_auth.travar(ator, sessao) is true then$trecho$;
begin
  -- Preserva o SECURITY INVOKER, o owner e o ACL ao editar somente o ramo de admissão.
  -- Se o corpo da operação tiver outra forma, a transação deve abortar.
  if (length(definicao) - length(replace(definicao, anterior, ''))) <> length(anterior) then
    raise exception 'ADMISSAO_AVISOS_DIVERGENTE';
  end if;
  if not tinha_set then
    if exists (
      select 1 from pg_auth_members
      where roleid = 'ffcmapp_acessos_owner'::regrole and member = migrador::regrole
        and grantor = migrador::regrole
    ) then
      raise exception 'MEMBERSHIP_CONCEDENTE_EXISTENTE_SEM_SET';
    end if;
    execute format('grant ffcmapp_acessos_owner to %I with inherit false, set true granted by %I',
      migrador, migrador);
  end if;
  perform set_config('role', 'ffcmapp_acessos_owner', true);
  grant execute on function identidade.cadastro_gerenciado_proprio(boolean),
    identidade.contexto_acesso_vigente(boolean) to ffcmapp_avisos_owner;
  perform set_config('role', migrador, true);
  if not tinha_set then
    execute format('revoke ffcmapp_acessos_owner from %I granted by %I', migrador, migrador);
  end if;
  execute replace(definicao, anterior, corrigido);
end
$migracao$;

commit;
