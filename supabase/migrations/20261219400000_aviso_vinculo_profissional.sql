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

grant select (chave, tipo, valor) on identidade.configuracao_sistema to ffcmapp_avisos_owner;
drop policy if exists avisos_vinculo_config on identidade.configuracao_sistema;
create policy avisos_vinculo_config on identidade.configuracao_sistema
  for select to ffcmapp_avisos_owner using (chave = 'ffcm.tarefas.ativas');

-- O Plano #353 vem antes da 3A na integração. Preserva a expressão instalada
-- como um operando inteiro, inclusive os tipos familiares acrescentados pelo Plano.
do $$
declare
  expressao text;
begin
  select pg_get_expr(c.conbin, c.conrelid) into strict expressao
    from pg_constraint c
    where c.conrelid = 'cadastro.aviso_leitura'::regclass
      and c.conname = 'aviso_leitura_tipo_check' and c.contype = 'c';
  if position(quote_literal('vinculo_profissional') in expressao) = 0 then
    alter table cadastro.aviso_leitura drop constraint aviso_leitura_tipo_check;
    execute format('alter table cadastro.aviso_leitura add constraint aviso_leitura_tipo_check
      check ((%s) or tipo = %L)', expressao, 'vinculo_profissional');
  end if;
end $$;

-- Preserva a função instalada, seus grants e a ordenação e contagem de todos os avisos.
-- Aplica somente três extensões locais e falha se as âncoras da versão esperada divergirem.
do $$
declare
  projecao text := pg_get_functiondef('cadastro.avisos_pessoa(uuid)'::regprocedure);
  operacao text := pg_get_functiondef('operacao.avisos_privada(jsonb)'::regprocedure);
  origem constant text := $trecho$  union all select * from relato$trecho$;
  campos constant text := $trecho$'lido', m.lido, 'motivo', m.motivo)$trecho$;
  tipo constant text := $trecho$'sinal_atencao_operacional', 'relato_em_atencao'$trecho$;
begin
  if position('origem_aviso_vinculo' in projecao) = 0 then
    if length(projecao) - length(replace(projecao, origem, '')) <> length(origem)
      or length(projecao) - length(replace(projecao, campos, '')) <> length(campos) then
      raise exception 'PROJECAO_AVISOS_DIVERGENTE';
    end if;
    projecao := replace(projecao, origem, origem || $trecho$
  -- inicio origem_aviso_vinculo
  union all
  select a.paciente_id, a.usuario_id, false,
    'vinculo_profissional', 'vinculo:' || a.id::text, a.concedido_em, null::text
  from cadastro.acesso_paciente a
  join public.usuario u on u.id = a.usuario_id
  where a.usuario_id = p_usuario and p_usuario = (select auth_privado.uid())
    and a.revogada_em is null and a.projetar_aviso_vinculo
    and u.ativo and u.perfil = 'profissional'
  -- fim origem_aviso_vinculo$trecho$);
    projecao := replace(projecao, campos, campos || $trecho$
      -- inicio destino_aviso_vinculo
      || case when m.tipo = 'vinculo_profissional' then jsonb_build_object(
        'destino_vinculo', case when exists (
          select 1 from identidade.configuracao_sistema c
          where c.chave = 'ffcm.tarefas.ativas' and c.tipo = 'booleano' and c.valor = 'true'::jsonb
        ) and exists (
          select 1 from (
            select distinct on (t.tarefa_id) t.responsavel_usuario_id
            from cadastro.tarefa_atribuicao t
            where t.paciente_id = m.paciente_id
            order by t.tarefa_id, t.versao desc
          ) vigente where vigente.responsavel_usuario_id = p_usuario
        ) then 'tarefas' else 'visao' end
      ) else '{}'::jsonb end
      -- fim destino_aviso_vinculo$trecho$);
    execute projecao;
  end if;
  if position(quote_literal('vinculo_profissional') in operacao) = 0 then
    if length(operacao) - length(replace(operacao, tipo, '')) <> length(tipo) then
      raise exception 'MARCACAO_AVISOS_DIVERGENTE';
    end if;
    execute replace(operacao, tipo, tipo || ', ' || quote_literal('vinculo_profissional'));
  end if;
end $$;

commit;
