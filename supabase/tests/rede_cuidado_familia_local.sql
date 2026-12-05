-- Item 27 (ecomapa): a família lê só a rede do próprio caso, com Portal e Rede ligados.
-- JWTs, envelopes e pessoas fictícias. O filtro do publicado e a retirada da natureza do
-- vínculo acontecem na rota (decifra no servidor) e são provados no Vitest da projeção;
-- aqui se prova quem recebe o envelope, a auditoria e os grants.
\ir acompanhamento_familia_local.sql
\ir ../migrations/20261128100000_configuracao_sistema_faixa.sql
\ir ../migrations/20261203100000_consulta_sessao_por_pedido.sql
\ir ../migrations/20261210970000_rede_cuidado_familia.sql

begin;
do $$
declare
  admin constant uuid := '11000000-0000-4000-8000-000000000001';
  sid_admin constant uuid := '22000000-0000-4000-8000-000000000001';
  caso constant uuid := '44000000-0000-4000-8000-000000000001';
  outro_caso constant uuid := '44000000-0000-4000-8000-000000000002';
  legado uuid := gen_random_uuid();
  sid_legado uuid := gen_random_uuid();
  gerenciado uuid;
  sid_gerenciado uuid := gen_random_uuid();
  profissional uuid;
  sid_profissional uuid;
  sid_prof_valida uuid := gen_random_uuid();
  v1 uuid := gen_random_uuid();
  v2 uuid := gen_random_uuid();
  resultado jsonb;
  envelope jsonb := public.acessos_envelope_fixture();
  assinatura constant text := 'api.rede_cuidado_familia(uuid,uuid,uuid)';
  eventos bigint;
