begin;
set local lock_timeout = '5s';

-- Jornada #59, 3A. A origem é a concessão confirmada. A troca de default no mesmo
-- DDL transacional distingue vínculos novos dos históricos sem uma fila ou um trigger.
alter table cadastro.acesso_paciente
  add column if not exists projetar_aviso_vinculo boolean not null default false;
alter table cadastro.acesso_paciente alter column projetar_aviso_vinculo set default true;
grant select (id, concedido_em, projetar_aviso_vinculo)
  on cadastro.acesso_paciente to ffcmapp_avisos_owner;

grant select (paciente_id, tarefa_id, versao, responsavel_usuario_id)
  on cadastro.tarefa_atribuicao to ffcmapp_avisos_owner;
drop policy if exists avisos_vinculo_atribuicao on cadastro.tarefa_atribuicao;
create policy avisos_vinculo_atribuicao on cadastro.tarefa_atribuicao
  for select to ffcmapp_avisos_owner
  using (exists (select 1 from cadastro.acesso_paciente a
    where a.paciente_id = tarefa_atribuicao.paciente_id
      and a.usuario_id = (select auth_privado.uid()) and a.revogada_em is null));

-- O Plano #353 vem antes da 3A na integração. Preserva a expressão instalada
-- como um operando inteiro, inclusive os tipos familiares acrescentados pelo Plano.
do $$
declare
  expressao text;
  comentario text;
  validado boolean;
begin
  select pg_get_expr(c.conbin, c.conrelid), obj_description(c.oid, 'pg_constraint'), c.convalidated
    into strict expressao, comentario, validado
    from pg_constraint c
    where c.conrelid = 'cadastro.aviso_leitura'::regclass
      and c.conname = 'aviso_leitura_tipo_check' and c.contype = 'c';
  if position(quote_literal('vinculo_profissional') in expressao) = 0 then
    alter table cadastro.aviso_leitura drop constraint aviso_leitura_tipo_check;
    execute format('alter table cadastro.aviso_leitura add constraint aviso_leitura_tipo_check
      check ((%s) or tipo = %L)', expressao, 'vinculo_profissional');
    execute format('comment on constraint aviso_leitura_tipo_check on cadastro.aviso_leitura is %L',
      jsonb_build_object('expressao_anterior', expressao, 'comentario_anterior', comentario,
        'validado_anterior', validado)::text);
  end if;
end $$;

-- O recorte v2 nasce da mesma projeção. O leitor legado continua na função instalada.
do $$
declare
  projecao text;
  operacao text := pg_get_functiondef('operacao.avisos_privada(jsonb)'::regprocedure);
  origem constant text := $trecho$  union all select * from relato$trecho$;
  campos constant text := $trecho$'lido', m.lido, 'motivo', m.motivo)$trecho$;
  tipo constant text := $trecho$'sinal_atencao_operacional', 'relato_em_atencao'$trecho$;
  entrada constant text := $trecho$'chave_idempotencia', 'digest_idempotencia', 'atestado'] <> '{}'::jsonb$trecho$;
  listar constant text := $trecho$if e - array['request_id', 'atestado'] <> '{}'::jsonb then$trecho$;
  consulta constant text := 'cadastro.avisos_pessoa(ator)';
  consulta_versionada constant text := $trecho$(case when e ? 'tarefas_disponiveis'
        then cadastro.avisos_pessoa(ator, (e->>'tarefas_disponiveis')::boolean)
        else cadastro.avisos_pessoa(ator) end)$trecho$;
begin
  if to_regprocedure('cadastro.avisos_pessoa(uuid,boolean)') is null then
    select prosrc into strict projecao from pg_proc where oid = 'cadastro.avisos_pessoa(uuid)'::regprocedure;
    if length(projecao) - length(replace(projecao, origem, '')) <> length(origem)
      or length(projecao) - length(replace(projecao, campos, '')) <> length(campos) then
      raise exception 'PROJECAO_AVISOS_DIVERGENTE';
    end if;
    projecao := replace(projecao, origem, origem || $trecho$
  union all
  select a.paciente_id, a.usuario_id, false,
    'vinculo_profissional', 'vinculo:' || a.id::text, a.concedido_em, null::text
  from cadastro.acesso_paciente a
  join public.usuario u on u.id = a.usuario_id
  where a.usuario_id = p_usuario and p_usuario = (select auth_privado.uid())
    and a.revogada_em is null and a.projetar_aviso_vinculo
    and u.ativo and u.perfil = 'profissional'$trecho$);
    projecao := replace(projecao, campos, campos || $trecho$
      || case when m.tipo = 'vinculo_profissional' then jsonb_build_object(
        'destino_vinculo', case when p_tarefas_disponiveis and exists (
          select 1 from (
            select distinct on (t.tarefa_id) t.responsavel_usuario_id
            from cadastro.tarefa_atribuicao t
            where t.paciente_id = m.paciente_id
            order by t.tarefa_id, t.versao desc
          ) vigente where vigente.responsavel_usuario_id = p_usuario
        ) then 'tarefas' else 'visao' end
      ) else '{}'::jsonb end$trecho$);
    execute format('create function cadastro.avisos_pessoa(p_usuario uuid, p_tarefas_disponiveis boolean)
      returns jsonb language sql stable security invoker set search_path = %L as %L', '', projecao);
  end if;
  if position('tarefas_disponiveis' in operacao) = 0 then
    if length(operacao) - length(replace(operacao, tipo, '')) <> length(tipo)
      or length(operacao) - length(replace(operacao, entrada, '')) <> length(entrada)
      or length(operacao) - length(replace(operacao, listar, '')) <> length(listar)
      or length(operacao) - length(replace(operacao, consulta, '')) <> 2 * length(consulta) then
      raise exception 'MARCACAO_AVISOS_DIVERGENTE';
    end if;
    operacao := replace(operacao, tipo, tipo || $trecho$, 'vinculo_profissional'$trecho$ ||
      $trecho$)
      or (tipo = 'vinculo_profissional' and not (e ? 'tarefas_disponiveis')$trecho$);
    operacao := replace(operacao, entrada,
      $trecho$'chave_idempotencia', 'digest_idempotencia', 'atestado', 'tarefas_disponiveis'] <> '{}'::jsonb
    or (e ? 'tarefas_disponiveis' and jsonb_typeof(e->'tarefas_disponiveis') is distinct from 'boolean')$trecho$);
    operacao := replace(operacao, listar,
      $trecho$if e - array['request_id', 'atestado', 'tarefas_disponiveis'] <> '{}'::jsonb then$trecho$);
    execute replace(operacao, consulta, consulta_versionada);
  end if;
end $$;

revoke all on function cadastro.avisos_pessoa(uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function cadastro.avisos_pessoa(uuid, boolean) to ffcmapp_avisos_owner;

commit;
