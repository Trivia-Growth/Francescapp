\set ON_ERROR_STOP on
\ir auditoria_caso_regras_familia_local.sql
\ir ../migrations/20261119110000_configuracao_sistema_opcoes.sql
\ir ../migrations/20261128120000_configuracao_categorias_documento_servidor.sql
\ir ../migrations/20261204213000_acolhimento_institucional.sql

do $$
declare
 administrador constant uuid := '10000000-0000-4000-8000-000000000001';
 sessao_admin constant uuid := '20000000-0000-4000-8000-000000000001';
 profissional constant uuid := '10000000-0000-4000-8000-000000000002';
 sessao_prof constant uuid := '20000000-0000-4000-8000-000000000002';
 familia constant uuid := '10000000-0000-4000-8000-000000000004';
 sessao_familia constant uuid := '20000000-0000-4000-8000-000000000004';
 membro constant text := 'ffcm.acolhimento.equipe.1';
 -- WebP de 16 × 16 px gerado com uma cor sólida para a prova do contrato.
 ficha constant jsonb := '["autorizacao_externa_confirmada","Lia de Exemplo","Coordenação","1","UklGRjIAAABXRUJQVlA4ICYAAACwAQCdASoQABAAAgA0JYgCdLoABKoAAP7Lt/oTY9qK7nWxagAAAA=="]';
 comando jsonb := jsonb_build_object('request_id',gen_random_uuid(),'configuracao_chave',membro,
   'valor',ficha,'versao_esperada',1,'chave_idempotencia','acolhimento-publicar',
   'digest_idempotencia',repeat('a',43),'auditoria_id',gen_random_uuid());
 familia_claims constant text := jsonb_build_object('sub',familia,'session_id',sessao_familia,
   'amr',jsonb_build_array(jsonb_build_object('method','password')))::text;
 leitura jsonb := public.assinar_anamnese_fixture(jsonb_build_object('request_id',gen_random_uuid()),
   'api.consultar_regras_atendimento',familia,sessao_familia);
 r jsonb;
 papel text;
