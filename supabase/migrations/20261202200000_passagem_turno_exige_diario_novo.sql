begin;
set local lock_timeout = '5s';

-- FR-057. A passagem repete o seu próprio recibo. Uma publicação sem recibo
-- exige a criação da versão atestada do Diário na mesma transação.
do $migracao$
declare
 alvo regprocedure := 'operacao.turno_grupo3_privada(jsonb)';
 antes pg_proc;
 depois pg_proc;
 ancora text := $ancora$    publicado:=(diario_resposta#>>'{dados,registro_id}')::uuid;$ancora$;
 guarda text := $guarda$    if diario_resposta->'repeticao' is distinct from 'false'::jsonb
     or diario_resposta#>>'{dados,registro_id}' is distinct from de->>'registro_id' then
      raise exception using errcode='PZ057',message='GRUPO3_RECUSADO',detail='conflito_idempotencia';
    end if;
$guarda$;
 corpo text;
 definicao text;
 hash_novo text;
begin
 select * into strict antes from pg_proc where oid=alvo;
 -- Fonte com autenticação gerenciada (produção) e fonte original da suíte local.
 hash_novo := case md5(antes.prosrc)
  when '3b62b96998ebea19884f438305339843' then 'ac50f0fdafe510067a2c2d650751c61b'
  when '78ee81f15a26c3396463c1bb94e4f247' then 'a8922222e96cc69c6e7d28b5d9d5acc8'
 end;
 if hash_novo is null or antes.prosecdef
  or (antes.proconfig @> array['search_path=""']) is distinct from true
  or not pg_has_role(current_user,antes.proowner,'USAGE') then
  raise exception 'PASSAGEM_DIARIO_FONTE_DIVERGENTE';
 end if;
 if length(antes.prosrc)-length(replace(antes.prosrc,ancora,'')) <> length(ancora) then
  raise exception 'PASSAGEM_DIARIO_ANCORA_DIVERGENTE';
 end if;
 corpo := replace(antes.prosrc,ancora,guarda||ancora);
 definicao := pg_get_functiondef(alvo);
 if md5(corpo) is distinct from hash_novo
  or length(definicao)-length(replace(definicao,antes.prosrc,'')) <> length(antes.prosrc) then
  raise exception 'PASSAGEM_DIARIO_DEFINICAO_DIVERGENTE';
 end if;
 execute replace(definicao,antes.prosrc,corpo);

 select * into strict depois from pg_proc where oid=alvo;
 if to_jsonb(depois) is distinct from (to_jsonb(antes)||jsonb_build_object('prosrc',corpo)) then
  raise exception 'PASSAGEM_DIARIO_CONTRATO_ALTERADO';
 end if;
end $migracao$;

commit;
