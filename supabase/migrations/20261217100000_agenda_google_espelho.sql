-- Item 38. Projeção privada do estado vigente da Agenda para a conta institucional.
begin;
set local lock_timeout = '5s';

create role ffcmapp_agenda_espelho_owner nologin noinherit nobypassrls;
create role ffcmapp_agenda_espelho_executor nologin noinherit nobypassrls;
grant ffcmapp_agenda_espelho_owner to current_user with inherit false, set true;
grant usage, create on schema operacao to ffcmapp_agenda_espelho_owner;
grant usage on schema public, cadastro, identidade to ffcmapp_agenda_espelho_owner;
grant usage on schema operacao to ffcmapp_agenda_espelho_executor;

grant select (id, ativo, perfil) on public.usuario to ffcmapp_agenda_espelho_owner;
grant select (id, estado, usuario_id, email_cifrado, perfil, metodo) on identidade.concessao_equipe
  to ffcmapp_agenda_espelho_owner;
grant select (usuario_id, estado, concessao_id, funcao, metodo) on identidade.acesso_gerenciado to ffcmapp_agenda_espelho_owner;
grant select (usuario_id, paciente_id, revogada_em) on cadastro.acesso_paciente to ffcmapp_agenda_espelho_owner;
grant select (id, nome_cifrado, nome_preferencia_cifrado, versao) on cadastro.paciente to ffcmapp_agenda_espelho_owner;
grant select (compromisso_id, paciente_id, versao, profissional_usuario_id, inicio, fim, tipo, modalidade, situacao)
  on cadastro.compromisso_caso_versao to ffcmapp_agenda_espelho_owner;
grant select (escala_id, paciente_id, versao, profissional_previsto_usuario_id, profissional_assumiu_usuario_id,
  inicio_previsto, fim_previsto) on cadastro.turno_escala_versao to ffcmapp_agenda_espelho_owner;
create policy agenda_espelho_usuario on public.usuario for select to ffcmapp_agenda_espelho_owner using (true);
create policy agenda_espelho_concessao on identidade.concessao_equipe for select to ffcmapp_agenda_espelho_owner using (true);
create policy agenda_espelho_acesso on identidade.acesso_gerenciado for select to ffcmapp_agenda_espelho_owner using (true);
create policy agenda_espelho_vinculo on cadastro.acesso_paciente for select to ffcmapp_agenda_espelho_owner using (true);
create policy agenda_espelho_paciente on cadastro.paciente for select to ffcmapp_agenda_espelho_owner using (true);
create policy agenda_espelho_compromisso on cadastro.compromisso_caso_versao for select to ffcmapp_agenda_espelho_owner using (true);
create policy agenda_espelho_escala on cadastro.turno_escala_versao for select to ffcmapp_agenda_espelho_owner using (true);

select set_config('ffcmapp.espelho_migrador', current_user, true);
set local role ffcmapp_agenda_espelho_owner;

create table operacao.agenda_espelho_profissional (
  usuario_id uuid primary key,
  agenda_id text check (length(agenda_id) between 1 and 300 and agenda_id <> 'primary'),
  concessao_compartilhada uuid,
  suspender boolean not null default false,
  pendente_em timestamptz default clock_timestamp(),
  tentativas integer not null default 0 check (tentativas between 0 and 20),
  revogacao_desde timestamptz,
  ultimo_resultado text not null default 'pendente' check (ultimo_resultado in
    ('pendente','confirmado','provedor_indisponivel','resultado_incerto','payload_invalido','prazo_antes_envio'))
);
create index agenda_espelho_pendentes_idx on operacao.agenda_espelho_profissional (suspender desc, pendente_em, usuario_id)
  where pendente_em is not null;

-- O registro existe antes da chamada externa, inclusive se a resposta for perdida.
create table operacao.agenda_espelho_item (
  usuario_id uuid not null references operacao.agenda_espelho_profissional (usuario_id),
  origem text not null check (origem in ('compromisso', 'turno')),
  item_id uuid not null,
  paciente_id uuid not null,
  versao_enviada integer,
  primary key (usuario_id, origem, item_id)
);
create index agenda_espelho_item_origem_idx on operacao.agenda_espelho_item (origem, item_id);
create index agenda_espelho_item_caso_idx on operacao.agenda_espelho_item (usuario_id, paciente_id);

