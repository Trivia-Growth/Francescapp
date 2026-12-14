-- [TESTE] Exclusivo ao contêiner descartável do runner da 2A.
\set ON_ERROR_STOP on
\c - supabase_admin
select cadastro_relato_portal_bancada.exigir_clone();
create extension if not exists dblink;
begin;
\ir tela_ficha_fixture.sql
insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
  values(gen_random_uuid(),'ffcm.anamnese.ativa','true','booleano','[TESTE] Anamnese','servidor')
  on conflict (chave) do update set valor='true';
update identidade.configuracao_sistema set valor='true' where chave='ffcm.cadastro_relato_portal.retencao_ativa';
-- O fixture é confirmado; o job do expurgo fica parado para não correr com a disputa.
update cron.job set active=false where jobname='ffcm-cadastro-relato-portal-rascunho';

-- A sessão familiar trava primeiro este vínculo em outro caso. Assim, a corrida
-- de envio fica bloqueada no vínculo específico do pedido, dentro da RPC.
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
select '00000000-0000-4000-8000-000000000001','7f300000-0000-4000-8000-000000000002',
  id,(select id from tf_ator where rotulo='A'),pg_temp.tf_env() from tf_ator where rotulo='M';
commit;

select dblink_connect('crp_a',format('host=localhost port=%L dbname=%L user=%L',
  current_setting('port'),current_database(),current_user));
select dblink_connect('crp_b',format('host=localhost port=%L dbname=%L user=%L',
  current_setting('port'),current_database(),current_user));

create function pg_temp.crp_comando(conexao text, perfil text, caso uuid, acao text, dados jsonb)
returns text language plpgsql as $$
declare entrada jsonb;
begin
  perform pg_temp.tf_claims(perfil);
  perform dblink_exec(conexao,format('set local request.jwt.claims = %L',auth.jwt()::text));
  perform dblink_exec(conexao,'set local role authenticated');
  entrada := jsonb_build_object('request_id',gen_random_uuid(),'paciente_id',caso,'acao',acao)||dados;
  return format('select api.cadastro_relato_portal(%L::jsonb)',
    pg_temp.tf_assinar(entrada,'cadastro_relato_portal.'||acao)::text);
end $$;

create function pg_temp.crp_esperar(bloqueador integer, aguardando integer)
returns void language plpgsql as $$
begin
  for i in 1..120 loop
    if bloqueador = any(pg_blocking_pids(aguardando)) then return; end if;
    perform pg_sleep(0.02);
  end loop;
  raise exception 'CADASTRO_RELATO_PORTAL_ESPERA_AUSENTE';
end $$;

do $$
declare
  caso uuid := '7f300000-0000-4000-8000-000000000001';
  admin uuid := (select id from tf_ator where rotulo='A');
  titular uuid := (select id from tf_ator where rotulo='C');
  familia uuid := (select id from tf_ator where rotulo='M');
  novo_cm uuid := (select id from tf_ator where rotulo='P');
  pid_a integer;
  pid_b integer;
  vinculo uuid;
  relato uuid := gen_random_uuid();
  outro uuid := gen_random_uuid();
  original uuid;
  dados jsonb;
  primeiro jsonb;
  segundo jsonb;
  sql_a text;
  sql_b text;
  corrida text;
