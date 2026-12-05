-- Incluído no ensaio J12a após as cobranças e os recebimentos fictícios da fase A.
create function pg_temp.fnf_rpc(ator uuid, sid uuid, acao text, entrada jsonb) returns jsonb
language sql as $$
  select pg_temp.fr_rpc(ator, sid, 'financeiro_nota_fiscal_privado', acao, entrada)
$$;

do $$
declare
  f uuid := '61000000-0000-4000-8000-00000000000f'; sf uuid := '62000000-0000-4000-8000-00000000000f';
  a uuid := '61000000-0000-4000-8000-00000000000a'; sa uuid := '62000000-0000-4000-8000-00000000000a';
  cobranca uuid := '69000000-0000-4000-8000-000000000001';
  recebimento uuid := '6a000000-0000-4000-8000-000000000001';
  turno uuid := '67000000-0000-4000-8000-000000000001';
  previa jsonb; familia jsonb; profissional jsonb; lista jsonb; r jsonb; nota uuid; pessoa record;
begin
  previa := jsonb_build_object('tipo', 'nf_familia', 'numero', 'NF-TESTE-1', 'emitida_em', '2026-11-20',
    'valor_centavos', 200000, 'cobranca_id', cobranca, 'recebimento_id', recebimento,
    'mime_type', 'application/pdf', 'tamanho_bytes', 120, 'sha256', repeat('a',64),
    'chave_idempotencia', 'nota-fixture-familia', 'digest_idempotencia', repeat('a',43));
  familia := previa || jsonb_build_object('drive_file_id', 'drive-fiscal-familia-ficticio', 'pasta_raiz', 'raiz-fiscal');
  r := pg_temp.fnf_rpc(f, sf, 'api.registrar_nota_fiscal', previa);
  if r#>>'{erro,codigo}' is distinct from 'entrada_invalida' then raise exception 'NF_SEM_ANEXO %', r; end if;
  r := pg_temp.fnf_rpc(f, sf, 'api.preautorizar_nota_fiscal',
    previa || jsonb_build_object('cobranca_id', '69000000-0000-4000-8000-000000000002'));
  if r#>>'{erro,codigo}' is distinct from 'entrada_invalida' then raise exception 'NF_RECEBIMENTO_DE_OUTRA_COBRANCA %', r; end if;
  perform pg_temp.fr_ok(pg_temp.fnf_rpc(f, sf, 'api.preautorizar_nota_fiscal', previa), 'NF_PRE_AUTORIZADA');
  if exists(select 1 from financeiro.nota_fiscal where numero = 'NF-TESTE-1') then raise exception 'NF_PREVIA_GRAVOU'; end if;
  r := pg_temp.fnf_rpc(f, sf, 'api.registrar_nota_fiscal', familia);
  if r#>>'{erro,codigo}' is distinct from 'entrada_invalida' then raise exception 'NF_SEM_RESERVA %', r; end if;
  perform pg_temp.fr_ok(pg_temp.fnf_rpc(f, sf, 'api.reservar_anexo_nota_fiscal', familia), 'NF_RESERVA');
  r := pg_temp.fr_ok(pg_temp.fnf_rpc(f, sf, 'api.reservar_anexo_nota_fiscal', familia ||
    jsonb_build_object('drive_file_id', 'id-candidato-concorrente')), 'NF_RESERVA_CONCORRENTE');
  if r#>>'{dados,drive_file_id}' <> 'drive-fiscal-familia-ficticio' then raise exception 'NF_RESERVA_DIVERGIU %', r; end if;
  r := pg_temp.fr_ok(pg_temp.fnf_rpc(f, sf, 'api.preautorizar_nota_fiscal', previa), 'NF_RETOMA_RESERVA');
  if r#>>'{dados,drive_file_id}' <> 'drive-fiscal-familia-ficticio' then raise exception 'NF_NAO_RETOMOU %', r; end if;
  r := pg_temp.fr_ok(pg_temp.fnf_rpc(f, sf, 'api.registrar_nota_fiscal', familia), 'NF_FAMILIA');
  nota := (r#>>'{dados,id}')::uuid;
  if not exists(select 1 from financeiro.nota_fiscal where id = nota and cobranca_id = cobranca
    and recebimento_id = recebimento and autor_usuario_id = f) then raise exception 'NF_VINCULOS'; end if;
  r := pg_temp.fr_ok(pg_temp.fnf_rpc(f, sf, 'api.registrar_nota_fiscal', familia ||
    jsonb_build_object('drive_file_id', 'envio-repetido')), 'NF_REPETICAO');
  if r#>>'{dados,id}' is distinct from nota::text or r#>>'{dados,drive_file_id}' <> 'drive-fiscal-familia-ficticio'
    then raise exception 'NF_IDEMPOTENCIA %', r; end if;
  r := pg_temp.fnf_rpc(f, sf, 'api.registrar_nota_fiscal', familia || jsonb_build_object('digest_idempotencia', repeat('b',43)));
  if r#>>'{erro,codigo}' is distinct from 'conflito_idempotencia' then raise exception 'NF_CONFLITO %', r; end if;

  r := familia - 'recebimento_id' || jsonb_build_object('drive_file_id', 'sem-recebimento-ficticio', 'chave_idempotencia', 'nota-sem-recebimento');
  perform pg_temp.fr_ok(pg_temp.fnf_rpc(a, sa, 'api.reservar_anexo_nota_fiscal', r), 'NF_RESERVA_SEM_RECEBIMENTO');
  perform pg_temp.fr_ok(pg_temp.fnf_rpc(a, sa, 'api.registrar_nota_fiscal', r), 'NF_SEM_RECEBIMENTO');
  profissional := familia - array['cobranca_id', 'recebimento_id'] || jsonb_build_object(
    'tipo', 'recibo_profissional', 'turno_id', turno, 'chave_idempotencia', 'nota-fixture-profissional',
    'drive_file_id', 'drive-fiscal-profissional-ficticio');
  r := pg_temp.fnf_rpc(a, sa, 'api.registrar_nota_fiscal', profissional);
  if r#>>'{erro,codigo}' is distinct from 'nao_encontrado' then raise exception 'NF_TURNO_SEM_VALOR %', r; end if;
  insert into financeiro.valor_acordado_turno(id, profissional_usuario_id, valor_turno_centavos, vigencia, motivo_cifrado, autor_usuario_id)
    values(gen_random_uuid(), '61000000-0000-4000-8000-00000000000c', 200000, '[2026-11-01,2026-12-01)', pg_temp.fr_env(), a);
  r := pg_temp.fnf_rpc(a, sa, 'api.registrar_nota_fiscal', profissional ||
    jsonb_build_object('turno_id', '67000000-0000-4000-8000-000000000004'));
  if r#>>'{erro,codigo}' is distinct from 'nao_encontrado' then raise exception 'NF_TURNO_ABERTO %', r; end if;
  perform pg_temp.fr_ok(pg_temp.fnf_rpc(a, sa, 'api.reservar_anexo_nota_fiscal', profissional), 'NF_RESERVA_PROFISSIONAL');
  perform pg_temp.fr_ok(pg_temp.fnf_rpc(a, sa, 'api.registrar_nota_fiscal', profissional), 'NF_RECIBO_PROFISSIONAL');

  lista := jsonb_build_object('competencia', '2026-11-01');
  r := pg_temp.fr_ok(pg_temp.fnf_rpc(f, sf, 'api.listar_notas_fiscais', lista), 'NF_FINANCEIRO_LISTA');
  if jsonb_array_length(r->'dados') <> 3 or r::text like '%drive_file_id%' then raise exception 'NF_LISTA %', r; end if;
  r := pg_temp.fr_ok(pg_temp.fnf_rpc(a, sa, 'api.consultar_anexo_nota_fiscal', jsonb_build_object('nota_id', nota)), 'NF_ADM_ANEXO');
  if r#>>'{dados,drive_file_id}' is distinct from 'drive-fiscal-familia-ficticio'
    or not exists(select 1 from auditoria.evento where request_id = (r->>'fr_req')::uuid
      and ator_usuario_id = a and tipo_objeto = 'nota_fiscal' and objeto_id = nota and resultado = 'permitido')
    then raise exception 'NF_ANEXO_AUDITORIA %', r; end if;

  for pessoa in select * from (values
    ('61000000-0000-4000-8000-00000000000b'::uuid, '62000000-0000-4000-8000-00000000000b'::uuid, 'PROFISSIONAL_MARCADO'),
    ('61000000-0000-4000-8000-00000000000d'::uuid, '62000000-0000-4000-8000-00000000000d'::uuid, 'CM'),
    ('61000000-0000-4000-8000-000000000006'::uuid, '62000000-0000-4000-8000-000000000006'::uuid, 'FAMILIA')
  ) x(id, sid, rotulo) loop
    perform pg_temp.fr_negado(pg_temp.fnf_rpc(pessoa.id, pessoa.sid, 'api.listar_notas_fiscais', lista), pessoa.rotulo);
    r := pg_temp.fnf_rpc(pessoa.id, pessoa.sid, 'api.consultar_anexo_nota_fiscal', jsonb_build_object('nota_id', nota));
    perform pg_temp.fr_negado(r, pessoa.rotulo || '_ANEXO');
    if not exists(select 1 from auditoria.evento where request_id = (r->>'fr_req')::uuid
      and ator_usuario_id = pessoa.id and tipo_objeto = 'nota_fiscal' and objeto_id is null and resultado = 'negado')
      then raise exception 'NF_NEGATIVA_AUDITORIA %', r; end if;
    perform pg_temp.fr_negado(pg_temp.fnf_rpc(pessoa.id, pessoa.sid, 'api.registrar_nota_fiscal', familia), pessoa.rotulo || '_REGISTRO');
  end loop;
  update public.usuario set ativo = false where id = f;
  perform pg_temp.fr_negado(pg_temp.fnf_rpc(f, sf, 'api.consultar_anexo_nota_fiscal',
    jsonb_build_object('nota_id', nota)), 'NF_REVOGADO');
  update public.usuario set ativo = true where id = f;
  if has_table_privilege('authenticated', 'financeiro.nota_fiscal', 'select,insert,update,delete')
    or has_table_privilege('service_role', 'financeiro.nota_fiscal', 'select,insert,update,delete')
    or has_function_privilege('anon','api.financeiro_nota_fiscal_privado(jsonb)','execute')
    or has_function_privilege('service_role','api.financeiro_nota_fiscal_privado(jsonb)','execute')
    or has_column_privilege('ffcmapp_financeiro_nota_owner','cadastro.turno','parametros','select')
    or (select count(*) from financeiro.nota_fiscal) <> 3 then raise exception 'NF_PRIVILEGIOS'; end if;
  begin
    set local role authenticated;
    perform api.financeiro_nota_fiscal_privado('{}'::jsonb);
    raise exception 'NF_ACEITOU_SEM_ATESTADO';
  exception when insufficient_privilege then reset role;
  end;
  raise notice 'J12B_SQL_OK';
end $$;
