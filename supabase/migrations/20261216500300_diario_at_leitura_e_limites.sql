begin;

-- As versões novas preservam os atributos do turno consultados na ficha. Para versões
-- anteriores à migração, o período e a janela históricos podem ser desconhecidos.
alter table cadastro.turno_plantao_versao
  add column periodo_ao_publicar text check (periodo_ao_publicar in ('diurno','noturno')),
  add column retroativo_ao_publicar boolean,
  add column janela_inicio_ao_publicar timestamptz,
  add column janela_fim_ao_publicar timestamptz,
  add constraint turno_plantao_janela_publicada_completa check (
    num_nonnulls(janela_inicio_ao_publicar,janela_fim_ao_publicar) in (0,2)
    and (janela_inicio_ao_publicar is null or janela_fim_ao_publicar >= janela_inicio_ao_publicar)
  );

grant select(obrigatorio) on cadastro.campo_extra_plano_catalogo to ffcmapp_ficha_plantao_owner;

do $migration$
declare
  definicao text := pg_get_functiondef('operacao.projetar_ficha_plantao(uuid,uuid,uuid)'::regprocedure);
  par record;
begin
  for par in select * from (values
    ($a$p_registro uuid)$a$, $b$p_registro uuid, p_versao integer)$b$),
    ($a$'periodo',t.periodo,$a$, $b$'periodo',case when f.retroativo_ao_publicar is not null then f.periodo_ao_publicar
      when p_versao is null then t.periodo end,$b$),
    ($a$'retroativo',t.janela_declarada_inicio is not null$a$, $b$'retroativo',coalesce(f.retroativo_ao_publicar,
      p_versao is null and t.janela_declarada_inicio is not null),
     'janela_declarada',case
       when f.janela_inicio_ao_publicar is not null then
         jsonb_build_object('inicio',f.janela_inicio_ao_publicar,'fim',f.janela_fim_ao_publicar)
       when f.retroativo_ao_publicar is null and p_versao is null and t.janela_declarada_inicio is not null then
         jsonb_build_object('inicio',t.janela_declarada_inicio,'fim',t.janela_declarada_fim)
       end$b$),
    ($a$f.versao=(select max(z.versao) from cadastro.turno_plantao_versao z where z.registro_id=f.registro_id)$a$,
     $b$(p_turno is null or f.turno_id=p_turno)
      and f.versao=coalesce(p_versao,(select max(z.versao) from cadastro.turno_plantao_versao z where z.registro_id=f.registro_id))$b$)
  ) v(antes,depois) loop
    if length(definicao)-length(replace(definicao,par.antes,'')) <> length(par.antes) then
      raise exception 'A projeção da ficha mudou: %', left(par.antes,80);
    end if;
    definicao := replace(definicao,par.antes,par.depois);
  end loop;
  execute definicao;
