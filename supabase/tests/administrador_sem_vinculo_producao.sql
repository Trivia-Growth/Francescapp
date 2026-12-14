-- Administradora edita sem vínculo, com auditoria (20261219960000 e 20261219960100) sobre o
-- ESQUEMA DE PRODUÇÃO restaurado, depois de todas as migrations novas
-- (scripts/local/base-producao.sh; na CI, `verificar-banco`). Tudo numa transação desfeita.
--
-- Decisão do dono de 14/12/2026 e da coordenação (D1 tarefas, D2 atos do CM; D3 plano de crise e
-- D4 turno mantidos). Contas da fixture: Administradora (A, SEM vínculo em nenhum caso), CM
-- responsável do caso 1 (C), Profissional com vínculo não CM (P), Profissional sem vínculo (S),
-- Financeiro (F), Família do caso 1 (M). Caso 2 não tem vínculo de ninguém nem CM.
--   1. Ponto único `cadastro.alcance_edicao_caso` e seus grants.
--   2. Anamnese: a Administradora grava e lê o histórico sem vínculo; sem `pode_editar = false`.
--   3. Tarefas (D1): reserva na barreira e gravação completas pela Administradora.
--   4. Conversão (D1): o caso fica visível ao dono da conversão só para quem gere o caso.
--   5. Contato de coordenação: a Administradora passa o gate do caso.
--   6. Atos do CM (D2): revisão do plano, progresso, relatório mensal (gerar, revisar, publicar,
--      pacote), modelo de plano e pré-anamnese.
--   7. Negativos: Profissional sem vínculo, Profissional não CM, Financeiro e Família seguem recusados.
--   8. Auditoria: evento da Administradora sem vínculo marcado como acesso administrativo, evento de
--      quem tem vínculo não marcado, marcador não forjável, trilha imutável.
--   9. Nenhum vínculo implícito é criado para a Administradora.
-- Dados fictícios; Vault com chave fictícia; Auth com stand-ins.
\set ON_ERROR_STOP on
\c - supabase_admin
begin;
\ir tela_ficha_fixture.sql
update identidade.configuracao_sistema set valor='true'
 where chave in ('ffcm.relatorio_mensal.ativo','ffcm.plano.ativo','ffcm.diario.ativo');

-- Chamada por transporte atestado (entrada + atestado). `app` = como o papel `authenticated`;
-- falso para os executores que a aplicação não alcança diretamente (barreira, histórico).
create function pg_temp.as_transporte(rot text, rpc text, acao text, e jsonb, app boolean default true)
returns jsonb language plpgsql as $$
declare req uuid := gen_random_uuid(); t jsonb; r jsonb;
begin
 perform pg_temp.tf_claims(rot);
 t := pg_temp.tf_assinar(e || jsonb_build_object('request_id', req), acao);
 begin
  if app then set local role authenticated; end if;
  execute format('select api.%I($1)', rpc) into r using t;
  reset role;
 exception when others then
  reset role;
  r := jsonb_build_object('excecao', sqlstate, 'mensagem', sqlerrm);
 end;
 return coalesce(r, 'null'::jsonb) || jsonb_build_object('_req', req);
end $$;

-- Chamada das RPCs (sessão, pedido, operação, comando). `acao` nula = comando sem atestado.
create function pg_temp.as_sessao(rot text, rpc text, op text, e jsonb, acao text default null)
returns jsonb language plpgsql as $$
declare req uuid := gen_random_uuid(); sid uuid; comando jsonb; r jsonb;
begin
 perform pg_temp.tf_claims(rot);
 select a.sid into sid from tf_ator a where a.rotulo = rot;
 comando := case when acao is null then e
  else pg_temp.tf_assinar(e || jsonb_build_object('request_id', req), acao) end;
 begin
  set local role authenticated;
  execute format('select api.%I($1,$2,$3,$4)', rpc) into r using sid, req, op, comando;
  reset role;
 exception when others then
  reset role;
  r := jsonb_build_object('excecao', sqlstate, 'mensagem', sqlerrm);
 end;
 return jsonb_build_object('r', r, '_req', req);
end $$;

