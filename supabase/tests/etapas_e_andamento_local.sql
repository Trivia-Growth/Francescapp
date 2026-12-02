\set ON_ERROR_STOP on
\ir acessos_gerenciados_local.sql
\ir ../migrations/20261126100000_substituicao_case_manager.sql
\ir ../migrations/20261202210000_etapas_e_andamento.sql

begin;
create function pg_temp.etapas_fixture(sid uuid, operacao text, args jsonb, req uuid default gen_random_uuid())
returns jsonb language plpgsql as $$
declare resposta jsonb;
begin
  if operacao = 'registrar' then
    args := public.acessos_assinar_fixture(args || jsonb_build_object('request_id', req), 'api.etapas.registrar');
  end if;
  set local role authenticated;
  resposta := api.etapas_caso(sid, req, operacao, args);
  reset role;
  return resposta;
end $$;

create function pg_temp.suprimir_auditoria_etapas_fixture() returns trigger language plpgsql as $$
begin
  if new.acao = 'api.etapas.registrar' and current_setting('fixture.etapas_suprimir', true) = 'sim'
  then return null; end if;
  return new;
end $$;
create trigger suprimir_auditoria_etapas_fixture before insert on auditoria.evento
  for each row execute function pg_temp.suprimir_auditoria_etapas_fixture();

do $$
declare
  admin constant uuid := '11000000-0000-4000-8000-000000000001';
  sid_admin constant uuid := '22000000-0000-4000-8000-000000000001';
  caso_a constant uuid := '44000000-0000-4000-8000-000000000001';
  caso_b constant uuid := '44000000-0000-4000-8000-000000000002';
  acesso_a constant jsonb := jsonb_build_object('paciente_id', caso_a);
  acesso_b constant jsonb := jsonb_build_object('paciente_id', caso_b);
  sem_permissao constant jsonb := '{"erro":{"codigo":"sem_permissao"}}';
  flag_fechada constant jsonb := '{"erro":{"codigo":"nao_encontrado"}}';
  sem_sessao constant jsonb := '{"erro":{"codigo":"nao_autenticado"}}';
  dados jsonb;
  resposta jsonb;
  req uuid;
  configurado uuid;
  familia uuid := gen_random_uuid();
  sid_familia uuid := gen_random_uuid();
  registro uuid := gen_random_uuid();
  conta record;
  total bigint;
  indice integer;
