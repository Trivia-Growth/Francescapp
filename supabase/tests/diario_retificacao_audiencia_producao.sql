\set ON_ERROR_STOP on
-- 20261219500000_diario_retificacao_mantem_audiencia sobre o ESQUEMA DE PRODUÇÃO restaurado
-- (scripts/testar-diario-retificacao-audiencia-producao-local.sh). Transação desfeita no fim.
--
-- Fase 1: retificação que RESTRINGE a audiência (equipe_e_familia → equipe) é recusada com
--   22023 (a Edge devolve 422), sem versão, requisição nem auditoria nova; a família segue vendo
--   a versão vigente, que é a única.
-- Fase 2: retificação que AMPLIA (equipe → equipe_e_familia) também é recusada, sem gravar.
-- Fase 3: retificação com a MESMA audiência segue aceita (equipe e família, FR-012).
-- Fase 4: rascunho continua livre: publicar um rascunho em outra audiência é aceito.
-- Fase 5: leituras — família vê só o compartilhado na versão vigente; equipe vê tudo.
-- Fase 5b: retificação de uma retificação (v3 sobre v2): trocar a audiência é recusado; manter
--   é aceito, e a família vê a v3.
-- Fase 6: dado legado (v2 restrita gravada antes da migration) ainda expõe a v1 à família:
--   registrado, não corrigido aqui (proposta separada).
\c - supabase_admin
begin;
\ir diario_retificacao_audiencia_apoio.sql
do $$
#variable_conflict use_variable
declare
 a uuid:='11000000-0000-4000-8000-0000000000a1'; sa uuid:='22000000-0000-4000-8000-0000000000a1';
 p uuid:='11000000-0000-4000-8000-0000000000b1'; sp uuid:='22000000-0000-4000-8000-0000000000b1';
 f uuid:='11000000-0000-4000-8000-0000000000f1'; sf uuid:='22000000-0000-4000-8000-0000000000f1';
 caso uuid:='44000000-0000-4000-8000-0000000000d1';
 compartilhado uuid:=gen_random_uuid(); interno uuid:=gen_random_uuid(); relato uuid:=gen_random_uuid();
 rascunho uuid:=gen_random_uuid(); legado uuid:=gen_random_uuid();
 r jsonb; eventos integer; requisicoes integer;