begin
  -- Grants estreitos: só `authenticated` executa; o dono do Portal não lê outros cifrados.
  if not has_function_privilege('authenticated', assinatura, 'execute')
    or has_function_privilege('anon', assinatura, 'execute')
    or has_function_privilege('service_role', assinatura, 'execute')
    or has_table_privilege('authenticated', 'cadastro.rede_cuidado_versao', 'select')
    or has_table_privilege('anon', 'cadastro.rede_cuidado_versao', 'select')
    or has_column_privilege('ffcmapp_portal_familia_owner', 'cadastro.rede_cuidado_versao', 'criado_por_usuario_id', 'select')
    or has_table_privilege('ffcmapp_portal_familia_owner', 'cadastro.rede_cuidado_versao', 'insert')
    or has_column_privilege('ffcmapp_portal_familia_owner', 'cadastro.contexto_cuidado_versao', 'conteudo_cifrado', 'select')
  then raise exception 'GRANTS_INDEVIDOS'; end if;
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'api' and p.proname = 'rede_cuidado_familia' and p.prosecdef
        and pg_get_userbyid(p.proowner) = 'ffcmapp_portal_familia_owner')
  then raise exception 'RPC_SEM_SECURITY_DEFINER_OU_OWNER'; end if;

  insert into auth.users (id, email) values (legado, 'rede-familia@example.test');
  insert into public.usuario (id, perfil) values (legado, 'familia');
  select usuario_id into strict gerenciado from acessos_contas_fixture where funcao = 'familia' and metodo = 'interno';
  select usuario_id, sid into strict profissional, sid_profissional
    from acessos_contas_fixture where funcao = 'profissional' limit 1;
  insert into cadastro.acesso_paciente
    (id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
    values (gen_random_uuid(), caso, legado, admin, envelope);
  -- Vínculo vigente ao caso também para o familiar gerenciado e o Profissional.
  insert into cadastro.acesso_paciente
    (id, paciente_id, usuario_id, concedido_por_usuario_id, motivo_concessao_cifrado)
    select gen_random_uuid(), caso, u, admin, envelope from unnest(array[gerenciado, profissional]) u
    where not exists (select 1 from cadastro.acesso_paciente a where a.usuario_id = u
      and a.paciente_id = caso and a.revogada_em is null);
  insert into auth.sessions values (sid_legado, legado, null), (sid_gerenciado, gerenciado, null);
  perform public.acessos_claims_fixture(legado, sid_legado, 'password');
  set local role authenticated;
  if api.admitir_sessao_familiar_nativa(gen_random_uuid())#>>'{usuario,id}' is distinct from legado::text
    then raise exception 'ADMISSAO_LEGADA'; end if;
  reset role;
  perform public.acessos_claims_fixture(gerenciado, sid_gerenciado, 'password');
  set local role authenticated;
  if api.admitir_sessao_interna_nativa(gen_random_uuid())#>>'{usuario,id}' is distinct from gerenciado::text
    then raise exception 'ADMISSAO_GERENCIADA'; end if;
  reset role;

  -- Portal desligado: a rota some (404) mesmo para quem teria acesso.
  update identidade.configuracao_sistema set valor = 'false' where chave = 'ffcm.portal_familia.ativo';
  update identidade.configuracao_sistema set valor = 'true' where chave = 'ffcm.rede_cuidado.ativa';
  perform public.acessos_claims_fixture(legado, sid_legado, 'password');
  set local role authenticated;
  if api.rede_cuidado_familia(sid_legado, gen_random_uuid(), caso)#>>'{erro,codigo}' is distinct from 'nao_encontrado'
    then raise exception 'PORTAL_DESLIGADO_RESPONDEU'; end if;
  reset role;
  update identidade.configuracao_sistema set valor = 'true' where chave = 'ffcm.portal_familia.ativo';
  update identidade.configuracao_sistema set valor = 'false' where chave = 'ffcm.rede_cuidado.ativa';
  set local role authenticated;
  if api.rede_cuidado_familia(sid_legado, gen_random_uuid(), caso)#>>'{erro,codigo}' is distinct from 'nao_encontrado'
    then raise exception 'REDE_DESLIGADA_RESPONDEU'; end if;
  reset role;
  update identidade.configuracao_sistema set valor = 'true' where chave = 'ffcm.rede_cuidado.ativa';

  -- Sem versão registrada: resposta vazia, não erro.
  set local role authenticated;
  resultado := api.rede_cuidado_familia(sid_legado, gen_random_uuid(), caso);
  if resultado is distinct from '{"registro":null}'::jsonb
    then raise exception 'REDE_VAZIA_INCORRETA: %', resultado; end if;
  reset role;

  insert into cadastro.rede_cuidado_versao (id, paciente_id, versao, versao_esperada, conteudo_cifrado, criado_por_usuario_id)
    values (v1, caso, 1, null, envelope, admin), (v2, caso, 2, 1, envelope, admin);
  insert into cadastro.rede_cuidado_versao (id, paciente_id, versao, versao_esperada, conteudo_cifrado, criado_por_usuario_id)
    values (gen_random_uuid(), outro_caso, 1, null, envelope, admin);

  -- Positivo: familiar legado e familiar gerenciado recebem a versão VIGENTE do próprio caso.
  perform public.acessos_claims_fixture(legado, sid_legado, 'password');
  set local role authenticated;
  resultado := api.rede_cuidado_familia(sid_legado, gen_random_uuid(), caso);
  if resultado#>>'{registro,registro_id}' is distinct from v2::text
    or (resultado#>>'{registro,versao}')::integer is distinct from 2
    or resultado#>>'{registro,paciente_id}' is distinct from caso::text
    or resultado#>'{registro,conteudo}' is distinct from envelope
  then raise exception 'VERSAO_VIGENTE_INCORRETA: %', resultado; end if;
  -- Negativos: outro caso, sessão de outra pessoa, sessão nula.
  if api.rede_cuidado_familia(sid_legado, gen_random_uuid(), outro_caso)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    or api.rede_cuidado_familia(sid_gerenciado, gen_random_uuid(), caso)#>>'{erro,codigo}' is distinct from 'nao_autenticado'
    or api.rede_cuidado_familia(null, gen_random_uuid(), caso)#>>'{erro,codigo}' is distinct from 'nao_autenticado'
    or api.rede_cuidado_familia(sid_legado, null, caso)#>>'{erro,codigo}' is distinct from 'entrada_invalida'
  then raise exception 'ACESSO_INDEVIDO'; end if;
  -- Leitura direta da tabela continua negada ao papel de aplicação.
  begin
    perform 1 from cadastro.rede_cuidado_versao limit 1;
    raise exception 'LEITURA_DIRETA_PERMITIDA';
  exception when insufficient_privilege then null;
  end;
  reset role;

  perform public.acessos_claims_fixture(gerenciado, sid_gerenciado, 'password');
  set local role authenticated;
  if api.rede_cuidado_familia(sid_gerenciado, gen_random_uuid(), caso)#>>'{registro,registro_id}' is distinct from v2::text
    then raise exception 'FAMILIA_GERENCIADA_SEM_LEITURA'; end if;
  reset role;

  -- Equipe (Administradora e Profissional com vínculo) não usa a RPC da família.
  perform public.acessos_claims_fixture(admin, sid_admin, 'oauth');
  set local role authenticated;
  if api.rede_cuidado_familia(sid_admin, gen_random_uuid(), caso)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    then raise exception 'ADMINISTRADORA_ENTROU_NA_RPC_FAMILIAR'; end if;
  reset role;
  -- Profissional com vínculo e sessão VÁLIDA (para a recusa vir do perfil, não da sessão).
  insert into auth.sessions values (sid_prof_valida, profissional, null);
  perform public.acessos_claims_fixture(profissional, sid_prof_valida, 'password');
  set local role authenticated;
  if api.rede_cuidado_familia(sid_prof_valida, gen_random_uuid(), caso)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    then raise exception 'PROFISSIONAL_ENTROU_NA_RPC_FAMILIAR'; end if;
  reset role;

  -- Sessão vencida (not_after no passado) do familiar gerenciado: não autenticado.
  update auth.sessions set not_after = clock_timestamp() - interval '1 minute' where id = sid_gerenciado;
  perform public.acessos_claims_fixture(gerenciado, sid_gerenciado, 'password');
  set local role authenticated;
  if api.rede_cuidado_familia(sid_gerenciado, gen_random_uuid(), caso)#>>'{erro,codigo}' is distinct from 'nao_autenticado'
    then raise exception 'SESSAO_VENCIDA_LEU'; end if;
  reset role;
  update auth.sessions set not_after = null where id = sid_gerenciado;

  -- Familiar desativado, com acesso e sessão vigentes: recusado.
  update public.usuario set ativo = false where id = legado;
  perform public.acessos_claims_fixture(legado, sid_legado, 'password');
  set local role authenticated;
  if api.rede_cuidado_familia(sid_legado, gen_random_uuid(), caso)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    then raise exception 'FAMILIAR_INATIVO_LEU'; end if;
  reset role;
  set local role ffcmapp_portal_familia_owner;
  if exists (select 1 from cadastro.rede_cuidado_versao)
    then raise exception 'POLICY_VAZOU_PARA_INATIVO'; end if;
  reset role;
  update public.usuario set ativo = true where id = legado;

  -- Policy de defesa, positivo: com o JWT do familiar vigente, o dono do Portal só enxerga as
  -- versões do próprio caso (nunca as do outro caso).
  perform public.acessos_claims_fixture(legado, sid_legado, 'password');
  set local role ffcmapp_portal_familia_owner;
  if (select count(*) from cadastro.rede_cuidado_versao) <> 2
    or exists (select 1 from cadastro.rede_cuidado_versao where paciente_id <> caso)
  then raise exception 'POLICY_FORA_DO_CASO'; end if;
  reset role;

  -- Revogação: o mesmo familiar perde a leitura na hora.
  update cadastro.acesso_paciente set revogada_em = clock_timestamp(), revogado_por_usuario_id = admin,
    motivo_revogacao_cifrado = envelope, versao = versao + 1
    where usuario_id = legado and paciente_id = caso;
  perform public.acessos_claims_fixture(legado, sid_legado, 'password');
  set local role authenticated;
  if api.rede_cuidado_familia(sid_legado, gen_random_uuid(), caso)#>>'{erro,codigo}' is distinct from 'sem_permissao'
    then raise exception 'REVOGACAO_NAO_APLICADA'; end if;
  reset role;

  -- Policy de defesa: o dono do Portal, com o JWT do revogado, não enxerga a versão.
  set local role ffcmapp_portal_familia_owner;
  if exists (select 1 from cadastro.rede_cuidado_versao)
    then raise exception 'POLICY_VAZOU_PARA_REVOGADO'; end if;
  reset role;

  -- Auditoria: toda chamada deixou evento, permitido ou negado, sem objeto nas negadas.
  select count(*) into eventos from auditoria.evento where acao = 'api.ler_rede_familia';
  if eventos < 11
    or (select count(*) from auditoria.evento e where e.acao = 'api.ler_rede_familia'
      and e.ator_usuario_id = legado and e.resultado = 'permitido' and e.objeto_id = caso) <> 2
    or exists (select 1 from auditoria.evento e where e.acao = 'api.ler_rede_familia'
      and e.resultado = 'negado' and e.objeto_id is not null)
  then raise exception 'AUDITORIA_INCOMPLETA: %', eventos; end if;
end $$;
rollback;
\echo 'Item 27: rede da família — Portal e Rede ligados, próprio caso, versão vigente, equipe fora, revogação, policy, grants e auditoria passaram.'
