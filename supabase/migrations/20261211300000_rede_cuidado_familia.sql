-- Item 27 (ecomapa, 05/12/2026): leitura da rede de cuidado pela FAMÍLIA, só o publicado.
--
-- A rede (FR-002) é um documento cifrado e versionado. Até aqui a família não a lia
-- (20261202120000: rede só Administradora e Profissional com vínculo). Decisão do dono em
-- 05/12/2026: a equipe publica pessoa a pessoa (`publicar_familia`, padrão falso, registros
-- antigos não publicados), e a família vê apenas nome, grupo e tipo de serviço. A natureza
-- do vínculo (forte, fraco, tensão), o contato e a observação nunca saem para ela.
--
-- O filtro por pessoa exige o conteúdo claro, e a chave de cifra fica na aplicação. Por isso
-- esta RPC entrega o envelope da versão vigente SOMENTE a familiar ativo com acesso vigente
-- ao caso, com sessão confirmada e o Portal e a Rede ligados. A rota da agregadora `api`
-- (E12) decifra no servidor e devolve ao navegador só a projeção publicada; o envelope nunca
-- chega ao navegador. Toda chamada que passa da validação de entrada e dos interruptores é
-- auditada, permitida ou negada (mesmo comportamento de `api.avisos_familia`).
begin;
set local lock_timeout = '5s';

grant select (id, paciente_id, versao, conteudo_cifrado) on cadastro.rede_cuidado_versao
  to ffcmapp_portal_familia_owner;
-- Defesa em profundidade: mesmo que a função errasse o filtro, o papel só enxerga versões de
-- caso em que o próprio usuário é familiar ativo com acesso vigente.
create policy rede_familia_leitura on cadastro.rede_cuidado_versao for select
  to ffcmapp_portal_familia_owner
  using (exists (select 1 from cadastro.acesso_paciente a
      join public.usuario u on u.id = a.usuario_id
    where a.paciente_id = rede_cuidado_versao.paciente_id
      and a.usuario_id = (select auth_privado.uid()) and a.revogada_em is null
      and u.ativo and u.perfil = 'familia'));
-- O interruptor da Rede vale também para a família: desligado, a rota some.
create policy rede_familia_interruptor on identidade.configuracao_sistema for select
  to ffcmapp_portal_familia_owner using (chave = 'ffcm.rede_cuidado.ativa');
create policy rede_familia_auditoria on auditoria.evento for insert to ffcmapp_portal_familia_owner
  with check (tipo_objeto = 'paciente' and acao = 'api.ler_rede_familia'
    and ((ator_usuario_id = (select auth_privado.uid()) and operador_restrito is null)
      or (ator_usuario_id is null and operador_restrito = 'sistema.auth_nativo' and resultado = 'negado')));

select set_config('ffcmapp.rede_familia_migrador', current_user, true);
grant ffcmapp_portal_familia_owner to current_user with inherit false, set true granted by current_user;
grant create on schema api to ffcmapp_portal_familia_owner;
set local role ffcmapp_portal_familia_owner;

create function api.rede_cuidado_familia(p_sessao_id uuid, p_request_id uuid, p_paciente_id uuid)
returns jsonb language plpgsql security definer set search_path = '' set row_security = on
set timezone = 'UTC' set lock_timeout = '5s' as $$
declare
  ator uuid := auth_privado.uid();
  ator_auditado uuid;
  perfil text;
  sessao jsonb;
  fontes text[];
  erro text;
  registro jsonb;
begin
  if p_request_id is null or p_paciente_id is null then
    return '{"erro":{"codigo":"entrada_invalida"}}';
  end if;
  select array_agg(chave) into fontes from identidade.configuracao_sistema where valor = 'true'::jsonb;
  if not coalesce('ffcm.portal_familia.ativo' = any(fontes), false)
    or not coalesce('ffcm.rede_cuidado.ativa' = any(fontes), false) then
    return '{"erro":{"codigo":"nao_encontrado"}}';
  end if;
  <<autorizar>>
  begin
    if ator is null or p_sessao_id is null or p_sessao_id::text is distinct from auth_privado.jwt()->>'session_id'
      or bloqueios_auth.travar(ator, p_sessao_id) is distinct from true
      or not exists (select 1 from auth_privado.sessoes() s where s.id = p_sessao_id and s.user_id = ator
        and (s.not_after is null or s.not_after > clock_timestamp())) then
      erro := 'nao_autenticado'; exit autorizar;
    end if;
    select u.perfil into perfil from public.usuario u where u.id = ator and u.ativo for share;
    if perfil is distinct from 'familia' then
      erro := 'sem_permissao'; exit autorizar;
    end if;
    perform 1 from cadastro.acesso_paciente a where a.paciente_id = p_paciente_id
      and a.usuario_id = ator and a.revogada_em is null for share;
    if not found then
      erro := 'sem_permissao'; exit autorizar;
    end if;
    sessao := api.consultar_sessao_nativa(gen_random_uuid());
    if sessao is null then
      sessao := api.consultar_sessao_familiar_nativa(gen_random_uuid());
    end if;
    if sessao->>'session_id' is distinct from p_sessao_id::text
      or sessao#>>'{usuario,id}' is distinct from ator::text
      or sessao#>>'{usuario,perfil}' is distinct from 'familia' then
      erro := 'nao_autenticado';
    end if;
  end autorizar;
  if erro is null then
    select jsonb_build_object('registro_id', v.id, 'paciente_id', v.paciente_id,
        'versao', v.versao, 'conteudo', v.conteudo_cifrado)
      into registro from cadastro.rede_cuidado_versao v
      where v.paciente_id = p_paciente_id order by v.versao desc limit 1;
    -- Expiração natural entre a autorização e a leitura também nega.
    if not exists (select 1 from auth_privado.sessoes() s where s.id = p_sessao_id and s.user_id = ator
      and (s.not_after is null or s.not_after > clock_timestamp())) then
      erro := 'nao_autenticado';
    end if;
  end if;
  select id into ator_auditado from public.usuario where id = ator;
  insert into auditoria.evento
    (id, ator_usuario_id, operador_restrito, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (gen_random_uuid(), ator_auditado, case when ator_auditado is null then 'sistema.auth_nativo' end,
      'api.ler_rede_familia', 'paciente', case when erro is null then p_paciente_id end,
      case when erro is null then 'permitido' else 'negado' end, p_request_id);
  if erro is not null then return jsonb_build_object('erro', jsonb_build_object('codigo', erro)); end if;
  return jsonb_build_object('registro', registro);
end $$;
revoke all on function api.rede_cuidado_familia(uuid, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function api.rede_cuidado_familia(uuid, uuid, uuid) to authenticated;

select set_config('role', current_setting('ffcmapp.rede_familia_migrador'), true);
revoke create on schema api from ffcmapp_portal_familia_owner;
revoke ffcmapp_portal_familia_owner from current_user granted by current_user;
commit;
