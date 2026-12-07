\set ON_ERROR_STOP on
-- Decisão de 07/12/2026: a "Linha de base sugerida" dos modelos vira "Situação inicial
-- sugerida". Prova a migração de dados (versão nova, anteriores intactas, arquivamento e
-- revisão preservados, sem perda de texto) e a leitura por perfil depois dela.
\ir acessos_gerenciados_local.sql
\ir ../migrations/20261126100000_substituicao_case_manager.sql
\ir ../migrations/20261212100000_modelos_plano.sql

-- Modelos no formato anterior, gravados antes da migração.
create temp table modelos_antes as select * from cadastro.modelo_plano;
insert into cadastro.modelo_plano (id, versao, conteudo, arquivado) values
  -- A: revisado, dois objetivos, um com linha de base e resultado, outro sem medida.
  ('a1000000-0000-4000-8000-000000000001', 1, '{"nome":"Modelo A","revisado":true,
    "objetivos":[{"descricao":"Sair de casa","area":"Autonomia","indicador":"Saídas registradas",
      "medida":{"linhaBase":"Sai 0 vezes por semana","resultadoEsperado":"2 vezes por semana"}},
      {"descricao":"Organizar rotina","area":"Rotina"}],
    "tarefas":[{"descricao":"Combinar horários"}]}', false),
  -- B: arquivado, objetivo só com linha de base (a medida some).
  ('a1000000-0000-4000-8000-000000000002', 1, '{"nome":"Modelo B","revisado":true,
    "objetivos":[{"descricao":"Dormir melhor","area":"Sono","medida":{"linhaBase":"Dorme 4 horas"}}],
    "tarefas":[{"descricao":"Registrar sono"}]}', true),
  -- C: pendente de revisão com linha de base em duas versões; só a última vira nova versão.
  ('a1000000-0000-4000-8000-000000000003', 1, '{"nome":"Modelo C","revisado":false,
    "objetivos":[{"descricao":"Velho","area":"X","medida":{"linhaBase":"Antiga"}}],
    "tarefas":[{"descricao":"T"}]}', false),
  ('a1000000-0000-4000-8000-000000000003', 2, '{"nome":"Modelo C","revisado":false,
    "objetivos":[{"descricao":"Comer sozinho","area":"Alimentação","medida":{"linhaBase":"Com ajuda total"}}],
    "tarefas":[{"descricao":"T"}]}', false),
  -- D: a linha de base existia só na versão 1; a vigente já não tem. Nada muda.
  ('a1000000-0000-4000-8000-000000000004', 1, '{"nome":"Modelo D","revisado":true,
    "objetivos":[{"descricao":"Antigo","area":"Y","medida":{"linhaBase":"Retirada depois"}}],
    "tarefas":[{"descricao":"T"}]}', false),
  ('a1000000-0000-4000-8000-000000000004', 2, '{"nome":"Modelo D","revisado":true,
    "objetivos":[{"descricao":"Atual","area":"Y","medida":{"resultadoEsperado":"Meta"}}],
    "tarefas":[{"descricao":"T"}]}', false);
create temp table versoes_antes as select * from cadastro.modelo_plano;

\ir ../migrations/20261215400000_modelos_plano_situacao_inicial.sql

begin;
create function pg_temp.pedir_modelos(sid uuid, operacao text, entrada jsonb) returns jsonb
language plpgsql as $$
declare
  req uuid := gen_random_uuid();
  resposta jsonb;
begin
  if operacao in ('criar','editar','arquivar') then
    entrada := public.acessos_assinar_fixture(entrada || jsonb_build_object('request_id', req),
      'api.modelos_plano.' || operacao);
  end if;
  set local role authenticated;
  resposta := api.modelos_plano(sid, req, operacao, entrada);
  reset role;
  return resposta;
end $$;

do $$
declare
  admin constant uuid := '11000000-0000-4000-8000-000000000001';
  sid_admin constant uuid := '22000000-0000-4000-8000-000000000001';
  caso_a constant uuid := '44000000-0000-4000-8000-000000000001';
  caso_b constant uuid := '44000000-0000-4000-8000-000000000002';
  modelo_a constant uuid := 'a1000000-0000-4000-8000-000000000001';
  modelo_b constant uuid := 'a1000000-0000-4000-8000-000000000002';
  modelo_c constant uuid := 'a1000000-0000-4000-8000-000000000003';
  modelo_d constant uuid := 'a1000000-0000-4000-8000-000000000004';
  negado constant text := 'sem_permissao';
  cm uuid;
  outro uuid;
  prof uuid;
  familia uuid;
  sid_cm uuid := gen_random_uuid();
  sid_outro uuid := gen_random_uuid();
  sid_prof uuid := gen_random_uuid();
  sid_familia uuid := gen_random_uuid();
  auditoria uuid;
  resposta jsonb;
  membro record;
