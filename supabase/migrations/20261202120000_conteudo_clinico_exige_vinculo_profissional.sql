begin;
set local lock_timeout = '5s';
-- Profissional só alcança diário, saúde, contexto e rede de cuidado de caso com vínculo vigente.
--
-- Regra do solicitante (`docs/projeto/especificacoes-para-joao.md`, cenário da linha 58):
-- "Um profissional sem vínculo não obtém dados do paciente nem ao abrir seu endereço
-- diretamente. Um administrador ativo encontra o caso sem vínculo individual." Reafirmada pela
-- coordenação em 02/12/2026 ao tratar o achado do lote 5 da migração para Edge Functions.
--
-- O achado: nas quatro fatias, a policy SELECT do papel-dono em `cadastro.paciente` admite
-- `administrador` OU `profissional` só pela concessão de equipe e pela sessão. Não confere
-- `cadastro.acesso_paciente`. As funções dependem dessa visibilidade (`perform 1 from
-- cadastro.paciente ... [for update]` → `sem_permissao` auditado), e por isso um profissional
-- sem vínculo lia e gravava o conteúdo de qualquer paciente. O esquema de produção coletado em
-- 01/12/2026 (`supabase/referencia/producao/schema.sql`) tem as mesmas policies. A Netlify e
-- a Edge chamam as mesmas RPCs (D3), então o defeito vale para os dois runtimes.
--
-- A correção é uma policy RESTRICTIVE por papel, somada às permissivas existentes, sem
-- reescrever as funções nem as policies longas:
--   - administrador ativo: passa, como hoje (nenhuma mudança de alcance para ele);
--   - qualquer outro perfil: precisa de linha vigente em `cadastro.acesso_paciente` para o
--     paciente da linha. O familiar já exigia essa linha na permissiva do diário, e saúde,
--     contexto e rede não admitem familiar.
-- SELECT ... FOR UPDATE também aplica as policies SELECT, então leitura e escrita ficam
-- cobertas. Leitura de `acesso_paciente` fica restrita às próprias linhas, como no diário e
-- na anamnese.

grant select (usuario_id,paciente_id,revogada_em) on cadastro.acesso_paciente
 to ffcmapp_saude_owner, ffcmapp_contexto_cuidado_owner, ffcmapp_rede_cuidado_owner;

drop policy if exists saude_owner_acesso on cadastro.acesso_paciente;
create policy saude_owner_acesso on cadastro.acesso_paciente for select to ffcmapp_saude_owner
 using (usuario_id=(select auth_privado.uid()));
drop policy if exists contexto_owner_acesso on cadastro.acesso_paciente;
create policy contexto_owner_acesso on cadastro.acesso_paciente for select to ffcmapp_contexto_cuidado_owner
 using (usuario_id=(select auth_privado.uid()));
drop policy if exists rede_owner_acesso on cadastro.acesso_paciente;
create policy rede_owner_acesso on cadastro.acesso_paciente for select to ffcmapp_rede_cuidado_owner
 using (usuario_id=(select auth_privado.uid()));

drop policy if exists diario_owner_paciente_vinculo on cadastro.paciente;
create policy diario_owner_paciente_vinculo on cadastro.paciente as restrictive for select to ffcmapp_diario_owner using (
 exists(select 1 from public.usuario u where u.id=(select auth_privado.uid()) and u.ativo and u.perfil='administrador')
 or exists(select 1 from cadastro.acesso_paciente ap where ap.usuario_id=(select auth_privado.uid())
  and ap.paciente_id=cadastro.paciente.id and ap.revogada_em is null)
);
drop policy if exists saude_owner_paciente_vinculo on cadastro.paciente;
create policy saude_owner_paciente_vinculo on cadastro.paciente as restrictive for select to ffcmapp_saude_owner using (
 exists(select 1 from public.usuario u where u.id=(select auth_privado.uid()) and u.ativo and u.perfil='administrador')
 or exists(select 1 from cadastro.acesso_paciente ap where ap.usuario_id=(select auth_privado.uid())
  and ap.paciente_id=cadastro.paciente.id and ap.revogada_em is null)
);
drop policy if exists contexto_owner_paciente_vinculo on cadastro.paciente;
create policy contexto_owner_paciente_vinculo on cadastro.paciente as restrictive for select to ffcmapp_contexto_cuidado_owner using (
 exists(select 1 from public.usuario u where u.id=(select auth_privado.uid()) and u.ativo and u.perfil='administrador')
 or exists(select 1 from cadastro.acesso_paciente ap where ap.usuario_id=(select auth_privado.uid())
  and ap.paciente_id=cadastro.paciente.id and ap.revogada_em is null)
);
drop policy if exists rede_owner_paciente_vinculo on cadastro.paciente;
create policy rede_owner_paciente_vinculo on cadastro.paciente as restrictive for select to ffcmapp_rede_cuidado_owner using (
 exists(select 1 from public.usuario u where u.id=(select auth_privado.uid()) and u.ativo and u.perfil='administrador')
 or exists(select 1 from cadastro.acesso_paciente ap where ap.usuario_id=(select auth_privado.uid())
  and ap.paciente_id=cadastro.paciente.id and ap.revogada_em is null)
);

commit;