begin
  if has_table_privilege('authenticated','cadastro.etapa_caso_transicao','SELECT,INSERT,UPDATE,DELETE')
    or has_table_privilege('service_role','cadastro.etapa_caso_transicao','SELECT,INSERT,UPDATE,DELETE')
    or has_function_privilege('anon','api.etapas_caso(uuid,uuid,text,jsonb)','EXECUTE')
    or has_function_privilege('service_role','api.etapas_caso(uuid,uuid,text,jsonb)','EXECUTE')
    or pg_has_role('authenticated', 'ffcmapp_etapas_owner', 'SET')
    or has_column_privilege('ffcmapp_etapas_owner','cadastro.paciente','nome_cifrado','SELECT')
    or (select rolcanlogin or rolbypassrls or rolsuper from pg_roles where rolname = 'ffcmapp_etapas_owner') then
    raise exception 'GRANTS_EXCESSIVOS';
  end if;
  perform public.acessos_claims_fixture(admin, sid_admin, 'oauth');
  if pg_temp.etapas_fixture(sid_admin, 'consultar', acesso_a) is distinct from flag_fechada
    or pg_temp.etapas_fixture(sid_admin, 'distribuicao', '{}') is distinct from flag_fechada then
    raise exception 'FLAG_ABERTA';
  end if;
  update identidade.configuracao_sistema set valor = 'true' where chave = 'ffcm.etapas_caso.ativo';
  if pg_temp.etapas_fixture(gen_random_uuid(), 'consultar', acesso_a) is distinct from sem_sessao
    or pg_temp.etapas_fixture(sid_admin, 'consultar', acesso_b)
      is distinct from '{"etapa":null,"versao":0,"pode_alterar":true,"motivos_atencao":["Periodicidade de acompanhamento ainda não acordada para este caso."]}'::jsonb then
    raise exception 'LEGADO_OU_SID_INVALIDO';
  end if;

  insert into cadastro.acordo_acompanhamento(id,paciente_id,versao,dias_antecedencia_revisao,
      dias_retorno_encaminhamento,proxima_revisao_em,ator_usuario_id)
    values(gen_random_uuid(),caso_a,1,7,30,current_date,admin);
  req := gen_random_uuid();
  insert into auditoria.evento(id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    values (req, admin, 'api.editar_paciente', 'paciente', caso_a, 'permitido', gen_random_uuid());
  select usuario_id into configurado from acessos_contas_fixture where funcao = 'case_manager' and metodo = 'interno';
  insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
    values(gen_random_uuid(),caso_a,1,'ativo',configurado,req,admin);

  dados := acesso_a || jsonb_build_object('etapa','diagnostico','versao_esperada',0,'transicao_id',registro,
    'motivo_cifrado',public.acessos_envelope_fixture(),'chave_idempotencia',registro::text,'digest_idempotencia',repeat('a',43));

  -- Contas existentes tiveram suas sessões encerradas e vínculos revogados na prova anterior.
  for conta in select *, gen_random_uuid() as nova_sessao from acessos_contas_fixture
    where funcao in ('case_manager','familia','profissional') order by (usuario_id = configurado) desc
  loop
    insert into auth.sessions values(conta.nova_sessao,conta.usuario_id,null);
    insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
      values(gen_random_uuid(),caso_a,conta.usuario_id,admin,public.acessos_envelope_fixture());
    perform public.acessos_claims_fixture(conta.usuario_id,conta.nova_sessao,
      case conta.metodo when 'interno' then 'password' else 'oauth' end);
    set local role authenticated;
    resposta := case conta.metodo when 'interno' then api.admitir_sessao_interna_nativa(gen_random_uuid())
      else api.admitir_sessao_nativa(gen_random_uuid()) end;
    reset role;
    if resposta#>>'{usuario,id}' is distinct from conta.usuario_id::text then raise exception 'FIXTURE_INATIVA'; end if;

    if conta.usuario_id = configurado then
      resposta := pg_temp.etapas_fixture(conta.nova_sessao,'consultar',acesso_a);
      if resposta->>'pode_alterar' is distinct from 'true' or jsonb_array_length(resposta->'motivos_atencao') is distinct from 1
        then raise exception 'TITULAR_OU_SINAL: %', resposta; end if;
      if pg_temp.etapas_fixture(conta.nova_sessao,'registrar',dados) is distinct from '{"etapa":"diagnostico","versao":1}'::jsonb
        or pg_temp.etapas_fixture(conta.nova_sessao,'registrar',dados || jsonb_build_object('transicao_id',gen_random_uuid()))
           is distinct from '{"etapa":"diagnostico","versao":1}'::jsonb
        or (pg_temp.etapas_fixture(conta.nova_sessao,'registrar',dados || '{"digest_idempotencia":"BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB"}')#>>'{erro,codigo}')
           is distinct from 'conflito_idempotencia'
        or (pg_temp.etapas_fixture(conta.nova_sessao,'registrar',dados || jsonb_build_object('chave_idempotencia',gen_random_uuid()))#>>'{erro,codigo}')
           is distinct from 'conflito_versao' then raise exception 'REGISTRO_REENVIO_CONFLITO'; end if;
      if (select count(*) from cadastro.etapa_caso_transicao t join auditoria.evento a on a.id=t.auditoria_id
          where t.paciente_id=caso_a and t.id=registro and a.resultado='permitido') is distinct from 1::bigint
        then raise exception 'TRANSICAO_SEM_AUDITORIA'; end if;
    else
      if pg_temp.etapas_fixture(conta.nova_sessao,'registrar',dados) is distinct from sem_permissao
        then raise exception 'MUTACAO_DE_PAPEL_INDEVIDO'; end if;
    end if;

    req := gen_random_uuid();
    if pg_temp.etapas_fixture(conta.nova_sessao,'consultar',acesso_b,req) is distinct from sem_permissao
      or exists (select 1 from auditoria.evento where request_id=req and acao='api.etapas.consultar' and (resultado='permitido' or objeto_id is not null))
      then raise exception 'OUTRO_CASO_LEU_OU_AUDITOU'; end if;
    if pg_temp.etapas_fixture(conta.nova_sessao,'distribuicao','{}') is distinct from sem_permissao
      then raise exception 'PAPEL_LEU_DISTRIBUICAO'; end if;

    if conta.funcao = 'familia' then
      if pg_temp.etapas_fixture(conta.nova_sessao,'consultar',acesso_a) is distinct from '{"etapa":"diagnostico"}'::jsonb
        or pg_temp.etapas_fixture(conta.nova_sessao,'historico',acesso_a) is distinct from sem_permissao
        or pg_temp.etapas_fixture(conta.nova_sessao,'andamento',acesso_a) is distinct from sem_permissao
        or pg_temp.etapas_fixture(conta.nova_sessao,'lote',jsonb_build_object('paciente_ids',array[caso_a])) is distinct from sem_permissao
        then raise exception 'AUDIENCIA_FAMILIA'; end if;
    else
      resposta := pg_temp.etapas_fixture(conta.nova_sessao,'historico',acesso_a);
      if jsonb_array_length(resposta->'itens') is distinct from 1
        or resposta#>>'{itens,0,etapa}' is distinct from 'diagnostico'
        or resposta#>'{itens,0,motivo_cifrado}' is distinct from public.acessos_envelope_fixture()
        or pg_temp.etapas_fixture(conta.nova_sessao,'andamento',acesso_a) is distinct from '{"permitido":true}'::jsonb
        or pg_temp.etapas_fixture(conta.nova_sessao,'lote',jsonb_build_object('paciente_ids',array[caso_a,caso_b]))
          is distinct from jsonb_build_object('itens',jsonb_build_array(acesso_a || '{"etapa":"diagnostico"}'))
        then raise exception 'PROJECAO_EQUIPE: %', resposta; end if;
    end if;

    update cadastro.acesso_paciente set revogada_em=clock_timestamp(), revogado_por_usuario_id=admin,
      motivo_revogacao_cifrado=public.acessos_envelope_fixture(), versao=versao+1
      where paciente_id=caso_a and usuario_id=conta.usuario_id and revogada_em is null;
    if pg_temp.etapas_fixture(conta.nova_sessao,'consultar',acesso_a) is distinct from sem_permissao
      or pg_temp.etapas_fixture(conta.nova_sessao,'registrar',dados) is distinct from sem_permissao
      then raise exception 'REVOGACAO_NAO_IMEDIATA'; end if;
  end loop;

  insert into auth.users(id,email,email_confirmed_at) values(familia,'familia-legada@example.test',clock_timestamp());
  insert into auth.sessions values(sid_familia,familia,null);
  insert into public.usuario(id,perfil) values(familia,'familia');
  insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
    values(gen_random_uuid(),caso_a,familia,admin,public.acessos_envelope_fixture());
  insert into identidade.sessao(session_id,usuario_id,metodo) values(sid_familia,familia,'familia');
  perform public.acessos_claims_fixture(familia,sid_familia,'password');
  if pg_temp.etapas_fixture(sid_familia,'consultar',acesso_a) is distinct from '{"etapa":"diagnostico"}'::jsonb
    or pg_temp.etapas_fixture(sid_familia,'historico',acesso_a) is distinct from sem_permissao
    or pg_temp.etapas_fixture(sid_familia,'consultar',acesso_b) is distinct from sem_permissao
    then raise exception 'FAMILIA_DEDICADA'; end if;

  perform public.acessos_claims_fixture(admin,sid_admin,'oauth');
  req := gen_random_uuid();
  set local role authenticated;
  resposta := api.etapas_caso(sid_admin,req,'registrar',jsonb_build_object('entrada',dados));
  reset role;
  if resposta is distinct from sem_permissao then raise exception 'ESCRITA_SEM_ATESTADO'; end if;

  perform set_config('fixture.etapas_suprimir', 'sim', true);
  begin
    perform pg_temp.etapas_fixture(sid_admin,'registrar',acesso_b || jsonb_build_object(
      'etapa','planejamento','versao_esperada',0,'transicao_id',gen_random_uuid(),
      'chave_idempotencia',gen_random_uuid(),'digest_idempotencia',repeat('c',43)));
    raise exception 'MUTACAO_SEM_AUDITORIA';
  exception when raise_exception then
    if sqlerrm <> 'AUDITORIA_NAO_INSERIDA' then raise; end if;
  end;
  perform set_config('fixture.etapas_suprimir', 'nao', true);
  if exists (select 1 from cadastro.etapa_caso_transicao where paciente_id=caso_b) then
    raise exception 'ESCRITA_SEM_EVENTO_PERSISTIU';
  end if;

  -- Vinte e duas transições exercitam a paginação, inclusive a última linha da página anterior.
  for indice in 1..21 loop
    resposta := pg_temp.etapas_fixture(sid_admin,'registrar',acesso_a || jsonb_build_object(
      'etapa',case when indice % 2 = 1 then 'planejamento' else 'diagnostico' end,
      'versao_esperada',indice,'transicao_id',gen_random_uuid(),'chave_idempotencia',gen_random_uuid(),
      'digest_idempotencia',repeat('c',43)));
    if (resposta->>'versao')::int is distinct from indice+1 then raise exception 'REGISTRO_ADMIN: %', resposta; end if;
  end loop;
  resposta := pg_temp.etapas_fixture(sid_admin,'historico',acesso_a);
  if jsonb_array_length(resposta->'itens') is distinct from 20 or resposta->>'proxima_versao' is distinct from '3'
    then raise exception 'HISTORICO_PRIMEIRA_PAGINA'; end if;
  resposta := pg_temp.etapas_fixture(sid_admin,'historico',acesso_a || '{"antes_da_versao":3}');
  if jsonb_array_length(resposta->'itens') is distinct from 2 or resposta->'proxima_versao' is distinct from 'null'::jsonb
    then raise exception 'HISTORICO_ULTIMA_PAGINA'; end if;

  select count(*) into total from cadastro.paciente;
  resposta := pg_temp.etapas_fixture(sid_admin,'distribuicao','{}');
  if (resposta->>'total')::bigint is distinct from total or (resposta->>'sem_etapa')::bigint is distinct from total-1
    or resposta#>>'{etapas,1,quantidade}' is distinct from '1' or jsonb_array_length(resposta->'etapas') is distinct from 5
    then raise exception 'DISTRIBUICAO: %', resposta; end if;
  update identidade.configuracao_sistema set valor='false' where chave='ffcm.plano.ativo';
  if pg_temp.etapas_fixture(sid_admin,'andamento',acesso_a) is distinct from flag_fechada then
    raise exception 'ANDAMENTO_COM_PLANO_FECHADO';
  end if;
  update identidade.configuracao_sistema set valor='false' where chave='ffcm.etapas_caso.ativo';
  if pg_temp.etapas_fixture(sid_admin,'consultar',acesso_a) is distinct from flag_fechada
    or (select count(*) from cadastro.etapa_caso_transicao where paciente_id=caso_a) <> 22 then
    raise exception 'REVERSAO_APAGOU_DADOS_OU_NAO_FECHOU';
  end if;
end $$;
rollback;