begin
  -- Migração de dados.
  if (select count(*) from cadastro.modelo_plano) <> (select count(*) from versoes_antes) + 3 then
    raise exception 'MIGRACAO_DEVIA_CRIAR_TRES_VERSOES';
  end if;
  -- Nenhuma versão existente foi reescrita (os três exemplos da B6, A1, B1, C1, C2, D1, D2).
  if exists (select 1 from versoes_antes a left join cadastro.modelo_plano m using (id, versao)
      where m.conteudo is distinct from a.conteudo or m.arquivado is distinct from a.arquivado)
    or exists (select 1 from cadastro.modelo_plano m where m.id in (select id from modelos_antes)
      and (m.id, m.versao) not in (select id, versao from modelos_antes)) then
    raise exception 'VERSAO_ANTERIOR_REESCRITA';
  end if;
  if (select conteudo->'objetivos' from cadastro.modelo_plano where id = modelo_a and versao = 2)
      is distinct from '[{"descricao":"Sair de casa","area":"Autonomia","indicador":"Saídas registradas",
        "situacaoInicial":"Sai 0 vezes por semana","medida":{"resultadoEsperado":"2 vezes por semana"}},
        {"descricao":"Organizar rotina","area":"Rotina"}]'::jsonb
    or (select conteudo - 'objetivos' from cadastro.modelo_plano where id = modelo_a and versao = 2)
      is distinct from (select conteudo - 'objetivos' from versoes_antes where id = modelo_a)
    or (select arquivado from cadastro.modelo_plano where id = modelo_a and versao = 2) then
    raise exception 'MODELO_A_MAL_MIGRADO';
  end if;
  if (select conteudo->'objetivos' from cadastro.modelo_plano where id = modelo_b and versao = 2)
      is distinct from '[{"descricao":"Dormir melhor","area":"Sono","situacaoInicial":"Dorme 4 horas"}]'::jsonb
    or not (select arquivado from cadastro.modelo_plano where id = modelo_b and versao = 2) then
    raise exception 'MODELO_B_MAL_MIGRADO';
  end if;
  if (select conteudo from cadastro.modelo_plano where id = modelo_c and versao = 3)
      is distinct from '{"nome":"Modelo C","revisado":false,"tarefas":[{"descricao":"T"}],
        "objetivos":[{"descricao":"Comer sozinho","area":"Alimentação","situacaoInicial":"Com ajuda total"}]}'::jsonb
    or exists (select 1 from cadastro.modelo_plano where id = modelo_d and versao = 3) then
    raise exception 'ULTIMA_VERSAO_IGNORADA';
  end if;
  if not (select relforcerowsecurity from pg_class where oid = 'cadastro.modelo_plano'::regclass) then
    raise exception 'RLS_FORCADA_NAO_RESTAURADA';
  end if;

  -- Leitura por perfil depois da migração.
  select usuario_id into strict cm from acessos_contas_fixture where funcao = 'case_manager' and metodo = 'interno';
  select usuario_id into strict outro from acessos_contas_fixture where funcao = 'case_manager' and metodo = 'google_workspace';
  select usuario_id into strict prof from acessos_contas_fixture where funcao = 'profissional' and metodo = 'interno';
  select usuario_id into strict familia from acessos_contas_fixture where funcao = 'familia' and metodo = 'interno';
  insert into identidade.configuracao_sistema (id,chave,valor,tipo,rotulo,exposicao)
    values (gen_random_uuid(),'ffcm.plano.ativo','true','booleano','Plano fictício','servidor')
    on conflict (chave) do update set valor = excluded.valor;
  insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
    values (gen_random_uuid(),admin,'api.editar_paciente','paciente',caso_a,'permitido',gen_random_uuid())
    returning id into auditoria;
  insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
    values (gen_random_uuid(),caso_a,1,'ativo',cm,auditoria,admin);
  for membro in select * from (values
    (cm,sid_cm,'password',caso_a), (outro,sid_outro,'oauth',caso_b),
    (prof,sid_prof,'password',caso_a), (familia,sid_familia,'password',caso_a)
  ) as c(ator,sid,metodo,paciente) loop
    insert into auth.sessions values (membro.sid,membro.ator,null);
    insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
      values (gen_random_uuid(),membro.paciente,membro.ator,admin,public.acessos_envelope_fixture())
      on conflict do nothing;
    perform public.acessos_claims_fixture(membro.ator,membro.sid,membro.metodo);
    set local role authenticated;
    resposta := case when membro.metodo = 'password' then api.admitir_sessao_interna_nativa(gen_random_uuid())
      else api.admitir_sessao_nativa(gen_random_uuid()) end;
    reset role;
    if resposta#>>'{usuario,id}' is distinct from membro.ator::text then raise exception 'FIXTURE_SEM_SESSAO: %', resposta; end if;
  end loop;

  -- Administradora: vê a versão nova de todos, inclusive o arquivado, sem linha de base.
  perform public.acessos_claims_fixture(admin,sid_admin,'oauth');
  resposta := pg_temp.pedir_modelos(sid_admin,'listar','{}');
  if resposta::text like '%linhaBase%'
    or (select x->>'versao' from jsonb_array_elements(resposta) x where x->>'id' = modelo_b::text) <> '2'
    or (select x#>>'{objetivos,0,situacaoInicial}' from jsonb_array_elements(resposta) x
      where x->>'id' = modelo_a::text) <> 'Sai 0 vezes por semana' then
    raise exception 'ADMIN_LISTAGEM_POS_MIGRACAO: %', resposta;
  end if;
  -- A Administradora segue editando com o campo novo.
  resposta := pg_temp.pedir_modelos(sid_admin,'editar',jsonb_build_object('id',modelo_a,'versao',2,
    'modelo',(select conteudo from cadastro.modelo_plano where id = modelo_a and versao = 2)));
  if resposta->>'versao' is distinct from '3' then raise exception 'ADMIN_EDICAO_POS_MIGRACAO: %', resposta; end if;

  -- Profissional: só os revisados e não arquivados (A e D e nenhum exemplo pendente).
  perform public.acessos_claims_fixture(prof,sid_prof,'password');
  resposta := pg_temp.pedir_modelos(sid_prof,'listar','{}');
  if (select array_agg(x->>'id' order by x->>'id') from jsonb_array_elements(resposta) x)
      is distinct from array[modelo_a::text, modelo_d::text]
    or resposta::text like '%linhaBase%' then
    raise exception 'PROFISSIONAL_LISTAGEM_POS_MIGRACAO: %', resposta;
  end if;
  if pg_temp.pedir_modelos(sid_prof,'editar',jsonb_build_object('id',modelo_a,'versao',3,
      'modelo',(select conteudo from cadastro.modelo_plano where id = modelo_a and versao = 3)))#>>'{erro,codigo}'
      is distinct from negado then
    raise exception 'PROFISSIONAL_EDITOU_MODELO';
  end if;

  -- CM do caso aplica a versão vigente com a situação inicial sugerida; versão anterior é obsoleta.
  perform public.acessos_claims_fixture(cm,sid_cm,'password');
  resposta := pg_temp.pedir_modelos(sid_cm,'rascunho',jsonb_build_object('id',modelo_a,'versao',3,'paciente_id',caso_a));
  if resposta#>>'{objetivos,0,situacaoInicial}' is distinct from 'Sai 0 vezes por semana'
    or resposta::text like '%linhaBase%' then
    raise exception 'CM_RASCUNHO_POS_MIGRACAO: %', resposta;
  end if;
  if pg_temp.pedir_modelos(sid_cm,'rascunho',jsonb_build_object('id',modelo_a,'versao',1,'paciente_id',caso_a))#>>'{erro,codigo}'
      is distinct from 'conflito_versao'
    or pg_temp.pedir_modelos(sid_cm,'rascunho',jsonb_build_object('id',modelo_b,'versao',2,'paciente_id',caso_a))#>>'{erro,codigo}'
      is distinct from 'nao_encontrado' then
    raise exception 'CM_APLICOU_VERSAO_OBSOLETA_OU_ARQUIVADA';
  end if;

  -- CM de outro caso e Família continuam recusados.
  perform public.acessos_claims_fixture(outro,sid_outro,'oauth');
  if pg_temp.pedir_modelos(sid_outro,'rascunho',jsonb_build_object('id',modelo_a,'versao',3,'paciente_id',caso_a))#>>'{erro,codigo}'
      is distinct from negado then
    raise exception 'OUTRO_CM_APLICOU';
  end if;
  perform public.acessos_claims_fixture(familia,sid_familia,'password');
  if pg_temp.pedir_modelos(sid_familia,'listar','{}')#>>'{erro,codigo}' is distinct from negado
    or pg_temp.pedir_modelos(sid_familia,'rascunho',jsonb_build_object('id',modelo_a,'versao',3,'paciente_id',caso_a))#>>'{erro,codigo}'
      is distinct from negado then
    raise exception 'FAMILIA_ACESSOU_MODELOS';
  end if;
end $$;
rollback;
