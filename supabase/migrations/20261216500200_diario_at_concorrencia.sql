begin;

-- O catálogo é alterado por transações administrativas. O lock do escopo também
-- serializa inclusões, que não podem ser protegidas com locks das linhas existentes.
create function cadastro.serializar_modelo_ficha_plantao() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if (tg_op <> 'DELETE' and new.escopo = 'ficha_plantao')
     or (tg_op <> 'INSERT' and old.escopo = 'ficha_plantao') then
    perform pg_advisory_xact_lock(73081, 1);
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
revoke all on function cadastro.serializar_modelo_ficha_plantao() from public,anon,authenticated,service_role;
create trigger serializar_modelo_ficha_plantao
  before insert or update or delete on cadastro.campo_extra_plano_catalogo
  for each row execute function cadastro.serializar_modelo_ficha_plantao();

-- O owner da ficha já tem RLS de leitura do próprio cadastro gerenciado.
grant select(operacao_id,nome_cifrado,estado,criado_em) on identidade.acesso_gerenciado to ffcmapp_ficha_plantao_owner;

do $migration$
declare
  definicao text := pg_get_functiondef('operacao.ficha_plantao_operacao_privada(jsonb)'::regprocedure);
  par record;
begin
  for par in select * from (values
    ($a$campo_resposta jsonb;$a$, $b$campo_resposta jsonb; revisao_atual uuid; modelo_atual jsonb;$b$),
    ($a$'turno_id','id','conteudo','aad','atestado']$a$, $b$'turno_id','id','conteudo','aad','atestado','rascunho_esperado','versao_ficha_esperada']$b$),
    ($a$   -- `id` novo a cada gravação:$a$, $b$   -- A autoridade compartilhada serializa gravações no caso. A revisão identifica
   -- inclusive o estado vazio, enquanto a versão impede recriar um rascunho consumido.
   if not (e ?& array['rascunho_esperado','versao_ficha_esperada']) then raise invalid_parameter_value; end if;
   select r.id into revisao_atual from cadastro.ficha_plantao_rascunho r
     where r.turno_id=alvo_turno and r.autor_usuario_id=ator;
   select coalesce(max(v.versao),0) into atual from cadastro.turno_plantao_versao v
     where v.registro_id=alvo_turno and v.turno_id=alvo_turno and v.autor_usuario_id=ator;
   if (e->>'rascunho_esperado')::uuid is distinct from revisao_atual
      or (e->>'versao_ficha_esperada')::integer is distinct from atual then
     raise exception using errcode='PZ064',message='conflito';
   end if;
   -- `id` novo a cada gravação:$b$),
    ($a$'campos_extras_catalogo','motivo','aad','chave_idempotencia','digest_idempotencia','atestado']$a$,
     $b$'campos_extras_catalogo','motivo','aad','chave_idempotencia','digest_idempotencia','atestado','rascunho_esperado']$b$),
    ($a$   select max(v.versao) into atual from cadastro.turno_plantao_versao v where v.registro_id=registro;$a$,
     $b$   if t.situacao <> 'aberto' then raise insufficient_privilege;end if;
   select max(v.versao) into atual from cadastro.turno_plantao_versao v where v.registro_id=registro;$b$),
    ($a$and situacao='aberto' for share;
  if not found then raise insufficient_privilege;end if;
  select * into recibo$a$,
     $b$for share;
  if not found then raise insufficient_privilege;end if;
  select * into recibo$b$),
    ($a$   if operacao.campo_extra_revalidar_snapshot('ficha_plantao',e->'campos_extras_catalogo') is not true then raise exception using errcode='PZ064',message='conflito';end if;$a$,
     $b$   if registro is distinct from alvo_turno or not (e ? 'rascunho_esperado')
     or jsonb_typeof(e->'campos_extras_catalogo') is distinct from 'object' then raise invalid_parameter_value; end if;
   select r.id into revisao_atual from cadastro.ficha_plantao_rascunho r
     where r.turno_id=alvo_turno and r.autor_usuario_id=ator;
   if (e->>'rascunho_esperado')::uuid is distinct from revisao_atual then
     raise exception using errcode='PZ064',message='conflito';
   end if;
   perform pg_advisory_xact_lock(73081, 1);
   select coalesce(jsonb_object_agg(c.id, c.versao),'{}'::jsonb) into modelo_atual
     from cadastro.campo_extra_plano_catalogo c where c.escopo='ficha_plantao';
   if modelo_atual is distinct from e->'campos_extras_catalogo' then
     raise exception using errcode='PZ064',message='conflito';
   end if;$b$),
    ($a$or jsonb_typeof(e#>array['campos_extras_catalogo',campo_resposta->>'campo_id']) is distinct from 'number'$a$,
     $b$or not exists (select 1 from cadastro.campo_extra_plano_catalogo c
       where c.id=(campo_resposta->>'campo_id')::uuid and c.escopo='ficha_plantao' and c.ativo)$b$),
    ($a$delete from cadastro.ficha_plantao_rascunho where turno_id=alvo_turno and autor_usuario_id=ator;$a$,
     $b$delete from cadastro.ficha_plantao_rascunho where turno_id=alvo_turno and autor_usuario_id=ator and id=revisao_atual;$b$),
    ($a$'dados',resultado,'request_id',req);$a$,
     $b$'dados',resultado || jsonb_build_object('identidade_autor',(
    select jsonb_build_object('operacao_id',g.operacao_id,'nome_cifrado',g.nome_cifrado)
    from cadastro.turno plantao
    join identidade.acesso_gerenciado g on g.usuario_id=plantao.profissional_usuario_id
    where plantao.id=alvo_turno and plantao.paciente_id=paciente and plantao.profissional_usuario_id=ator
      and g.estado='ativo'
    order by g.criado_em desc, g.operacao_id desc limit 1
  )),'request_id',req);$b$)
  ) v(antes,depois) loop
    if length(definicao) - length(replace(definicao,par.antes,'')) <> length(par.antes) then
      raise exception 'A definição da ficha mudou: %', left(par.antes,80);
    end if;
    definicao := replace(definicao,par.antes,par.depois);
  end loop;
  execute definicao;
end
$migration$;

commit;
