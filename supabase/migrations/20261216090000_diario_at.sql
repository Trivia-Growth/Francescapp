begin;

-- Origem histórica. NULL identifica turnos anteriores, sem inferência retroativa.
alter table cadastro.turno add column sem_escala boolean;
-- Ficha, execução, anexos e localização já consultam a mesma linha com SELECT *.
grant select (sem_escala) on cadastro.turno
  to ffcmapp_ficha_plantao_owner, ffcmapp_turno_execucao_owner;
grant select (
  escala_id, paciente_id, versao, profissional_previsto_usuario_id,
  profissional_assumiu_usuario_id, inicio_previsto, fim_previsto
) on cadastro.turno_escala_versao to ffcmapp_turno_owner;
create policy turno_leitura_escala_do_caso on cadastro.turno_escala_versao
  for select to ffcmapp_turno_owner using (
    exists (
      select 1 from cadastro.acesso_paciente ap
      where ap.paciente_id = turno_escala_versao.paciente_id
        and ap.usuario_id = (select auth_privado.uid())
        and ap.revogada_em is null
    )
  );

insert into cadastro.campo_extra_plano_catalogo
  (id, escopo, nome, tipo, ordem, obrigatorio, de_fabrica, visibilidade)
values
  ('7f1c0001-0000-4000-8000-000000000009', 'ficha_plantao', 'Encaminhamentos',
   'texto_longo', 9, false, true, 'interna');

-- A abertura e as alterações da escala já serializam pelo lock do paciente.
-- Preserva autenticação, autorização, assinatura e ACL da função existente.
do $migration$
declare
  definicao text := pg_get_functiondef('operacao.turno_operacao_privada(jsonb)'::regprocedure);
  inserir text := $origem$insert into cadastro.turno(id,paciente_id,profissional_usuario_id,parametros) values(turno,paciente,ator,parametros) returning * into t;$origem$;
  projetar text := $origem$'parametros',t.parametros) end;$origem$;
begin
  if length(definicao) - length(replace(definicao, inserir, '')) <> length(inserir)
     or length(definicao) - length(replace(definicao, projetar, '')) <> length(projetar) then
    raise exception 'A abertura ou a projeção do turno mudou';
  end if;
  definicao := replace(definicao, inserir, $novo$
    insert into cadastro.turno(id, paciente_id, profissional_usuario_id, parametros, aberto_em, sem_escala)
    select turno, paciente, ator, parametros, abertura.instante, not exists (
      select 1 from cadastro.turno_escala_versao escala
      where escala.paciente_id = paciente
        and coalesce(escala.profissional_assumiu_usuario_id, escala.profissional_previsto_usuario_id) = ator
        and abertura.instante >= escala.inicio_previsto and abertura.instante < escala.fim_previsto
        and not exists (
          select 1 from cadastro.turno_escala_versao posterior
          where posterior.escala_id = escala.escala_id and posterior.versao > escala.versao
        )
    )
    from (select clock_timestamp() as instante) abertura
    returning * into t;
  $novo$);
  execute replace(definicao, projetar, $novo$'parametros',t.parametros,'sem_escala',t.sem_escala) end;$novo$);
end
$migration$;

-- A versão da ficha referencia a declaração canônica de emoção que lhe corresponde.
-- O registro canônico é criado depois da ficha, na mesma transação.
alter table cadastro.turno_plantao_versao
  add column estado_emocional_registro_id uuid
  references cadastro.turno_execucao_registro(id) deferrable initially deferred;

do $migration$
declare
  gravar text := pg_get_functiondef('operacao.ficha_plantao_operacao_privada(jsonb)'::regprocedure);
  ler text := pg_get_functiondef('operacao.projetar_ficha_plantao(uuid,uuid,uuid)'::regprocedure);
  colunas text := $origem$observacoes_visibilidade,motivo,autor_usuario_id)
    values(linha,registro,versao,$origem$;
  valores text := $origem$conteudo#>>'{observacoes,visibilidade}',e->'motivo',ator);$origem$;
  projetar text := $origem$'periodo',t.periodo,'papel_declarado',f.papel_declarado,$origem$;
begin
  if length(gravar) - length(replace(gravar, colunas, '')) <> length(colunas)
     or length(gravar) - length(replace(gravar, valores, '')) <> length(valores)
     or length(ler) - length(replace(ler, projetar, '')) <> length(projetar) then
    raise exception 'A gravação ou a projeção da ficha mudou';
  end if;
  gravar := replace(gravar, colunas, $novo$observacoes_visibilidade,motivo,autor_usuario_id,estado_emocional_registro_id)
    values(linha,registro,versao,$novo$);
  execute replace(gravar, valores, $novo$conteudo#>>'{observacoes,visibilidade}',e->'motivo',ator,
      coalesce((conteudo#>>'{estado_emocional,id}')::uuid, (
        select anterior.estado_emocional_registro_id from cadastro.turno_plantao_versao anterior
        where anterior.registro_id = registro and anterior.versao = esperada
      )));$novo$);
  execute replace(ler, projetar, $novo$'periodo',t.periodo,'papel_declarado',f.papel_declarado,
     'estado_emocional', (select m.qualidade from cadastro.turno_medida_versao m
       where m.registro_id = f.estado_emocional_registro_id and m.versao = 1 and m.tipo = 'estado_emocional'),$novo$);
end
$migration$;

commit;