-- Uma nova concessão de caso durante a limpeza não elimina a obrigação anterior.
create table operacao.agenda_espelho_limpeza (
  usuario_id uuid not null references operacao.agenda_espelho_profissional (usuario_id),
  paciente_id uuid not null,
  primary key (usuario_id, paciente_id)
);

-- Sem FK para a fila: o executor confirma esta intenção em outra transação enquanto
-- o trabalho detém FOR UPDATE na linha do profissional. Nada clínico passa por este registro.
create table operacao.agenda_espelho_mutacao (
  usuario_id uuid primary key,
  tentativa uuid unique not null,
  tarefa jsonb not null check (tarefa->>'acao' in ('criar_agenda', 'enviar', 'compartilhar')),
  observada boolean not null default false,
  preparada_em timestamptz not null default clock_timestamp(),
  iniciada_em timestamptz
);
alter table operacao.agenda_espelho_mutacao enable row level security;
alter table operacao.agenda_espelho_mutacao force row level security;
create policy agenda_espelho_dono on operacao.agenda_espelho_mutacao to ffcmapp_agenda_espelho_owner using (true);

-- A criação inicial aposentada nunca foi vinculada a itens ou ACL do aplicativo.
create table operacao.agenda_espelho_criacao_abandonada (
  usuario_id uuid primary key,
  tentativa uuid unique not null,
  abandonada_em timestamptz not null default clock_timestamp()
);
-- A retomada após DELETE de ACL sem resposta exige decisão sobre a agenda materializada.
create table operacao.agenda_espelho_retirada_acl (
  usuario_id uuid primary key,
  tentativa uuid unique not null,
  iniciada_em timestamptz not null default clock_timestamp()
);
alter table operacao.agenda_espelho_criacao_abandonada enable row level security;
alter table operacao.agenda_espelho_criacao_abandonada force row level security;
alter table operacao.agenda_espelho_retirada_acl enable row level security;
alter table operacao.agenda_espelho_retirada_acl force row level security;
create policy agenda_espelho_dono on operacao.agenda_espelho_criacao_abandonada to ffcmapp_agenda_espelho_owner using (true);
create policy agenda_espelho_dono on operacao.agenda_espelho_retirada_acl to ffcmapp_agenda_espelho_owner using (true);

alter table operacao.agenda_espelho_profissional enable row level security;
alter table operacao.agenda_espelho_profissional force row level security;
alter table operacao.agenda_espelho_item enable row level security;
alter table operacao.agenda_espelho_item force row level security;
alter table operacao.agenda_espelho_limpeza enable row level security;
alter table operacao.agenda_espelho_limpeza force row level security;
create policy agenda_espelho_dono on operacao.agenda_espelho_profissional to ffcmapp_agenda_espelho_owner using (true);
create policy agenda_espelho_dono on operacao.agenda_espelho_item to ffcmapp_agenda_espelho_owner using (true);
create policy agenda_espelho_dono on operacao.agenda_espelho_limpeza to ffcmapp_agenda_espelho_owner using (true);

create view operacao.agenda_espelho_concessoes with (security_invoker = true) as
select c.usuario_id, c.id, c.email_cifrado
from identidade.concessao_equipe c
join public.usuario u on u.id = c.usuario_id
where c.estado = 'vinculada' and c.perfil = 'profissional' and u.ativo and u.perfil = c.perfil
  and (c.metodo = 'google_workspace' or (c.metodo = 'interno' and exists (
    select 1 from identidade.acesso_gerenciado a
    where a.usuario_id = u.id and a.concessao_id = c.id and a.estado = 'ativo'
      and a.metodo = 'interno' and a.funcao in ('case_manager', 'profissional')
  )))
  and not exists (
    select 1 from identidade.acesso_gerenciado a where a.usuario_id = u.id and a.estado = 'revogado'
  );

create view operacao.agenda_espelho_origens with (security_invoker = true) as
select 'compromisso'::text origem, c.compromisso_id item_id, c.paciente_id, c.versao,
  c.profissional_usuario_id usuario_id, c.inicio, c.fim, c.tipo, c.modalidade, c.situacao = 'previsto' vigente