begin
  select p into pid_a from dblink('crp_a','select pg_backend_pid()') as t(p integer);
  select p into pid_b from dblink('crp_b','select pg_backend_pid()') as t(p integer);
  select id into vinculo from cadastro.acesso_paciente where paciente_id=caso and usuario_id=familia;
  dados := jsonb_build_object('id',relato,'vinculo_id',vinculo,'conteudo',pg_temp.tf_env());

  foreach corrida in array array['duas_criacoes','salvar_enviar','dois_envios'] loop
    perform dblink_exec('crp_a','begin');
    perform dblink_exec('crp_b','begin');
    if corrida = 'duas_criacoes' then
      sql_a := pg_temp.crp_comando('crp_a','M',caso,'salvar',dados || jsonb_build_object(
        'versao_esperada',0,'comando_id',gen_random_uuid()));
      sql_b := pg_temp.crp_comando('crp_b','M',caso,'salvar',dados || jsonb_build_object(
        'id',outro,'versao_esperada',0,'comando_id',gen_random_uuid()));
    elsif corrida = 'salvar_enviar' then
      sql_a := pg_temp.crp_comando('crp_a','M',caso,'salvar',dados || jsonb_build_object(
        'versao_esperada',1,'comando_id',gen_random_uuid()));
      sql_b := pg_temp.crp_comando('crp_b','M',caso,'enviar',dados || '{"versao_esperada":1}');
    else
      sql_a := pg_temp.crp_comando('crp_a','M',caso,'enviar',dados || '{"versao_esperada":2}');
      sql_b := pg_temp.crp_comando('crp_b','M',caso,'enviar',dados || '{"versao_esperada":2}');
    end if;
    select r into primeiro from dblink('crp_a',sql_a) as t(r jsonb);
    if primeiro ? 'erro' then raise exception 'CADASTRO_RELATO_PORTAL_PRIMEIRO_PEDIDO_%',corrida; end if;
    perform dblink_send_query('crp_b',sql_b);
    perform pg_temp.crp_esperar(pid_a,pid_b);
    perform dblink_exec('crp_a','commit');
    select r into segundo from dblink_get_result('crp_b') as t(r jsonb);
    perform * from dblink_get_result('crp_b') as t(r jsonb);
    perform dblink_exec('crp_b','commit');
    if corrida = 'dois_envios' then
      if primeiro->>'estado' is distinct from 'enviado' or segundo is distinct from primeiro
        or (select count(*) from cadastro.cadastro_relato_portal_original where id=relato) <> 1 then
        raise exception 'CADASTRO_RELATO_PORTAL_RECIBO_DUPLICADO';
      end if;
    elsif segundo#>>'{erro,codigo}' is distinct from 'conflito_versao' then
      raise exception 'CADASTRO_RELATO_PORTAL_CORRIDA_%',corrida;
    end if;
  end loop;

  original := relato;
  foreach corrida in array array['revogar_cm','trocar_cm','revogar_familia'] loop
    if corrida = 'revogar_familia' then
      -- Rascunho não enviado de outro vínculo. O relato de antes fica intocado.
      perform dblink_exec('crp_a',format('update cadastro.acesso_paciente set revogada_em=clock_timestamp(),
        revogado_por_usuario_id=%L,motivo_revogacao_cifrado=motivo_concessao_cifrado where id=%L',admin,vinculo));
      vinculo := '7f400000-0000-4000-8000-000000000001';
      relato := gen_random_uuid();
      perform dblink_exec('crp_a',format('insert into cadastro.acesso_paciente
        (id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
        values (%L,%L,%L,%L,%L)',vinculo,caso,familia,admin,pg_temp.tf_env()));
      dados := jsonb_build_object('id',relato,'vinculo_id',vinculo,'conteudo',pg_temp.tf_env());
      perform dblink_exec('crp_b','begin');
      sql_b := pg_temp.crp_comando('crp_b','M',caso,'salvar',dados ||
        jsonb_build_object('versao_esperada',0,'comando_id',gen_random_uuid()));
      select r into segundo from dblink('crp_b',sql_b) as t(r jsonb);
      if segundo->>'estado' is distinct from 'rascunho' then raise exception 'CADASTRO_RELATO_PORTAL_PREPARACAO'; end if;
      perform dblink_exec('crp_b','commit');
    end if;
    perform dblink_exec('crp_a','begin');
    perform dblink_exec('crp_b','begin');
    perform dblink_exec('crp_a','set local lock_timeout = ''2s''');

    -- Produz a trava do caso da revogação. A leitura do CM deve esperar aqui sem
    -- tomar o vínculo. Revogar o CM detecta a ordem invertida; trocar o CM
    -- confirma a alçada atualizada depois de esperar pelo caso.
    perform * from dblink('crp_a',format('select id from cadastro.paciente where id=%L for update',caso)) as t(id uuid);
    if corrida = 'revogar_familia' then
      perform dblink_exec('crp_a',format('update cadastro.acesso_paciente set revogada_em=clock_timestamp(),
        revogado_por_usuario_id=%L,motivo_revogacao_cifrado=motivo_concessao_cifrado where id=%L',admin,vinculo));
      sql_b := pg_temp.crp_comando('crp_b','M',caso,'enviar',dados||'{"versao_esperada":1}');
    else
      sql_b := pg_temp.crp_comando('crp_b','C',caso,'ler_original',jsonb_build_object('id',original));
    end if;
    perform dblink_send_query('crp_b',sql_b);
    perform pg_temp.crp_esperar(pid_a,pid_b);
    if corrida = 'revogar_cm' then
      perform dblink_exec('crp_a',format('update cadastro.acesso_paciente set revogada_em=clock_timestamp(),
        revogado_por_usuario_id=%L,motivo_revogacao_cifrado=motivo_concessao_cifrado
        where paciente_id=%L and usuario_id=%L and revogada_em is null',admin,caso,titular));
    elsif corrida = 'trocar_cm' then
      perform dblink_exec('crp_a',format('with evento as (
        insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
        values(gen_random_uuid(),%1$L,''fixture'',''acompanhamento_caso'',%2$L,''permitido'',gen_random_uuid()) returning id
        ) insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
        select gen_random_uuid(),%2$L,2,''ativo'',%3$L,id,%1$L from evento',admin,caso,novo_cm));
    end if;
    perform dblink_exec('crp_a','commit');
    select r into segundo from dblink_get_result('crp_b') as t(r jsonb);
    perform * from dblink_get_result('crp_b') as t(r jsonb);
    perform dblink_exec('crp_b','commit');
    if segundo is distinct from '{"erro":{"codigo":"sem_permissao"}}'::jsonb then
      raise exception 'CADASTRO_RELATO_PORTAL_ALCADA_%',corrida;
    end if;
    if corrida = 'revogar_cm' then
      perform dblink_exec('crp_a',format('insert into cadastro.acesso_paciente
        (id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
        values (gen_random_uuid(),%L,%L,%L,%L)',caso,titular,admin,pg_temp.tf_env()));
    end if;
  end loop;
  if not exists (select 1 from cadastro.cadastro_relato_portal_original where id=original)
    or exists (select 1 from cadastro.cadastro_relato_portal_original where id=relato) then
    raise exception 'CADASTRO_RELATO_PORTAL_ORIGINAL_DIVERGENTE';
  end if;
  raise notice 'CADASTRO_RELATO_PORTAL_CONCORRENCIA_OK';
end $$;

select dblink_disconnect('crp_a');
select dblink_disconnect('crp_b');
