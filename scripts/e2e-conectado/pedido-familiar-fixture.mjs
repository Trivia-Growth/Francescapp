// Extensão exclusiva do lote plano. Nenhum pedido, recibo ou convite é semeado.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { paciente as casoPlano } from '../paridade-edge/plano-comum.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';
import { ambiente, criarFamilias, familiaB, P1, P2, sql } from './familia-dedicada-apoio.mjs';

function conferirPilha() {
  const slot = Number(process.env.FFCM_PILHA_SLOT);
  assert.ok([1, 2, 3, 4].includes(slot));
  const porta = 55421 + (slot - 1) * 20;
  assert.equal(ambiente.supabaseUrl, `http://127.0.0.1:${porta}`);
  assert.equal(ambiente.origem, `http://localhost:${porta + 6}`);
  assert.equal(ambiente.baseApi, `http://127.0.0.1:${porta + 5}`);
  assert.equal(ambiente.baseAuth, `http://127.0.0.1:${porta + 8}`);
  assert.ok(ambiente.temporario.split('/').at(-1).startsWith('rodar.'));
  assert.equal(process.env.FFCM_PILHA_DIR, `${ambiente.temporario}/pilha`);
  assert.ok(
    slot === 1
      ? ambiente.projeto === 'ffcmapp'
      : ambiente.projeto.startsWith('ffcmapp-') && ambiente.projeto.endsWith(`-s${slot}`),
  );
}