-- Código de recusa de uma resposta (nulo quando não há recusa).
create function pg_temp.as_codigo(r jsonb) returns text language sql as $$
 select case when r ? 'excecao' then case when r->>'excecao' = '42501' then 'sem_permissao' else 'excecao:'||(r->>'excecao') end
  else coalesce(r#>>'{erro,codigo}', r->>'erro') end $$;

-- Eventos permitidos do pedido, com o marcador.
create function pg_temp.as_marcas(req uuid) returns boolean[] language sql as $$
 select coalesce(array_agg(distinct ev.acesso_administrativo), '{}')
 from auditoria.evento ev where ev.request_id = req and ev.resultado = 'permitido' and ev.paciente_id is not null $$;

do $$
declare
 a constant uuid := '7f000000-0000-4000-8000-00000000000a';
 c constant uuid := '7f000000-0000-4000-8000-00000000000c';
 s constant uuid := '7f000000-0000-4000-8000-00000000000d';
 f constant uuid := '7f000000-0000-4000-8000-00000000000f';
 m constant uuid := '7f000000-0000-4000-8000-0000000000e1';
 caso1 constant uuid := '7f300000-0000-4000-8000-000000000001';
 caso2 constant uuid := '7f300000-0000-4000-8000-000000000002';
 mes date := date_trunc('month', statement_timestamp() at time zone 'America/Sao_Paulo')::date;
 r jsonb; x jsonb; e jsonb; rot text; reg uuid; tarefa uuid; reserva uuid; modelo uuid; link uuid;
 relatorio jsonb; n integer; negou boolean;
begin
 -- 1. Ponto único ------------------------------------------------------------------------
 if cadastro.alcance_edicao_caso(a, caso1) is distinct from 'administrativo'
  or cadastro.alcance_edicao_caso(a, caso2) is distinct from 'administrativo'
  or cadastro.alcance_edicao_caso(c, caso1) is distinct from 'vinculo'
  or cadastro.alcance_edicao_caso(s, caso1) is not null
  or cadastro.alcance_edicao_caso(f, caso1) is not null
  or cadastro.alcance_edicao_caso(m, caso2) is not null
  or cadastro.alcance_edicao_caso(a, null) is not null then
  raise exception 'ALCANCE_PONTO_UNICO';
 end if;
 foreach rot in array array['anon','authenticated','service_role'] loop
  if has_function_privilege(rot, 'cadastro.alcance_edicao_caso(uuid,uuid)', 'EXECUTE')
   or has_function_privilege(rot, 'cadastro.gere_caso(uuid,uuid)', 'EXECUTE')
   or has_function_privilege(rot, 'auditoria.marcar_acesso_administrativo()', 'EXECUTE') then
   raise exception 'ALCANCE_EXECUCAO_DIRETA: %', rot;
  end if;
 end loop;
 update public.usuario set ativo = false where id = a;
 if cadastro.alcance_edicao_caso(a, caso1) is not null then raise exception 'ALCANCE_ADMIN_INATIVA'; end if;
 update public.usuario set ativo = true where id = a;

 -- 2. Anamnese ----------------------------------------------------------------------------
 reg := gen_random_uuid();
 e := jsonb_build_object('paciente_id', caso2, 'registro_id', reg, 'versao_esperada', 0,
  'chave_idempotencia', gen_random_uuid()::text, 'digest_idempotencia', repeat('a', 43),
  'aad', jsonb_build_object('tabela', 'cadastro.anamnese_versao', 'paciente_id', caso2, 'registro_id', reg,
   'versao', 1, 'campo', 'conteudo', 'formato', 1), 'conteudo', pg_temp.tf_env());
 foreach rot in array array['S','F'] loop
  r := pg_temp.as_transporte(rot, 'anamnese_privada', 'api.gravar_anamnese', e);
  if pg_temp.as_codigo(r) is distinct from 'sem_permissao' then raise exception 'ANAMNESE_GRAVOU_%: %', rot, r; end if;
 end loop;
 r := pg_temp.as_transporte('A', 'anamnese_privada', 'api.gravar_anamnese', e);
 if r->>'ok' is distinct from 'true' then raise exception 'ANAMNESE_ADMIN_NAO_GRAVOU: %', r; end if;
 if not exists (select 1 from cadastro.anamnese_versao v where v.paciente_id = caso2 and v.criado_por_usuario_id = a) then
  raise exception 'ANAMNESE_ADMIN_SEM_VERSAO';
 end if;
 if pg_temp.as_marcas((r->>'_req')::uuid) is distinct from array[true] then
  raise exception 'ANAMNESE_ADMIN_MARCA: %', pg_temp.as_marcas((r->>'_req')::uuid);
 end if;
 r := pg_temp.as_transporte('A', 'anamnese_privada', 'api.ler_anamnese', jsonb_build_object('paciente_id', caso2));
 if r->>'ok' is distinct from 'true' or r ? 'pode_editar' then raise exception 'ANAMNESE_ADMIN_LEITURA: %', r; end if;
 r := pg_temp.as_transporte('A', 'historico_anamnese_privada', 'api.ler_anamnese', jsonb_build_object('paciente_id', caso2), false);
 if r->>'ok' is distinct from 'true' then raise exception 'ANAMNESE_ADMIN_HISTORICO: %', r; end if;
 r := pg_temp.as_transporte('S', 'historico_anamnese_privada', 'api.ler_anamnese', jsonb_build_object('paciente_id', caso2), false);
 if pg_temp.as_codigo(r) is distinct from 'sem_permissao' then raise exception 'ANAMNESE_HISTORICO_SEM_VINCULO: %', r; end if;

 -- 3. Tarefas (D1): reserva na barreira e gravação ---------------------------------------
 foreach rot in array array['S','F'] loop
  r := pg_temp.as_transporte(rot, 'tarefa_barreira_composicao', 'api.reservar_tarefa_cuidado',
   jsonb_build_object('operacao', 'api.reservar_tarefa_cuidado', 'epoca', 1, 'reserva_id', gen_random_uuid(),
    'paciente_id', caso1, 'tarefa_id', gen_random_uuid(), 'versao_esperada', 0), false);
  if pg_temp.as_codigo(r) is distinct from 'sem_permissao' then raise exception 'TAREFA_RESERVOU_%: %', rot, r; end if;
 end loop;
 tarefa := gen_random_uuid(); reserva := gen_random_uuid(); reg := gen_random_uuid();
 r := pg_temp.as_transporte('A', 'tarefa_barreira_composicao', 'api.reservar_tarefa_cuidado',
  jsonb_build_object('operacao', 'api.reservar_tarefa_cuidado', 'epoca', 1, 'reserva_id', reserva,
   'paciente_id', caso1, 'tarefa_id', tarefa, 'versao_esperada', 0), false);
 if r#>>'{dados,estado}' is distinct from 'aberta' then raise exception 'TAREFA_ADMIN_RESERVA: %', r; end if;
 r := pg_temp.as_transporte('A', 'tarefa_cuidado_privado', 'api.gravar_tarefa_cuidado',
  jsonb_build_object('paciente_id', caso1, 'tarefa_id', tarefa, 'registro_id', reg, 'versao_esperada', 0,
   'reserva_id', reserva, 'geracao_reserva', 1, 'chave_idempotencia', 'as-'||gen_random_uuid(),
   'digest_idempotencia', repeat('c', 43), 'conteudo', pg_temp.tf_env(),
   'aad', jsonb_build_object('tabela', 'cadastro.tarefa_cuidado_versao', 'paciente_id', caso1, 'tarefa_id', tarefa,
    'registro_id', reg, 'versao', 1, 'campo', 'conteudo', 'formato', 1)));
 if r->>'ok' is distinct from 'true' then raise exception 'TAREFA_ADMIN_NAO_GRAVOU: %', r; end if;
 if not exists (select 1 from cadastro.tarefa_cuidado_versao v where v.id = reg and v.tarefa_id = tarefa
   and v.criado_por_usuario_id = a) then
  raise exception 'TAREFA_ADMIN_SEM_VERSAO';
 end if;
 if pg_temp.as_marcas((r->>'_req')::uuid) is distinct from array[true] then raise exception 'TAREFA_ADMIN_MARCA'; end if;
 -- O responsável por conta continua exigindo vínculo: a Administradora sem vínculo não é elegível.
 if exists (select 1 from cadastro.tarefa_atribuicao t where t.tarefa_id = tarefa) then
  raise exception 'TAREFA_ATRIBUIDA_IMPLICITAMENTE';
 end if;

 -- 4. Conversão (D1): visibilidade do caso ao dono da conversão ----------------------------
 foreach rot in array array['A','C','S','F'] loop
  perform pg_temp.tf_claims(rot);
  set local role ffcmapp_conversao_diario_tarefa_owner;
  select count(p.id) into n from cadastro.paciente p where p.id = caso1;
  reset role;
  if n <> (case when rot in ('A','C') then 1 else 0 end) then raise exception 'CONVERSAO_VISIBILIDADE_%: %', rot, n; end if;
 end loop;

 -- 5. Contato de coordenação: o gate do caso -------------------------------------------------
 e := jsonb_build_object('paciente_id', caso1, 'tipo', 'evolucao_profissional', 'estado', 'publicado',
  'audiencia', 'equipe', 'versao_esperada', 0, 'area', 'Coordenação do caso', 'atencao', false,
  'retorno_solicitado', false);
 foreach rot in array array['A','S','F'] loop
  perform pg_temp.tf_claims(rot);
  x := pg_temp.tf_assinar(e || jsonb_build_object('request_id', gen_random_uuid()), 'api.gravar_diario');
  begin
   set local role authenticated;
   r := api.registrar_contato_coordenacao(x, null);
   reset role;
  exception when others then
   reset role;
   r := jsonb_build_object('excecao', sqlstate, 'mensagem', sqlerrm);
  end;
  -- A Administradora passa o gate do caso e do Diário; a entrada incompleta é recusada depois.
  if (rot = 'A' and (pg_temp.as_codigo(r) is null or pg_temp.as_codigo(r) = 'sem_permissao'))
   or (rot <> 'A' and pg_temp.as_codigo(r) is distinct from 'sem_permissao') then
   raise exception 'CONTATO_GATE_%: %', rot, r;
  end if;
 end loop;

 -- 6. Atos do CM (D2) ----------------------------------------------------------------------
 -- Revisão do plano: registrar.
 foreach rot in array array['P','S','F'] loop
  x := pg_temp.as_sessao(rot, 'revisao_plano', 'registrar', jsonb_build_object('paciente_id', caso1, 'versao', 0),
   'api.revisao_plano.registrar');
  if pg_temp.as_codigo(x->'r') is distinct from 'sem_permissao' then raise exception 'REVISAO_REGISTROU_%: %', rot, x; end if;
 end loop;
 x := pg_temp.as_sessao('A', 'revisao_plano', 'registrar', jsonb_build_object('paciente_id', caso1, 'versao', 0),
  'api.revisao_plano.registrar');
 if x->'r' ? 'erro' or x->'r' ? 'excecao' or x#>>'{r,pode_registrar}' is distinct from 'true' then
  raise exception 'REVISAO_ADMIN: %', x;
 end if;
 if not exists (select 1 from cadastro.revisao_plano rp where rp.paciente_id = caso1 and rp.ator_usuario_id = a) then
  raise exception 'REVISAO_ADMIN_SEM_REGISTRO';
 end if;
 if pg_temp.as_marcas((x->>'_req')::uuid) is distinct from array[true] then raise exception 'REVISAO_ADMIN_MARCA'; end if;
 x := pg_temp.as_sessao('A', 'revisao_plano', 'consultar', jsonb_build_object('paciente_id', caso2));
 if x#>>'{r,pode_registrar}' is distinct from 'true' then raise exception 'REVISAO_ADMIN_CASO_SEM_CM: %', x; end if;

 -- Progresso dos objetivos: a Administradora passa o gate (o objetivo inexistente é recusado na
 -- validação, depois da revisão aninhada); quem não gere o caso é recusado antes.
 foreach rot in array array['A','P','S'] loop
  perform pg_temp.tf_claims(rot);
  e := jsonb_build_object('paciente_id', caso1, 'versao', 1, 'niveis',
   jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'objetivo_id', gen_random_uuid(), 'nivel', 0)));
  declare
   req uuid := gen_random_uuid();
   sid uuid := (select t.sid from tf_ator t where t.rotulo = rot);
   comando jsonb;
  begin
   comando := pg_temp.tf_assinar(e || jsonb_build_object('request_id', req), 'api.progresso_objetivos.registrar')
    || jsonb_build_object('revisao', pg_temp.tf_assinar(jsonb_build_object('paciente_id', caso1, 'versao', 1,
     'request_id', req), 'api.revisao_plano.registrar'));
   begin
    set local role authenticated;
    r := api.progresso_objetivos(sid, req, 'registrar', comando);
    reset role;
   exception when others then
    reset role;
    r := jsonb_build_object('excecao', sqlstate, 'mensagem', sqlerrm);
   end;
  end;
  if (rot = 'A' and pg_temp.as_codigo(r) is distinct from 'entrada_invalida')
   or (rot <> 'A' and pg_temp.as_codigo(r) is distinct from 'sem_permissao') then
   raise exception 'PROGRESSO_GATE_%: %', rot, r;
  end if;
 end loop;

 -- Relatório mensal: pacote, gerar, revisar e publicar pela Administradora no caso sem CM.
 x := pg_temp.as_sessao('A', 'relatorio_mensal_familia', 'pacote', jsonb_build_object('paciente_id', caso1, 'competencia', mes));
 if x->'r' ? 'erro' or x->'r' ? 'excecao' then raise exception 'RELATORIO_ADMIN_PACOTE: %', x; end if;
 x := pg_temp.as_sessao('A', 'relatorio_mensal_familia', 'listar', jsonb_build_object('paciente_id', caso2));
 if x#>>'{r,pode_gerar}' is distinct from 'true' then raise exception 'RELATORIO_ADMIN_LISTAR: %', x; end if;
 e := jsonb_build_object('paciente_id', caso2, 'competencia', mes, 'versao', 0, 'registro_id', gen_random_uuid(),
  'conteudo', pg_temp.tf_env(), 'origem', 'compilacao', 'modelo', null, 'versao_prompt', 'compilacao-1', 'itens', 1);
 foreach rot in array array['P','S','F'] loop
  x := pg_temp.as_sessao(rot, 'relatorio_mensal_familia', 'gerar', e || jsonb_build_object('paciente_id', caso1),
   'api.relatorio_mensal.gerar');
  if pg_temp.as_codigo(x->'r') is distinct from 'sem_permissao' then raise exception 'RELATORIO_GEROU_%: %', rot, x; end if;
 end loop;
 x := pg_temp.as_sessao('A', 'relatorio_mensal_familia', 'gerar', e, 'api.relatorio_mensal.gerar');
 if x#>>'{r,estado}' is distinct from 'rascunho' then raise exception 'RELATORIO_ADMIN_GERAR: %', x; end if;
 if pg_temp.as_marcas((x->>'_req')::uuid) is distinct from array[true] then raise exception 'RELATORIO_ADMIN_MARCA'; end if;
 x := pg_temp.as_sessao('A', 'relatorio_mensal_familia', 'revisar', e || jsonb_build_object('versao', 1,
  'registro_id', gen_random_uuid()), 'api.relatorio_mensal.revisar');
 if x#>>'{r,estado}' is distinct from 'revisado' then raise exception 'RELATORIO_ADMIN_REVISAR: %', x; end if;
 x := pg_temp.as_sessao('A', 'relatorio_mensal_familia', 'publicar', jsonb_build_object('paciente_id', caso2,
  'competencia', mes, 'versao', 2), 'api.relatorio_mensal.publicar');
 if x#>>'{r,estado}' is distinct from 'publicado' then raise exception 'RELATORIO_ADMIN_PUBLICAR: %', x; end if;

 -- Modelo de plano aplicado ao caso.
 modelo := gen_random_uuid();
 insert into cadastro.modelo_plano (id, versao, conteudo, arquivado)
  values (modelo, 1, '{"revisado":true,"objetivos":[],"tarefas":[]}'::jsonb, false);
 foreach rot in array array['P','S'] loop
  x := pg_temp.as_sessao(rot, 'modelos_plano', 'rascunho', jsonb_build_object('id', modelo, 'versao', 1, 'paciente_id', caso1));
  if pg_temp.as_codigo(x->'r') is distinct from 'sem_permissao' then raise exception 'MODELO_APLICOU_%: %', rot, x; end if;
 end loop;
 foreach rot in array array['A','C'] loop
  x := pg_temp.as_sessao(rot, 'modelos_plano', 'rascunho', jsonb_build_object('id', modelo, 'versao', 1, 'paciente_id', caso1));
  if x#>>'{r,id}' is distinct from modelo::text then raise exception 'MODELO_RASCUNHO_%: %', rot, x; end if;
 end loop;

 -- Pré-anamnese.
 foreach rot in array array['P','S','F'] loop
  r := pg_temp.as_transporte(rot, 'pre_anamnese_cm', 'pre_anamnese.listar',
   jsonb_build_object('acao', 'listar', 'paciente_id', caso1));
  if pg_temp.as_codigo(r) not in ('sem_permissao', 'nao_autenticado') then raise exception 'PRE_ANAMNESE_%: %', rot, r; end if;
 end loop;
 r := pg_temp.as_transporte('A', 'pre_anamnese_cm', 'pre_anamnese.listar', jsonb_build_object('acao', 'listar', 'paciente_id', caso1));
 if r->'links' is distinct from '[]'::jsonb then raise exception 'PRE_ANAMNESE_ADMIN_LISTAR: %', r; end if;
 link := gen_random_uuid();
 r := pg_temp.as_transporte('A', 'pre_anamnese_cm', 'pre_anamnese.emitir',
  jsonb_build_object('acao', 'emitir', 'paciente_id', caso1, 'id', link, 'digest', repeat('7', 64)));
 if r->>'id' is distinct from link::text then raise exception 'PRE_ANAMNESE_ADMIN_EMITIR: %', r; end if;
 if not exists (select 1 from cadastro.pre_anamnese_link l where l.id = link and l.emitido_por = a) then
  raise exception 'PRE_ANAMNESE_ADMIN_SEM_LINK';
 end if;
 if not exists (select 1 from auditoria.evento ev where ev.request_id = (r->>'_req')::uuid
   and ev.acao = 'pre_anamnese.emitir' and ev.resultado = 'permitido' and ev.acesso_administrativo) then
  raise exception 'PRE_ANAMNESE_ADMIN_MARCA';
 end if;
 r := pg_temp.as_transporte('A', 'pre_anamnese_cm', 'pre_anamnese.revogar',
  jsonb_build_object('acao', 'revogar', 'paciente_id', caso1, 'id', link));
 if r->>'revogado' is distinct from 'true' then raise exception 'PRE_ANAMNESE_ADMIN_REVOGAR: %', r; end if;

 -- 8. Auditoria ----------------------------------------------------------------------------
 -- Quem tem vínculo não é marcado, mesmo no mesmo caso.
 x := pg_temp.as_sessao('C', 'relatorio_mensal_familia', 'listar', jsonb_build_object('paciente_id', caso1));
 if x->'r' ? 'erro' or pg_temp.as_marcas((x->>'_req')::uuid) is distinct from array[false] then
  raise exception 'MARCA_CM_VINCULADO: %', x;
 end if;
 -- Recusas da Administradora também levam o marcador quando há caso; evento sem caso, nunca.
 insert into auditoria.evento (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id, acesso_administrativo)
  values ('7fa00000-0000-4000-8000-000000000001', a, 'prova.forja', 'paciente', caso2, 'permitido', gen_random_uuid(), false),
   ('7fa00000-0000-4000-8000-000000000002', c, 'prova.forja', 'paciente', caso1, 'permitido', gen_random_uuid(), true),
   ('7fa00000-0000-4000-8000-000000000003', a, 'prova.forja', 'configuracao', null, 'permitido', gen_random_uuid(), true);
 if (select array_agg(ev.acesso_administrativo order by ev.id) from auditoria.evento ev
     where ev.id::text like '7fa00000-%') is distinct from array[true, false, false] then
  raise exception 'MARCA_FORJAVEL';
 end if;
 negou := false;
 begin
  update auditoria.evento set acesso_administrativo = false where id = '7fa00000-0000-4000-8000-000000000001';
 exception when others then negou := true;
 end;
 if not negou then raise exception 'TRILHA_MUTAVEL'; end if;
 negou := false;
 begin
  delete from auditoria.evento where id = '7fa00000-0000-4000-8000-000000000001';
 exception when others then negou := true;
 end;
 if not negou then raise exception 'TRILHA_APAGAVEL'; end if;

 -- 9. Nenhum vínculo implícito -------------------------------------------------------------
 if exists (select 1 from cadastro.acesso_paciente ap where ap.usuario_id = a) then
  raise exception 'VINCULO_IMPLICITO_DA_ADMINISTRADORA';
 end if;
 raise notice 'ADMINISTRADOR_SEM_VINCULO_EDICAO_E_AUDITORIA_OK';
end $$;
rollback;
