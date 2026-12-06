-- Fixture fictícia da tela da ficha (bff-ficha) sobre o esquema de produção restaurado.
-- Incluída por tela_ficha_*_producao.sql, já dentro de `begin` como supabase_admin.
-- Contas: Administradora (A), CM responsável (C), Profissional com vínculo (P), Profissional sem
-- vínculo (S), Financeiro (F) e Família vinculada (M). Casos: 1 (com vínculos) e 2 (sem vínculo
-- de ninguém). Nenhum dado real; envelopes de cifra fictícios.
insert into identidade.configuracao_auth_nativo(dominio_workspace,google_unico_oauth_confirmado)
 select 'example.test',true where not exists(select 1 from identidade.configuracao_auth_nativo);
update identidade.configuracao_auth_nativo set dominio_workspace='example.test',google_unico_oauth_confirmado=true;
select vault.create_secret(encode(decode(repeat('7f',32),'hex'),'base64'),'ffcmapp.atestado.tf','fixture tela ficha') is not null;
insert into identidade.referencias_atestado_vault(referencia) values('ffcmapp.atestado.tf') on conflict do nothing;
select vault.create_secret(encode(decode(repeat('41',32),'hex'),'base64'),'ffcmapp.hmac.email.v1','fixture') is not null
 where not exists(select 1 from vault.secrets where name='ffcmapp.hmac.email.v1');
insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
select gen_random_uuid(),c,'true','booleano','Prova tela ficha','servidor'
from unnest(array['ffcm.etapas_caso.ativo','ffcm.plano.ativo','ffcm.portal_familia.ativo','ffcm.diario.ativo']) c
on conflict (chave) do update set valor='true';

create function pg_temp.tf_env() returns jsonb language sql as $$
 select '{"formato":1,"key_id":"tf","nonce":"aaaaaaaaaaaaaaaa","ciphertext":"YQ","tag":"aaaaaaaaaaaaaaaaaaaaaa"}'::jsonb $$;

create temporary table tf_ator(rotulo text primary key, id uuid, sid uuid, perfil text);
insert into tf_ator values
 ('A','7f000000-0000-4000-8000-00000000000a','7f100000-0000-4000-8000-00000000000a','administrador'),
 ('C','7f000000-0000-4000-8000-00000000000c','7f100000-0000-4000-8000-00000000000c','profissional'),
 ('P','7f000000-0000-4000-8000-00000000000b','7f100000-0000-4000-8000-00000000000b','profissional'),
 ('S','7f000000-0000-4000-8000-00000000000d','7f100000-0000-4000-8000-00000000000d','profissional'),
 ('F','7f000000-0000-4000-8000-00000000000f','7f100000-0000-4000-8000-00000000000f','financeiro'),
 ('M','7f000000-0000-4000-8000-0000000000e1','7f100000-0000-4000-8000-0000000000e1','familia');
grant select on tf_ator to authenticated;

insert into auth.users(id,email,email_confirmed_at,aud,role)
 select id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated' from tf_ator;
insert into auth.sessions(id,user_id) select sid,id from tf_ator;
insert into public.usuario(id,perfil) select id,perfil from tf_ator;
insert into auth.identities(provider_id,user_id,identity_data,provider)
 select 'g-'||id,id,jsonb_build_object('sub','g-'||id,'email',id::text||'@example.test','email_verified',true,
  'custom_claims',jsonb_build_object('hd','example.test')),'google' from tf_ator where perfil<>'familia';
insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,subject_google,motivo_cifrado,criada_em,vinculada_em)
 select ('7f200000'||substr(id::text,9))::uuid,pg_temp.tf_env(),md5(id::text),perfil,'google_workspace','vinculada',id,'g-'||id,pg_temp.tf_env(),now()-interval '1 minute',now()
 from tf_ator where perfil<>'familia';
insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo)
 select sid,id,('7f200000'||substr(id::text,9))::uuid,1,'google_workspace' from tf_ator where perfil<>'familia';
insert into identidade.sessao(session_id,usuario_id,metodo) select sid,id,'familia' from tf_ator where perfil='familia';

insert into operacao.lote_teste(id,identificacao,responsavel_usuario_id)
 values('7f500000-0000-4000-8000-000000000001','lote-tf','7f000000-0000-4000-8000-00000000000a');
insert into operacao.configuracao_lote_teste(lote_teste_id) values('7f500000-0000-4000-8000-000000000001') on conflict do nothing;
set local session_replication_role = replica;
insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id) values
 ('7f300000-0000-4000-8000-000000000001',pg_temp.tf_env(),'7f000000-0000-4000-8000-00000000000a'),
 ('7f300000-0000-4000-8000-000000000002',pg_temp.tf_env(),'7f000000-0000-4000-8000-00000000000a');
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
 select gen_random_uuid(),'7f300000-0000-4000-8000-000000000001',id,'7f000000-0000-4000-8000-00000000000a',pg_temp.tf_env()
 from tf_ator where rotulo in ('C','P','M');
insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
 values(gen_random_uuid(),'7f300000-0000-4000-8000-000000000001',1,'ativo','7f000000-0000-4000-8000-00000000000c',
  gen_random_uuid(),'7f000000-0000-4000-8000-00000000000a');
set local session_replication_role = origin;