end
$migration$;
revoke all on function operacao.projetar_ficha_plantao(uuid,uuid,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function operacao.projetar_ficha_plantao(uuid,uuid,uuid,integer) to ffcmapp_ficha_plantao_owner;

create or replace function operacao.projetar_ficha_plantao(p_paciente uuid,p_turno uuid,p_registro uuid)
returns jsonb language sql stable set search_path='' as $$
  select operacao.projetar_ficha_plantao(p_paciente,p_turno,p_registro,null::integer)
$$;

do $migration$
declare
  definicao text := pg_get_functiondef('operacao.ficha_plantao_operacao_privada(jsonb)'::regprocedure);
  validar_cifra text := pg_get_functiondef('operacao.validar_cifra_ficha_plantao(jsonb,jsonb,uuid,text,text)'::regprocedure);
  par record;
  limite text := 'length(p_cifra->>''ciphertext'')<=32768';
begin
  if length(validar_cifra)-length(replace(validar_cifra,limite,'')) <> length(limite) then
    raise exception 'O limite da cifra da ficha mudou';
  end if;
  execute replace(validar_cifra,limite,
    'length(p_cifra->>''ciphertext'') <= case when p_tabela=''cadastro.ficha_plantao_rascunho'' then 87382 else 32768 end');

  for par in select * from (values
    ($a$e-array['request_id','paciente_id','turno_id','registro_id','atestado']$a$,
     $b$e-array['request_id','paciente_id','turno_id','registro_id','versao','atestado']$b$),
    ($a$  resultado:=operacao.projetar_ficha_plantao(paciente,alvo_turno,(e->>'registro_id')::uuid);$a$,
     $b$  if e ? 'versao' and (jsonb_typeof(e->'versao') is distinct from 'number'
    or (e->>'versao')::integer < 1 or alvo_turno is null
    or (e->>'registro_id')::uuid is distinct from alvo_turno)
  then raise invalid_parameter_value; end if;
  resultado:=operacao.projetar_ficha_plantao(paciente,alvo_turno,(e->>'registro_id')::uuid,(e->>'versao')::integer);$b$),
    ($a$and situacao='aberto' for share;$a$, $b$for share;$b$),
    ($a$  if acao='api.salvar_rascunho_ficha_plantao' then$a$,
     $b$  if acao='api.salvar_rascunho_ficha_plantao' then
   if t.situacao <> 'aberto' then raise insufficient_privilege; end if;$b$),
    ($a$   -- Período declarado, nunca inferido do relógio;$a$,
     $b$   -- O mesmo retrato, sob o lock de escopo, determina quais respostas a publicação exige.
   if exists (
     select 1 from cadastro.campo_extra_plano_catalogo c
     where c.escopo='ficha_plantao' and c.ativo and c.obrigatorio
       and not case c.id
         when '7f1c0001-0000-4000-8000-000000000001' then
           conteudo ? 'estado_emocional' or exists (
             select 1 from cadastro.turno_plantao_versao anterior
             where anterior.registro_id=registro and anterior.versao=esperada
               and anterior.estado_emocional_registro_id is not null)
         when '7f1c0001-0000-4000-8000-000000000003' then conteudo ? 'atividades'
         when '7f1c0001-0000-4000-8000-000000000007' then conteudo ? 'observacoes'
         when '7f1c0001-0000-4000-8000-000000000008' then
           case when jsonb_typeof(e->'pendencias')='array' then jsonb_array_length(e->'pendencias') > 0
             else false end
           or exists(select 1 from cadastro.turno_plantao_pendencia_versao pendencia_escrita
             where pendencia_escrita.turno_id=alvo_turno and pendencia_escrita.paciente_id=paciente)
         else exists (
           select 1 from jsonb_array_elements(
             case when jsonb_typeof(conteudo->'respostas')='array' then conteudo->'respostas' else '[]'::jsonb end
           ) resposta_modelo where (resposta_modelo->>'campo_id')::uuid=c.id)
       end
   ) then raise invalid_parameter_value; end if;
   -- Período declarado, nunca inferido do relógio;$b$),
    ($a$observacoes_visibilidade,motivo,autor_usuario_id,estado_emocional_registro_id)$a$,
     $b$observacoes_visibilidade,motivo,autor_usuario_id,estado_emocional_registro_id,periodo_ao_publicar,retroativo_ao_publicar,janela_inicio_ao_publicar,janela_fim_ao_publicar)$b$),
    ($a$where anterior.registro_id = registro and anterior.versao = esperada
      )));$a$,
     $b$where anterior.registro_id = registro and anterior.versao = esperada
      )),coalesce(conteudo->>'periodo',t.periodo),inicio is not null or t.janela_declarada_inicio is not null,
        coalesce(inicio,t.janela_declarada_inicio),coalesce(fim,t.janela_declarada_fim));$b$)
  ) v(antes,depois) loop
    if length(definicao)-length(replace(definicao,par.antes,'')) <> length(par.antes) then
      raise exception 'A operação da ficha mudou: %', left(par.antes,80);
    end if;
    definicao := replace(definicao,par.antes,par.depois);
  end loop;
  execute definicao;
end
$migration$;

commit;
