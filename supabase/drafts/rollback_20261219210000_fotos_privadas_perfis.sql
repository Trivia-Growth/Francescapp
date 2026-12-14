-- RASCUNHO DE REVERSÃO de 20261219210000_fotos_privadas_perfis. Só com autorização do dono, como
-- `postgres`, e somente diante de regressão confirmada. Transação única explícita (begin/commit
-- abaixo): uma falha no meio não deixa o banco meio revertido. Repetir é seguro (tudo `if exists`).
-- Ordem na publicação: reverter primeiro o site (Netlify) e a Edge `api` (a Edge nova chama
-- `api.foto_perfil_privada`, que este arquivo apaga); depois este arquivo.
--
-- Perda de dado: as miniaturas cifradas de `identidade.foto_perfil` somem (as de equipe e as da
-- ficha). Por isso aborta se houver alguma foto vigente, a menos que a sessão declare a decisão do
-- dono: `set ffcm.reversao_fotos_perfis = 'descartar_fotos';`. Linhas já removidas (conteúdo nulo,
-- só a revisão) não contam. Os eventos `api.foto_perfil.*` de `auditoria.evento` ficam: não
-- carregam imagem e são a trilha de quem viu e alterou.
--
-- Bloqueios: as policies saem de `public.usuario`, `cadastro.paciente`,
-- `identidade.concessao_equipe` e `auditoria.evento`, o que pede bloqueio exclusivo breve nessas
-- tabelas. Com `lock_timeout` de 2 s a transação desiste inteira em vez de enfileirar o tráfego;
-- se desistir, repetir.
--
-- Ensaiada em scripts/testar-fotos-privadas-perfis-producao-local.sh: fotografia do catálogo antes
-- da migration, migration, prova, reversão recusada com foto vigente, reversão com descarte
-- declarado, repetição, catálogo idêntico ao de antes, reaplicação e prova de novo.
begin;
set local lock_timeout = '2s';

do $$ begin
  if to_regclass('identidade.foto_perfil') is not null then
    lock table identidade.foto_perfil in access exclusive mode;
    -- Sem RLS na contagem: se o papel não puder ver todas as linhas, a consulta falha em vez de
    -- contar zero e liberar o descarte.
    set local row_security = off;
    if current_setting('ffcm.reversao_fotos_perfis', true) is distinct from 'descartar_fotos'
      and exists(select 1 from identidade.foto_perfil where conteudo is not null) then
      raise exception 'FOTO_REVERSAO_COM_FOTOS'
        using hint = 'Há fotos vigentes. Só com decisão do dono: set ffcm.reversao_fotos_perfis = ''descartar_fotos'';';
    end if;
    set local row_security = on;
  end if;
  -- A RPC pertence ao papel da foto: para apagá-la e limpar os privilégios dele, o migrador
  -- assume o papel (a migration fez o mesmo e devolveu no fim; o papel some abaixo).
  if exists(select 1 from pg_roles where rolname = 'ffcmapp_foto_perfil_owner')
    and not pg_has_role(current_user, 'ffcmapp_foto_perfil_owner', 'SET') then
    execute format('grant ffcmapp_foto_perfil_owner to %I with inherit false, set true', current_user);
  end if;
end $$;

-- 1. RPC primeiro: corta o único caminho de leitura e escrita.
drop function if exists api.foto_perfil_privada(jsonb);

-- 2. Policies criadas em tabelas existentes (só alcançam o papel da foto).
drop policy if exists foto_perfil_usuario on public.usuario;
drop policy if exists foto_perfil_alvo_caso on cadastro.paciente;
drop policy if exists foto_perfil_alvo_equipe on identidade.concessao_equipe;
drop policy if exists foto_perfil_auditoria on auditoria.evento;

-- 3. Tabela (a policy dela e os grants de coluna saem junto).
drop table if exists identidade.foto_perfil;

-- 4. Privilégios que restam ao papel, revogados pelo mesmo concedente da migration, e o próprio
-- papel. Se sobrar qualquer privilégio, `drop role` falha e a transação desiste inteira.
do $$
declare migrador text := current_user; dono text; temporarios text[] := '{}';
begin
  if not exists(select 1 from pg_roles where rolname = 'ffcmapp_foto_perfil_owner') then return; end if;
  foreach dono in array array['ffcmapp_auth_nativo_owner', 'ffcmapp_atestado_verificador_owner'] loop
    if not pg_has_role(migrador, dono, 'SET') then
      execute format('grant %I to %I with inherit false, set true', dono, migrador);
      temporarios := array_append(temporarios, dono);
    end if;
  end loop;
  perform set_config('role', 'ffcmapp_auth_nativo_owner', true);
  revoke execute on function api.consultar_sessao_nativa(uuid) from ffcmapp_foto_perfil_owner;
  perform set_config('role', 'ffcmapp_atestado_verificador_owner', true);
  revoke execute on function identidade.verificar_assinatura_atestado(text,text,jsonb,jsonb,text)
    from ffcmapp_foto_perfil_owner;
  perform set_config('role', migrador, true);
  foreach dono in array temporarios loop
    execute format('revoke %I from %I', dono, migrador);
  end loop;

  revoke select (id, perfil) on public.usuario from ffcmapp_foto_perfil_owner;
  revoke select (id) on cadastro.paciente from ffcmapp_foto_perfil_owner;
  revoke select (usuario_id) on identidade.concessao_equipe from ffcmapp_foto_perfil_owner;
  revoke insert (id, ator_usuario_id, acao, tipo_objeto, objeto_id, resultado, request_id)
    on auditoria.evento from ffcmapp_foto_perfil_owner;
  revoke execute on function auth_privado.uid(), auth_privado.jwt() from ffcmapp_foto_perfil_owner;
  revoke usage, create on schema api from ffcmapp_foto_perfil_owner;
  revoke usage on schema public, identidade, cadastro, auditoria, auth_privado from ffcmapp_foto_perfil_owner;
  drop role ffcmapp_foto_perfil_owner;
end $$;

commit;