from (
  select distinct on (v.compromisso_id) v.compromisso_id, v.paciente_id, v.versao,
    v.profissional_usuario_id, v.inicio, v.fim, v.tipo, v.modalidade, v.situacao
  from cadastro.compromisso_caso_versao v order by v.compromisso_id, v.versao desc
) c
union all
select 'turno', t.escala_id, t.paciente_id, t.versao,
  coalesce(t.profissional_assumiu_usuario_id, t.profissional_previsto_usuario_id),
  t.inicio_previsto, t.fim_previsto, 'turno', null, true
from (
  select distinct on (v.escala_id) v.escala_id, v.paciente_id, v.versao, v.profissional_assumiu_usuario_id,
    v.profissional_previsto_usuario_id, v.inicio_previsto, v.fim_previsto
  from cadastro.turno_escala_versao v order by v.escala_id, v.versao desc
) t;

create function operacao.agenda_espelho_enfileirar(p_usuario uuid, p_suspender boolean default false)
returns void language sql set search_path = '' as $$
  insert into operacao.agenda_espelho_profissional as d (usuario_id, suspender, revogacao_desde)
    values (p_usuario, p_suspender, case when p_suspender then clock_timestamp() end)
  on conflict (usuario_id) do update set
    suspender = d.suspender or excluded.suspender,
    revogacao_desde = coalesce(d.revogacao_desde, excluded.revogacao_desde),
    pendente_em = clock_timestamp(), tentativas = 0
$$;

create function operacao.agenda_espelho_origem_alterada() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  alvo uuid;
  chave uuid;
  origem_item text;
  pessoa uuid;
  destino uuid;
  proximo_fim timestamptz;
begin
  if tg_table_name = 'compromisso_caso_versao' then
    chave := new.compromisso_id;
    destino := new.profissional_usuario_id;
    origem_item := 'compromisso';
    proximo_fim := new.fim;
  else
    chave := new.escala_id;
    destino := coalesce(new.profissional_assumiu_usuario_id, new.profissional_previsto_usuario_id);
    origem_item := 'turno';
    proximo_fim := new.fim_previsto;
  end if;
  pessoa := new.paciente_id;
  -- A ordem é a mesma quando duas operações trocam os mesmos profissionais.
  for alvo in
    select i.usuario_id from operacao.agenda_espelho_item i where i.origem = origem_item and i.item_id = chave
    union
    select destino where proximo_fim > clock_timestamp() and exists (
      select 1 from operacao.agenda_espelho_concessoes c where c.usuario_id = destino
    )
    order by 1
  loop
    perform operacao.agenda_espelho_enfileirar(alvo);
    if alvo = destino and proximo_fim > clock_timestamp() then
      insert into operacao.agenda_espelho_item (usuario_id, origem, item_id, paciente_id)
        values (alvo, origem_item, chave, pessoa) on conflict do nothing;
    end if;
  end loop;
  return null;
end $$;

create function operacao.agenda_espelho_vinculo_alterado() returns trigger
language plpgsql security definer set search_path = '' as $$
declare perdeu boolean := tg_op <> 'INSERT';
begin
  if tg_op = 'UPDATE' and old.revogada_em is not distinct from new.revogada_em then return null; end if;
  if tg_op = 'INSERT' and new.revogada_em is not null then return null; end if;
  if perdeu then
    perform operacao.agenda_espelho_enfileirar(old.usuario_id, true);
    insert into operacao.agenda_espelho_limpeza (usuario_id, paciente_id)
      values (old.usuario_id, old.paciente_id) on conflict do nothing;
  else
    perform operacao.agenda_espelho_enfileirar(new.usuario_id);
  end if;
  return null;
end $$;

create function operacao.agenda_espelho_conta_alterada() returns trigger
language plpgsql security definer set search_path = '' as $$
declare alvo uuid;
begin
  if tg_table_schema = 'public' then
    alvo := new.id;
  else
    alvo := case when tg_op = 'DELETE' then old.usuario_id else coalesce(new.usuario_id, old.usuario_id) end;
  end if;
  if alvo is not null and exists (select 1 from operacao.agenda_espelho_profissional p where p.usuario_id = alvo) then
    perform operacao.agenda_espelho_enfileirar(alvo, true);
  end if;
  return null;
end $$;

create function operacao.agenda_espelho_iniciar() returns void
language sql security definer set search_path = '' as $$
  select operacao.agenda_espelho_enfileirar(c.usuario_id)
  from operacao.agenda_espelho_concessoes c order by c.usuario_id
