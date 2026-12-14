-- [TESTE] Complemento da tela_ficha_fixture.sql. Mesmo psql e transação,
-- exclusivamente no slot descartável identificado pelo runner HTTP da 2A.
\set ON_ERROR_STOP on
\if :{?cadastro_relato_portal_http}
\else
do $$ begin raise exception '[TESTE] Use o runner HTTP da 2A.'; end $$;
\endif

insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
values (gen_random_uuid(),'ffcm.anamnese.ativa','true','booleano','[TESTE] Anamnese','servidor')
on conflict (chave) do update set valor='true';

insert into tf_ator values
 ('M2','7f000000-0000-4000-8000-0000000000e2','7f100000-0000-4000-8000-0000000000e2','familia');
insert into auth.users(id,email,email_confirmed_at,aud,role)
 select id,id::text||'@example.test',clock_timestamp(),'authenticated','authenticated' from tf_ator where rotulo='M2';
insert into auth.sessions(id,user_id,aal) select sid,id,'aal1' from tf_ator where rotulo='M2';
insert into public.usuario(id,perfil) select id,perfil from tf_ator where rotulo='M2';
insert into identidade.sessao(session_id,usuario_id,metodo)
 select sid,id,'familia' from tf_ator where rotulo='M2';
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
 select gen_random_uuid(),'7f300000-0000-4000-8000-000000000001',id,
   '7f000000-0000-4000-8000-00000000000a',pg_temp.tf_env() from tf_ator where rotulo='M2';

-- O segundo cookie usa esta sessão da mesma conta após encerrar a primeira.
insert into auth.sessions(id,user_id,aal)
values ('7f100000-0000-4000-8000-0000000000e3','7f000000-0000-4000-8000-0000000000e1','aal1');
insert into identidade.sessao(session_id,usuario_id,metodo)
values ('7f100000-0000-4000-8000-0000000000e3','7f000000-0000-4000-8000-0000000000e1','familia');