begin
 -- Fase 1
 r:=public.dr_gravar(p,sp,caso,compartilhado,0,'evolucao_profissional','publicado','equipe_e_familia');
 if r->>'ok' is distinct from 'true' then raise exception 'DR_1_FIXTURE %',r; end if;
 select count(*) into eventos from auditoria.evento where ator_usuario_id=p;
 select count(*) into requisicoes from operacao.requisicao where ator_usuario_id=p;
 r:=public.dr_gravar(p,sp,caso,compartilhado,1,'evolucao_profissional','retificado','equipe');
 if r->>'excecao' is distinct from '22023' then raise exception 'DR_1_RESTRICAO_ACEITA %',r; end if;
 if public.dr_versoes(compartilhado)<>1
  or (select count(*) from operacao.requisicao where ator_usuario_id=p)<>requisicoes
  or (select count(*) from auditoria.evento where ator_usuario_id=p)<>eventos then
  raise exception 'DR_1_GRAVOU_ALGO';
 end if;
 if public.dr_versao_lida(public.dr_ler(f,sf,caso),compartilhado) is distinct from 1 then
  raise exception 'DR_1_FAMILIA';
 end if;
 raise notice 'DR_FASE_1_RESTRINGIR_RECUSADO_OK';

 -- Fase 2
 r:=public.dr_gravar(p,sp,caso,interno,0,'evolucao_profissional','publicado','equipe');
 if r->>'ok' is distinct from 'true' then raise exception 'DR_2_FIXTURE %',r; end if;
 r:=public.dr_gravar(p,sp,caso,interno,1,'evolucao_profissional','retificado','equipe_e_familia');
 if r->>'excecao' is distinct from '22023' then raise exception 'DR_2_AMPLIACAO_ACEITA %',r; end if;
 if public.dr_versoes(interno)<>1 then raise exception 'DR_2_GRAVOU_ALGO'; end if;
 raise notice 'DR_FASE_2_AMPLIAR_RECUSADO_OK';

 -- Fase 3
 r:=public.dr_gravar(p,sp,caso,compartilhado,1,'evolucao_profissional','retificado','equipe_e_familia');
 if r->>'ok' is distinct from 'true' or (r#>>'{dados,versao}')::integer<>2 then
  raise exception 'DR_3_MESMA_AUDIENCIA_EQUIPE %',r;
 end if;
 r:=public.dr_gravar(f,sf,caso,relato,0,'relato_familiar','publicado','equipe');
 if r->>'ok' is distinct from 'true' then raise exception 'DR_3_RELATO %',r; end if;
 r:=public.dr_gravar(f,sf,caso,relato,1,'relato_familiar','retificado','equipe');
 if r->>'ok' is distinct from 'true' or (r#>>'{dados,versao}')::integer<>2 then
  raise exception 'DR_3_MESMA_AUDIENCIA_FAMILIA %',r;
 end if;
 raise notice 'DR_FASE_3_MESMA_AUDIENCIA_OK';

 -- Fase 4
 r:=public.dr_gravar(p,sp,caso,rascunho,0,'evolucao_profissional','rascunho','equipe');
 if r->>'ok' is distinct from 'true' then raise exception 'DR_4_FIXTURE %',r; end if;
 r:=public.dr_gravar(p,sp,caso,rascunho,1,'evolucao_profissional','publicado','equipe_e_familia');
 if r->>'ok' is distinct from 'true' or (r#>>'{dados,audiencia}') is distinct from 'equipe_e_familia' then
  raise exception 'DR_4_RASCUNHO %',r;
 end if;
 raise notice 'DR_FASE_4_RASCUNHO_LIVRE_OK';

 -- Fase 5
 r:=public.dr_ler(f,sf,caso);
 if public.dr_versao_lida(r,compartilhado) is distinct from 2 or public.dr_versao_lida(r,interno) is not null
  or public.dr_versao_lida(r,relato) is distinct from 2 or public.dr_versao_lida(r,rascunho) is distinct from 2 then
  raise exception 'DR_5_FAMILIA %',r;
 end if;
 r:=public.dr_ler(a,sa,caso);
 if public.dr_versao_lida(r,interno) is distinct from 1 or public.dr_versao_lida(r,compartilhado) is distinct from 2 then
  raise exception 'DR_5_EQUIPE %',r;
 end if;
 raise notice 'DR_FASE_5_LEITURAS_OK';

 -- Fase 5b: retificação de uma retificação (v3 sobre a v2) segue a mesma regra.
 r:=public.dr_gravar(p,sp,caso,compartilhado,2,'evolucao_profissional','retificado','equipe');
 if r->>'excecao' is distinct from '22023' or public.dr_versoes(compartilhado)<>2 then
  raise exception 'DR_5B_RESTRICAO_SOBRE_V2 %',r;
 end if;
 r:=public.dr_gravar(p,sp,caso,compartilhado,2,'evolucao_profissional','retificado','equipe_e_familia');
 if r->>'ok' is distinct from 'true' or (r#>>'{dados,versao}')::integer<>3 then
  raise exception 'DR_5B_MESMA_AUDIENCIA_V3 %',r;
 end if;
 if public.dr_versao_lida(public.dr_ler(f,sf,caso),compartilhado) is distinct from 3 then
  raise exception 'DR_5B_FAMILIA_V3';
 end if;
 raise notice 'DR_FASE_5B_RETIFICACAO_DE_RETIFICACAO_OK';

 -- Fase 6: v2 restrita gravada antes desta migration (inserção direta, como dado legado).
 r:=public.dr_gravar(p,sp,caso,legado,0,'evolucao_profissional','publicado','equipe_e_familia');
 if r->>'ok' is distinct from 'true' then raise exception 'DR_6_FIXTURE %',r; end if;
 insert into cadastro.diario_registro_versao(id,diario_registro_id,versao,versao_esperada,estado,audiencia,
   atencao,retorno_solicitado,origem_conteudo,conteudo_cifrado,justificativa_cifrada,criado_por_usuario_id)
  values(gen_random_uuid(),legado,2,1,'retificado','equipe',false,false,'texto',public.dr_env('c'),public.dr_env('j'),p);
 raise notice 'DR_FASE_6_LEGADO familia_ve_versao=%', public.dr_versao_lida(public.dr_ler(f,sf,caso),legado);
end $$;
-- A contagem do release enxerga exatamente o legado da fase 6 (1 registro, com família vinculada).
-- Executa o próprio arquivo do release (o mesmo texto que a coordenação roda), lido do disco.
do $$
declare c record;
begin
 execute 'select * from (' || pg_read_file('/repo/supabase/drafts/contagem_20261219500000_diario_retificacao_audiencia.sql')
  || E'\n) contagem' into strict c;
 if c.restringidos <> 1 or c.com_familia_vinculada <> 1 then
  raise exception 'DR_CONTAGEM_DIVERGENTE restringidos=% familia=%', c.restringidos, c.com_familia_vinculada;
 end if;
 raise notice 'DR_CONTAGEM_RELEASE_OK';
end $$;
rollback;