$$;

-- Uma unidade de trabalho por transação. A linha fica travada até a confirmação/falha da Edge.
-- Mudanças locais que afetem autorização passam pela mesma linha em seus gatilhos.
create function operacao.agenda_espelho_proximo() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d operacao.agenda_espelho_profissional;
  c operacao.agenda_espelho_concessoes;
  i operacao.agenda_espelho_item;
  o operacao.agenda_espelho_origens;
  pessoa jsonb;
  m operacao.agenda_espelho_mutacao;
  destino_acl jsonb;
  acao text;
  alterados integer;
  retirada_incerta boolean;
begin
  select * into d from operacao.agenda_espelho_profissional p
  where p.pendente_em <= clock_timestamp()
  order by (p.revogacao_desde is not null or exists (
    select 1 from operacao.agenda_espelho_mutacao x where x.usuario_id = p.usuario_id
  ) or exists (select 1 from operacao.agenda_espelho_retirada_acl x where x.usuario_id = p.usuario_id))
    desc, p.pendente_em, p.usuario_id
  limit 1 for update skip locked;
  if not found then return null; end if;

  select * into c from operacao.agenda_espelho_concessoes g where g.usuario_id = d.usuario_id;

  -- O antigo worker só poderia emitir HTTP com a linha do profissional travada
  -- e depois de confirmar a transição para iniciada em outra conexão.
  delete from operacao.agenda_espelho_mutacao x where x.usuario_id = d.usuario_id and x.iniciada_em is null;
  if found then
    -- Confirmar a retirada da linha antes de reservar pela conexão do diário.
    return jsonb_build_object('usuario', d.usuario_id, 'agenda', d.agenda_id, 'acao', 'preparar');
  end if;
  select * into m from operacao.agenda_espelho_mutacao x where x.usuario_id = d.usuario_id;
  retirada_incerta := exists (select 1 from operacao.agenda_espelho_retirada_acl x where x.usuario_id = d.usuario_id);
  if m.tarefa->>'acao' = 'compartilhar' then
    return m.tarefa || jsonb_build_object('usuario', d.usuario_id, 'agenda', d.agenda_id,
      'acao', 'reconciliar_acl', 'observada', m.observada, 'tentativa', m.tentativa,
      'retirada_incerta', retirada_incerta);
  end if;
  if retirada_incerta or d.suspender or (d.concessao_compartilhada is not null and
      (d.concessao_compartilhada is distinct from c.id or m.tentativa is not null)) then
    acao := 'suspender';
    select jsonb_build_object('concessao', x.id, 'email', x.email_cifrado)
    into destino_acl from identidade.concessao_equipe x where x.id = d.concessao_compartilhada;
  else
    select x.* into i from operacao.agenda_espelho_item x
    where x.usuario_id = d.usuario_id
      and (m.tarefa->>'acao' is distinct from 'enviar' or
        (x.origem,x.item_id) is distinct from (m.tarefa->>'origem',(m.tarefa->>'item')::uuid))
      and (
      exists (select 1 from operacao.agenda_espelho_limpeza l
        where l.usuario_id = x.usuario_id and l.paciente_id = x.paciente_id)
      or not exists (select 1 from cadastro.acesso_paciente a
        where a.usuario_id = x.usuario_id and a.paciente_id = x.paciente_id and a.revogada_em is null)
      or not exists (select 1 from operacao.agenda_espelho_origens s
        where s.origem = x.origem and s.item_id = x.item_id and s.usuario_id = x.usuario_id
          and s.paciente_id = x.paciente_id and s.vigente
          and (x.versao_enviada is not null or s.fim > clock_timestamp()))
    )
    order by x.origem, x.item_id limit 1;
    if found then
      acao := 'remover';
    elsif m.tentativa is not null then
      return m.tarefa || jsonb_build_object('usuario', d.usuario_id, 'agenda', d.agenda_id,
        'tentativa', m.tentativa, 'pode_abandonar', m.tarefa->>'acao' = 'criar_agenda' and d.agenda_id is null
          and d.concessao_compartilhada is null
          and not exists (select 1 from operacao.agenda_espelho_item x where x.usuario_id = d.usuario_id
            and x.versao_enviada is not null)
          and not exists (select 1 from operacao.agenda_espelho_criacao_abandonada x where x.usuario_id = d.usuario_id),
        'acao', case m.tarefa->>'acao'
          when 'enviar' then 'reconciliar_evento' else 'reconciliar_agenda' end);
    elsif c.id is null then
      acao := 'descansar';
    else
      delete from operacao.agenda_espelho_limpeza l where l.usuario_id = d.usuario_id;
      -- Se houve novo vínculo, a mesma projeção pode voltar depois da limpeza confirmada.
      insert into operacao.agenda_espelho_item (usuario_id, origem, item_id, paciente_id)
      select s.usuario_id, s.origem, s.item_id, s.paciente_id
      from operacao.agenda_espelho_origens s
      join cadastro.acesso_paciente a on a.usuario_id = s.usuario_id and a.paciente_id = s.paciente_id
      where s.usuario_id = d.usuario_id and s.vigente and s.fim > clock_timestamp() and a.revogada_em is null
      on conflict do nothing;
      get diagnostics alterados = row_count;
      if alterados > 0 then
        -- Confirma os IDs na fila antes de qualquer mutação no Google.
        acao := 'preparar';
      else
        select s.* into o
        from operacao.agenda_espelho_item x join operacao.agenda_espelho_origens s
          on s.origem = x.origem and s.item_id = x.item_id and s.usuario_id = x.usuario_id
        where x.usuario_id = d.usuario_id and x.versao_enviada is distinct from s.versao
        order by x.origem, x.item_id limit 1;
        if d.agenda_id is null and (found or exists (
          select 1 from cadastro.acesso_paciente a where a.usuario_id = d.usuario_id and a.revogada_em is null
        )) then
          acao := 'criar_agenda';
        elsif found then
          acao := 'enviar';
          select jsonb_build_object('paciente_id', p.id, 'nome', p.nome_cifrado,
            'nome_preferencia', p.nome_preferencia_cifrado, 'versao', p.versao)
          into strict pessoa from cadastro.paciente p where p.id = o.paciente_id;
        elsif d.agenda_id is not null and d.concessao_compartilhada is null and exists (
          select 1 from cadastro.acesso_paciente a where a.usuario_id = d.usuario_id and a.revogada_em is null
        ) then
          acao := 'compartilhar';
        else
          acao := 'descansar';
        end if;
      end if;
    end if;
  end if;

  return jsonb_build_object('usuario', d.usuario_id, 'agenda', d.agenda_id, 'acao', acao)
    || case acao
      when 'suspender' then coalesce(destino_acl, '{}'::jsonb)
        || jsonb_build_object('retirada_incerta', retirada_incerta)
      when 'remover' then jsonb_build_object('origem', i.origem, 'item', i.item_id)
      when 'enviar' then jsonb_build_object('origem', o.origem, 'item', o.item_id, 'versao', o.versao,
        'inicio', o.inicio, 'fim', o.fim, 'tipo', o.tipo, 'modalidade', o.modalidade, 'pessoa', pessoa)
      when 'compartilhar' then jsonb_build_object('concessao', c.id, 'email', c.email_cifrado)
      else '{}'::jsonb
    end;