begin
 begin
   insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
   values(gen_random_uuid(),'ffcm.regras.lista_ficticia','["item"]','lista','Lista fictícia','publica');
   raise exception 'LISTA_PUBLICA_FORA_DA_GALERIA_ACEITA';
 exception when check_violation then
   if position('configuracao_sistema_publica_texto_chk' in sqlerrm) = 0 then raise; end if;
 end;
 foreach papel in array array['anon','authenticated','service_role'] loop
   if has_column_privilege(papel,'identidade.configuracao_sistema','valor','SELECT')
     or has_column_privilege(papel,'identidade.configuracao_sistema','valor','UPDATE')
     or has_function_privilege(papel,'identidade.auditar_acolhimento_equipe()','execute') then
     raise exception 'ACOLHIMENTO_ACESSO_DIRETO: %', papel;
   end if;
 end loop;

 perform set_config('request.jwt.claims',familia_claims,true);
 r := api.consultar_regras_atendimento(leitura);
 if r->>'ok' is distinct from 'true' or jsonb_array_length(r->'dados') <> 4 then
   raise exception 'ACOLHIMENTO_VAZIO_EXPOSTO';
 end if;
 r := api.configuracao_sistema_privado(public.assinar_anamnese_fixture(
   comando,'api.gravar_configuracao_sistema',familia,sessao_familia));
 if r#>>'{erro,codigo}' is distinct from 'sem_permissao' then
   raise exception 'GRAVACAO_FAMILIAR_PERMITIDA';
 end if;

 perform set_config('request.jwt.claims',jsonb_build_object('sub',profissional,'session_id',sessao_prof,
   'amr',jsonb_build_array(jsonb_build_object('method','oauth')))::text,true);
 r := api.configuracao_sistema_privado(public.assinar_anamnese_fixture(
   comando,'api.gravar_configuracao_sistema',profissional,sessao_prof));
 if r#>>'{erro,codigo}' is distinct from 'sem_permissao' then
   raise exception 'GRAVACAO_PROFISSIONAL_PERMITIDA';
 end if;

 perform set_config('request.jwt.claims',jsonb_build_object('sub',administrador,'session_id',sessao_admin,
   'amr',jsonb_build_array(jsonb_build_object('method','oauth')))::text,true);
 begin
   perform api.configuracao_sistema_privado(public.assinar_anamnese_fixture(
     comando || '{"valor":["sem_autorizacao","Lia de Exemplo","Coordenação","1","UklGRjIAAABXRUJQVlA4ICYAAACwAQCdASoQABAAAgA0JYgCdLoABKoAAP7Lt/oTY9qK7nWxagAAAA=="]}',
     'api.gravar_configuracao_sistema',administrador,sessao_admin));
   raise exception 'PUBLICACAO_SEM_AUTORIZACAO';
 exception when check_violation then
   if position('acolhimento_equipe_publicacao_chk' in sqlerrm) = 0 then raise; end if;
 end;

 begin
   perform api.configuracao_sistema_privado(public.assinar_anamnese_fixture(
     comando || '{"valor":["autorizacao_externa_confirmada","Lia de Exemplo","Coordenação","1","QUJD"]}',
     'api.gravar_configuracao_sistema',administrador,sessao_admin));
   raise exception 'BYTES_QUE_NAO_SAO_WEBP_ACEITOS';
 exception when check_violation then
   if position('acolhimento_equipe_publicacao_chk' in sqlerrm) = 0 then raise; end if;
 end;
 r := api.configuracao_sistema_privado(public.assinar_anamnese_fixture(
   comando,'api.gravar_configuracao_sistema',administrador,sessao_admin));
 if r->>'ok' is distinct from 'true' or r#>>'{dados,atualizado_por_usuario_id}' is distinct from administrador::text then
   raise exception 'PUBLICACAO_ADMINISTRATIVA_RECUSADA';
 end if;

 -- Marcador no catálogo permanece disponível à administração, oculto na projeção.
 update identidade.configuracao_sistema set valor = '"[Edilaine: revisar]"'
   where chave = 'ffcm.acolhimento.faixa.titulo';
 perform set_config('request.jwt.claims',familia_claims,true);
 r := api.consultar_regras_atendimento(leitura);
 if r->>'ok' is distinct from 'true' or jsonb_array_length(r->'dados') <> 5
   or not exists(select 1 from jsonb_array_elements(r->'dados') i
     where i->>'chave' = membro and i->'valor' = ficha and not i ? 'atualizado_por_usuario_id') then
   raise exception 'PUBLICACAO_NAO_PROJETADA_OU_COM_METADADOS_ADMINISTRATIVOS';
 end if;

 perform set_config('request.jwt.claims',jsonb_build_object('sub',administrador,'session_id',sessao_admin,
   'amr',jsonb_build_array(jsonb_build_object('method','oauth')))::text,true);
 r := api.configuracao_sistema_privado(public.assinar_anamnese_fixture(
   comando || jsonb_build_object('valor','["retirado"]'::jsonb,'versao_esperada',2,
    'request_id',gen_random_uuid(),'chave_idempotencia','acolhimento-retirar',
    'digest_idempotencia',repeat('b',43),'auditoria_id',gen_random_uuid()),
   'api.gravar_configuracao_sistema',administrador,sessao_admin));
 if r->>'ok' is distinct from 'true' then raise exception 'RETIRADA_RECUSADA'; end if;
 if (select count(*) from auditoria.evento e join identidade.configuracao_sistema c on e.objeto_id = c.id
     where c.chave=membro and e.ator_usuario_id=administrador
       and e.acao in ('api.acolhimento_publicar_integrante','api.acolhimento_retirar_integrante')) <> 2 then
   raise exception 'ACOLHIMENTO_SEM_TRILHA';
 end if;
 perform set_config('request.jwt.claims',familia_claims,true);
 r := api.consultar_regras_atendimento(leitura);
 if r->>'ok' is distinct from 'true' or jsonb_array_length(r->'dados') <> 4 then
   raise exception 'RETRATO_RETIRADO_AINDA_PROJETADO';
 end if;
end $$;