-- Sessão do ator no pedido (claims como o PostgREST as entrega).
create function pg_temp.tf_claims(r text) returns void language sql as $$
 select set_config('request.jwt.claims',jsonb_build_object('sub',a.id,'role','authenticated','session_id',a.sid,
  'amr',jsonb_build_array(jsonb_build_object('method',case when a.perfil='familia' then 'password' else 'oauth' end)))::text,true)::void
 from tf_ator a where a.rotulo=r $$;
-- Atestado da Edge com a chave fictícia, para o ator das claims atuais.
create function pg_temp.tf_assinar(e jsonb,acao text) returns jsonb language plpgsql as $$
declare entrada text:=e::text; d jsonb; texto text; mac text;
begin
 d:=jsonb_build_object('key_id','tf','usuario_id',auth.uid(),'session_id',auth.jwt()->>'session_id','request_id',e->>'request_id',
  'operacao',acao,'emitido_em',clock_timestamp()-interval '1 second','expira_em',clock_timestamp()+interval '20 seconds',
  'digest_entrada',rtrim(translate(encode(extensions.digest(convert_to(entrada,'UTF8'),'sha256'),'base64'),'+/','-_'),'='));
 texto:=d::text;
 mac:=rtrim(translate(encode(extensions.hmac(convert_to('ffcmapp:atestado:v1:'||texto,'UTF8'),decode(repeat('7f',32),'hex'),'sha256'),'base64'),'+/','-_'),'=');
 return jsonb_build_object('entrada',e||jsonb_build_object('atestado',d||jsonb_build_object('mac',mac)),'entrada_canonica',entrada,'dados_canonicos',texto);
end $$;

-- Chamada de um bloco pela rota atual. Devolve {r: resposta|excecao, ev: eventos do request_id}.
create function pg_temp.tf_bloco(rot text, bloco text, caso uuid, extra jsonb default '{}') returns jsonb language plpgsql as $$
declare req uuid := gen_random_uuid(); sid uuid; r jsonb; t jsonb; e jsonb;
begin
 perform pg_temp.tf_claims(rot);
 select a.sid into sid from tf_ator a where a.rotulo=rot;
 e := jsonb_build_object('request_id',req,'paciente_id',caso)||extra;
 begin
  set local role authenticated;
  case bloco
   when 'retrato' then r := api.ficha_equipe_leitura(sid,req,caso,'retrato',pg_temp.tf_assinar(e,'api.ficha_equipe_retrato'));
   when 'relatos' then r := api.ficha_equipe_leitura(sid,req,caso,'relatos',pg_temp.tf_assinar(e,'api.ficha_equipe_relatos'));
   when 'etapa' then r := api.etapas_caso(sid,req,'consultar',jsonb_build_object('paciente_id',caso));
   when 'andamento' then r := api.etapas_caso(sid,req,'andamento',jsonb_build_object('paciente_id',caso));
   when 'vinculo' then r := api.confirmar_vinculo_paciente(sid,req,caso);
   when 'pendencias' then r := api.pendencia_operacao_privada(pg_temp.tf_assinar(e,'api.listar_pendencias'));
   when 'linha_tempo' then r := api.linha_tempo_operacao_privada(pg_temp.tf_assinar(e,'api.ler_linha_tempo'));
   when 'documentos' then r := api.documento_operacao_privada(pg_temp.tf_assinar(e,'api.ler_documentos'));
   when 'situacao' then r := api.consultar_paciente_edicao_privado(pg_temp.tf_assinar(e,'api.consultar_paciente_edicao'));
   when 'plano' then r := api.plano_cuidado_privado(pg_temp.tf_assinar(e||'{"limite":20,"cursor":null}','api.ler_plano_cuidado'));
   when 'rede' then r := api.rede_cuidado_privado(pg_temp.tf_assinar(e,'api.ler_rede_cuidado'));
   when 'tarefas' then r := api.ler_tarefas_cuidado_privado(pg_temp.tf_assinar(e,'api.ler_tarefas_cuidado'));
   when 'anamnese' then r := api.anamnese_privada(pg_temp.tf_assinar(e,'api.ler_anamnese'));
  end case;
  reset role;
 exception when others then
  reset role;
  r := jsonb_build_object('excecao',sqlstate,'mensagem',sqlerrm);
 end;
 select coalesce(jsonb_agg(ev.acao||':'||ev.resultado order by ev.acao, ev.resultado),'[]') into e
  from auditoria.evento ev where ev.request_id=req;
 return jsonb_build_object('r',r,'ev',e,'req',req);
end $$;

-- Resultado resumido: ok | negado | erro:<código ou sqlstate>.
create function pg_temp.tf_resumo(r jsonb) returns text language sql as $$
 select case
  when r ? 'excecao' then case when r->>'excecao'='42501' then 'negado' else 'excecao:'||(r->>'excecao') end
  when r->>'ok'='true' then 'ok'
  when r#>>'{erro,codigo}'='sem_permissao' or r->>'erro'='sem_permissao' then 'negado'
  when r ? 'erro' then 'erro:'||coalesce(r#>>'{erro,codigo}',r->>'erro')
  when r ? 'dados' or r ? 'etapa' or r ? 'paciente_id' then 'ok'
  else 'outro:'||left(r::text,80) end $$;