end $$;

create function operacao.agenda_espelho_reservar(p_usuario uuid, p_tentativa uuid, p_tarefa jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into operacao.agenda_espelho_mutacao (usuario_id, tentativa, tarefa)
  values (p_usuario, p_tentativa, p_tarefa)
$$;

create function operacao.agenda_espelho_marcar_envio(p_usuario uuid, p_tentativa uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update operacao.agenda_espelho_mutacao set iniciada_em = clock_timestamp()
    where usuario_id = p_usuario and tentativa = p_tentativa and iniciada_em is null;
  if not found then raise exception using errcode = '22023', message = 'ESPELHO_TENTATIVA_INDISPONIVEL'; end if;
end $$;

create function operacao.agenda_espelho_observar_acl(p_usuario uuid, p_tentativa uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update operacao.agenda_espelho_mutacao set observada = true
    where usuario_id = p_usuario and tentativa = p_tentativa and iniciada_em is not null
      and tarefa->>'acao' = 'compartilhar';
  if not found then raise exception using errcode = '22023', message = 'ESPELHO_TENTATIVA_INDISPONIVEL'; end if;
end $$;

create function operacao.agenda_espelho_iniciar_retirada_acl(p_usuario uuid, p_tentativa uuid)
returns void language sql security definer set search_path = '' as $$
  insert into operacao.agenda_espelho_retirada_acl (usuario_id, tentativa) values (p_usuario, p_tentativa)
$$;

create function operacao.agenda_espelho_concluir_retirada_acl(p_usuario uuid, p_tentativa uuid)
returns void language sql security definer set search_path = '' as $$
  delete from operacao.agenda_espelho_retirada_acl where usuario_id = p_usuario and tentativa = p_tentativa
$$;

create function operacao.agenda_espelho_confirmar(p_tarefa jsonb, p_agenda_criada text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  usuario uuid := (p_tarefa->>'usuario')::uuid;
  acao text := p_tarefa->>'acao';
begin
  if acao in ('suspender', 'reconciliar_acl', 'compartilhar') and exists (
    select 1 from operacao.agenda_espelho_retirada_acl r where r.usuario_id = usuario
  ) then
    raise exception using errcode = '22023', message = 'ESPELHO_RETIRADA_ACL_INDETERMINADA';
  end if;
  case acao
    when 'suspender', 'reconciliar_acl' then
      update operacao.agenda_espelho_profissional
        set suspender = false, concessao_compartilhada = null where usuario_id = usuario;
    when 'remover' then
      delete from operacao.agenda_espelho_item
        where usuario_id = usuario and origem = p_tarefa->>'origem' and item_id = (p_tarefa->>'item')::uuid;
    when 'abandonar_criacao' then
      insert into operacao.agenda_espelho_criacao_abandonada (usuario_id, tentativa)
      select d.usuario_id, m.tentativa
      from operacao.agenda_espelho_profissional d join operacao.agenda_espelho_mutacao m using (usuario_id)
      where d.usuario_id = usuario and d.agenda_id is null and d.concessao_compartilhada is null
        and m.iniciada_em is not null and m.tarefa->>'acao' = 'criar_agenda'
        and m.tentativa = (p_tarefa->>'tentativa')::uuid
        and not exists (select 1 from operacao.agenda_espelho_item x where x.usuario_id = d.usuario_id
          and x.versao_enviada is not null);
      if not found then raise exception using errcode = '22023', message = 'ESPELHO_CRIACAO_NAO_ISOLADA'; end if;
    when 'criar_agenda', 'reconciliar_agenda' then
      update operacao.agenda_espelho_profissional set agenda_id = p_agenda_criada, suspender = true
        where usuario_id = usuario and agenda_id is null;
    when 'enviar', 'reconciliar_evento' then
      update operacao.agenda_espelho_item set versao_enviada = (p_tarefa->>'versao')::integer
        where usuario_id = usuario and origem = p_tarefa->>'origem' and item_id = (p_tarefa->>'item')::uuid;
    when 'compartilhar' then
      update operacao.agenda_espelho_profissional set concessao_compartilhada = (p_tarefa->>'concessao')::uuid
        where usuario_id = usuario and not suspender;
    when 'descansar' then null;
    when 'preparar' then null;
    else raise exception using errcode = '22023', message = 'ACAO_ESPELHO_INVALIDA';
  end case;
  if acao in ('criar_agenda','enviar','compartilhar','reconciliar_agenda','reconciliar_evento','reconciliar_acl','abandonar_criacao') then
    delete from operacao.agenda_espelho_mutacao where usuario_id = usuario;
  end if;
  -- Reinsere no fim da fila para que uma agenda com muitos eventos não monopolize o lote.
  update operacao.agenda_espelho_profissional
    set pendente_em = case when acao = 'descansar' then null else clock_timestamp() end, tentativas = 0,
      revogacao_desde = case when acao in ('descansar', 'compartilhar') then null else revogacao_desde end,
      ultimo_resultado = case when exists (select 1 from operacao.agenda_espelho_mutacao m
        where m.usuario_id = usuario) then 'resultado_incerto' else 'confirmado' end
    where usuario_id = usuario;
end $$;

create function operacao.agenda_espelho_falhar(p_usuario uuid, p_resultado text default 'provedor_indisponivel',
  p_confirmou_sem_envio boolean default false, p_suspender boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_confirmou_sem_envio then
    delete from operacao.agenda_espelho_mutacao where usuario_id = p_usuario;
  end if;
  update operacao.agenda_espelho_profissional
    set pendente_em = clock_timestamp() + make_interval(secs => least(3600, 30 * (1 << least(tentativas, 7)))),
      tentativas = least(tentativas + 1, 20),
      suspender = suspender or p_suspender,
      revogacao_desde = case when p_suspender then coalesce(revogacao_desde, clock_timestamp()) else revogacao_desde end,
      ultimo_resultado = p_resultado
    where usuario_id = p_usuario;
end $$;

revoke all on operacao.agenda_espelho_profissional, operacao.agenda_espelho_item, operacao.agenda_espelho_limpeza,
  operacao.agenda_espelho_origens, operacao.agenda_espelho_concessoes, operacao.agenda_espelho_mutacao, operacao.agenda_espelho_criacao_abandonada,
  operacao.agenda_espelho_retirada_acl from public, anon, authenticated, service_role;
revoke all on function operacao.agenda_espelho_enfileirar(uuid,boolean), operacao.agenda_espelho_origem_alterada(),
  operacao.agenda_espelho_vinculo_alterado(), operacao.agenda_espelho_conta_alterada(),
  operacao.agenda_espelho_iniciar(), operacao.agenda_espelho_proximo(), operacao.agenda_espelho_confirmar(jsonb,text),
  operacao.agenda_espelho_falhar(uuid,text,boolean,boolean), operacao.agenda_espelho_reservar(uuid,uuid,jsonb),
  operacao.agenda_espelho_marcar_envio(uuid,uuid), operacao.agenda_espelho_observar_acl(uuid,uuid),
  operacao.agenda_espelho_iniciar_retirada_acl(uuid,uuid), operacao.agenda_espelho_concluir_retirada_acl(uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function operacao.agenda_espelho_proximo(), operacao.agenda_espelho_confirmar(jsonb,text),
  operacao.agenda_espelho_falhar(uuid,text,boolean,boolean), operacao.agenda_espelho_reservar(uuid,uuid,jsonb),
  operacao.agenda_espelho_marcar_envio(uuid,uuid), operacao.agenda_espelho_observar_acl(uuid,uuid),
  operacao.agenda_espelho_iniciar_retirada_acl(uuid,uuid), operacao.agenda_espelho_concluir_retirada_acl(uuid,uuid) to ffcmapp_agenda_espelho_executor;

do $$
begin
  execute format('grant execute on function operacao.agenda_espelho_origem_alterada(), operacao.agenda_espelho_vinculo_alterado(),
    operacao.agenda_espelho_conta_alterada() to %I', current_setting('ffcmapp.espelho_migrador'));
end $$;
reset role;
create trigger agenda_espelho_compromisso after insert on cadastro.compromisso_caso_versao
  for each row execute function operacao.agenda_espelho_origem_alterada();
create trigger agenda_espelho_escala after insert on cadastro.turno_escala_versao
  for each row execute function operacao.agenda_espelho_origem_alterada();
create trigger agenda_espelho_vinculo after insert or update of revogada_em or delete on cadastro.acesso_paciente
  for each row execute function operacao.agenda_espelho_vinculo_alterado();
create trigger agenda_espelho_usuario after update of ativo, perfil on public.usuario
  for each row when (old.ativo is distinct from new.ativo or old.perfil is distinct from new.perfil)
  execute function operacao.agenda_espelho_conta_alterada();
create trigger agenda_espelho_concessao after insert or update of estado, email_cifrado or delete on identidade.concessao_equipe
  for each row execute function operacao.agenda_espelho_conta_alterada();
create trigger agenda_espelho_acesso after update of estado, concessao_id, metodo, funcao on identidade.acesso_gerenciado
  for each row when ((old.estado,old.concessao_id,old.metodo,old.funcao) is distinct from
    (new.estado,new.concessao_id,new.metodo,new.funcao)) execute function operacao.agenda_espelho_conta_alterada();

set local role ffcmapp_agenda_espelho_owner;
do $$
begin
  execute format('revoke execute on function operacao.agenda_espelho_origem_alterada(), operacao.agenda_espelho_vinculo_alterado(),
    operacao.agenda_espelho_conta_alterada() from %I', current_setting('ffcmapp.espelho_migrador'));
end $$;
reset role;
revoke create on schema operacao from ffcmapp_agenda_espelho_owner;
revoke ffcmapp_agenda_espelho_owner from current_user granted by current_user;
commit;