export async function preparar() {
  conferirPilha();
  const chave = (nome) =>
    new Uint8Array(
      Buffer.from(
        sql(`select decrypted_secret from vault.decrypted_secrets where name='${nome}'`),
        'base64',
      ),
    );
  const cifra = criarCifraAutenticada({
    keyIdAtiva: 'fixture-v1',
    chavesDeCifra: { 'fixture-v1': chave('ffcmapp.cifra.fixture-v1') },
    chaveHmac: chave('ffcmapp.cifra.fixture-hmac'),
  });
  const envelope = async (tabela, registro_id, campo, valor) =>
    JSON.stringify(await cifra.cifrar(valor, { tabela, registro_id, campo, formato: 1 }));
  const admin = pessoa(1);
  const cm = pessoa(2);
  const sub = pessoa(3);
  const emailEquipe = async (n) =>
    envelope(
      'identidade.concessao_equipe',
      pessoa(n).replace('10000000-', '30000000-'),
      'email',
      `pessoa-ficticia-${n}@example.test`,
    );
  const lote = randomUUID();
  const motivo = await envelope('identidade.acesso_gerenciado', lote, 'motivo', 'Prova fictícia');
  const nome = async (id, n) =>
    envelope('cadastro.paciente', id, 'nome', `Caso fictício ${n} [TESTE]`);
  sql(`begin;
 insert into operacao.lote_teste(id,identificacao,responsavel_usuario_id) values ('${lote}','pedido-familiar-117','${admin}');
 insert into operacao.configuracao_lote_teste(singleton,lote_teste_id) values(true,'${lote}')
 on conflict(singleton) do update set lote_teste_id=excluded.lote_teste_id;
 -- U2 também vê P31. Um único nome indecifrável invalida a página inteira da carteira.
 update cadastro.paciente set nome_cifrado='${await nome(casoPlano, 31)}' where id='${casoPlano}';
 insert into cadastro.paciente(id,nome_cifrado,criado_por_usuario_id) values
 ('${P1}','${await nome(P1, 1)}','${admin}'),('${P2}','${await nome(P2, 2)}','${admin}');
 insert into identidade.configuracao_sistema(id,chave,valor,tipo,rotulo,exposicao)
 select gen_random_uuid(),chave,'true','booleano','Prova fictícia','servidor'
 from unnest(array['ffcm.acessos.ativo','ffcm.pacientes.ativo','ffcm.cadastro.edicao_ativa',
 'ffcm.acesso_paciente.ativo','ffcm.acesso_paciente.barreira_ativa','ffcm.tarefas.ativas',
 'ffcm.tarefas.barreira_ativa','ffcm.portal_familia.ativo','ffcm.equipe.consulta_ativa','ffcm.equipe.vinculos_ativa']) chave
 on conflict(chave) do update set valor='true';
 update identidade.configuracao_sistema set valor='true' where chave='ffcm.convite_familiar.link_ativo';
 -- U3 já tem Auth fictício, sem concessão. U0 é profissional vigente sem vínculo.
 insert into auth.users(instance_id,id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,
 created_at,updated_at,confirmation_token,recovery_token,email_change_token_new,email_change,email_change_token_current,
 phone_change,phone_change_token,reauthentication_token)
 select instance_id,'${pessoa(0)}',aud,role,'pessoa-ficticia-0@example.test',now(),raw_app_meta_data,'{}',now(),now(),
 '','','','','','','','' from auth.users where id='${sub}';
 insert into auth.identities(provider_id,user_id,identity_data,provider,last_sign_in_at,created_at,updated_at)
 select 'google-'||id,id,jsonb_build_object('sub','google-'||id,'email_verified',true,'email',email,
 'custom_claims',jsonb_build_object('hd','example.test')),'google',now(),now(),now() from auth.users where id='${pessoa(0)}';
 insert into auth.sessions(id,user_id,created_at,updated_at,aal) values ('${sessao(0)}','${pessoa(0)}',now(),now(),'aal1');
 insert into public.usuario(id,perfil) values ('${sub}','profissional'),('${pessoa(0)}','profissional');
 insert into identidade.concessao_equipe(id,email_cifrado,email_hmac,perfil,metodo,estado,usuario_id,subject_google,motivo_cifrado,criada_em,vinculada_em)
 select replace(id::text,'10000000-','30000000-')::uuid,
 case when id='${sub}' then '${await emailEquipe(3)}'::jsonb else '${await emailEquipe(0)}'::jsonb end,identidade.email_auth_hmac_nativo(id),
 perfil,'google_workspace','vinculada',id,'google-'||id,'${motivo}',now()-interval '1 hour',now()
 from public.usuario where id in ('${sub}','${pessoa(0)}');
 insert into identidade.sessao(session_id,usuario_id,concessao_id,concessao_versao_admissao,metodo)
 select replace(usuario_id::text,'10000000-','20000000-')::uuid,usuario_id,id,versao,'google_workspace'
 from identidade.concessao_equipe where usuario_id in ('${sub}','${pessoa(0)}');
 commit;`);
  criarFamilias();
  for (const n of [2, 3]) {
    const op = randomUUID();
    const campo = (k, v) => envelope('identidade.acesso_gerenciado', op, k, v);
    sql(`insert into identidade.acesso_gerenciado(operacao_id,usuario_id,concessao_id,nome_cifrado,email_cifrado,
   motivo_cifrado,email_hmac,subject_google,funcao,metodo,estado,criado_por_usuario_id,chave_idempotencia,digest_idempotencia)
   select '${op}',usuario_id,id,'${await campo('nome', `CM fictício ${n}`)}',
   '${await campo('email', `pessoa-ficticia-${n}@example.test`)}','${await campo('motivo', 'Fixture fictícia')}',
   identidade.email_auth_hmac_nativo(usuario_id),subject_google,'case_manager','google_workspace','ativo',
   '${admin}','pedido-fixture-${op}',repeat('a',43) from identidade.concessao_equipe where usuario_id='${pessoa(n)}';`);
  }
  const ev = randomUUID();
  const troca = randomUUID();
  sql(`begin;
 insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
 select gen_random_uuid(),'${P1}',u,'${admin}','${motivo}' from unnest(array['${cm}','${sub}','${familiaB}','${pessoa(8)}','${pessoa(9)}']::uuid[]) u;
 insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
 select e,'${admin}','fixture','paciente','${P1}','permitido',gen_random_uuid() from unnest(array['${ev}','${troca}']::uuid[]) e;
 insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
 values(gen_random_uuid(),'${P1}',1,'ativo','${cm}','${ev}','${admin}');
 insert into cadastro.substituicao_case_manager(id,paciente_id,versao,responsavel_usuario_id,substituto_usuario_id,
 inicio,fim,motivo_cifrado,auditoria_id,registrada_por_usuario_id)
 values(gen_random_uuid(),'${P1}',1,'${cm}','${sub}',now()-interval '1 hour',now()+interval '1 hour','${motivo}','${troca}','${admin}');
 commit;`);
}
