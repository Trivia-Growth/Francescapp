begin;
set local lock_timeout = '5s';
-- Profissional só alcança encaminhamento, orientação, plano de cuidado (inclusive a reserva da
-- composição) e plano de crise de caso com vínculo vigente.
--
-- Regra do dono (27/11/2026; `docs/projeto/especificacoes-para-joao.md`, cenário da linha 58):
-- profissional só acessa casos com `cadastro.acesso_paciente` vigente (`revogada_em is null`);
-- administrador ativo alcança todos. É a mesma correção de 20261202120000 (PR #154: diário,
-- saúde, contexto e rede), estendida aos quatro módulos que a auditoria de vínculo de 02/12/2026
-- encontrou com o mesmo defeito no esquema de produção coletado em 01/12/2026
-- (`supabase/referencia/producao/schema.sql`):
--
--   encaminhamento  `encaminhamento_owner_paciente` (L24461); RPC sem gate de vínculo
--   orientação      `orientacao_owner_paciente` (L24996); RPC só confere a trilha familiar (L3658)
--   plano           `plano_owner_paciente` (L25189); RPC só confere a trilha familiar (L4388);
--                   `operacao.plano_composicao_privada` reserva o caso sob o mesmo papel (L15163)
--   plano de crise  `plano_crise_owner_paciente` (L25140); RPC sem gate de vínculo
--
-- As funções dependem da visibilidade do papel-dono em `cadastro.paciente` (`perform 1 from
-- cadastro.paciente ... [for update|for key share]` → `sem_permissao` auditado), e as policies
-- das tabelas de cada módulo (`encaminhamento_select`, `orientacao_select`,
-- `plano_objetivo_select`, `plano_crise_owner_versao` e as de INSERT) também derivam dessa
-- visibilidade. Uma policy RESTRICTIVE por papel, somada às permissivas, fecha todos esses
-- caminhos de uma vez sem reescrever as funções; um gate textual nas RPCs seria redundante.
-- SELECT ... FOR UPDATE/KEY SHARE também aplica as policies SELECT.
--   - administrador ativo: passa, como hoje;
--   - qualquer outro perfil: precisa de linha vigente em `acesso_paciente` para o paciente.
--     A trilha familiar de orientação e plano já exigia essa linha; encaminhamento e plano de
--     crise não admitem família.
-- Fora deste recorte, por decisão de 02/12/2026: financeiro (exceção D1) e aprovação de
-- objetivo do plano (aprovador indicado) — ambas vão para o dono.
--
-- Orientação e plano já leem as próprias linhas vigentes de `acesso_paciente`
-- (`orientacao_owner_acesso_familiar`, `plano_owner_acesso_familiar`, com grant de coluna).
-- Encaminhamento e plano de crise ganham o mesmo, restrito às próprias linhas.
-- Reversão: supabase/drafts/rollback_vinculo_coordenacao_plano.sql. Impacto (só leitura):
-- supabase/drafts/impacto_vinculo_coordenacao_plano.sql. Nenhum dos dois roda sem o dono.

grant select (usuario_id,paciente_id,revogada_em) on cadastro.acesso_paciente
 to ffcmapp_encaminhamento_owner, ffcmapp_plano_crise_owner;

drop policy if exists encaminhamento_owner_acesso on cadastro.acesso_paciente;
create policy encaminhamento_owner_acesso on cadastro.acesso_paciente for select to ffcmapp_encaminhamento_owner
 using (usuario_id=(select auth_privado.uid()));
drop policy if exists plano_crise_owner_acesso on cadastro.acesso_paciente;
create policy plano_crise_owner_acesso on cadastro.acesso_paciente for select to ffcmapp_plano_crise_owner
 using (usuario_id=(select auth_privado.uid()));

drop policy if exists encaminhamento_owner_paciente_vinculo on cadastro.paciente;
create policy encaminhamento_owner_paciente_vinculo on cadastro.paciente as restrictive for select to ffcmapp_encaminhamento_owner using (
 exists(select 1 from public.usuario u where u.id=(select auth_privado.uid()) and u.ativo and u.perfil='administrador')
 or exists(select 1 from cadastro.acesso_paciente ap where ap.usuario_id=(select auth_privado.uid())
  and ap.paciente_id=cadastro.paciente.id and ap.revogada_em is null)
);
drop policy if exists orientacao_owner_paciente_vinculo on cadastro.paciente;
create policy orientacao_owner_paciente_vinculo on cadastro.paciente as restrictive for select to ffcmapp_orientacao_owner using (
 exists(select 1 from public.usuario u where u.id=(select auth_privado.uid()) and u.ativo and u.perfil='administrador')
 or exists(select 1 from cadastro.acesso_paciente ap where ap.usuario_id=(select auth_privado.uid())
  and ap.paciente_id=cadastro.paciente.id and ap.revogada_em is null)
);
drop policy if exists plano_owner_paciente_vinculo on cadastro.paciente;
create policy plano_owner_paciente_vinculo on cadastro.paciente as restrictive for select to ffcmapp_plano_owner using (
 exists(select 1 from public.usuario u where u.id=(select auth_privado.uid()) and u.ativo and u.perfil='administrador')
 or exists(select 1 from cadastro.acesso_paciente ap where ap.usuario_id=(select auth_privado.uid())
  and ap.paciente_id=cadastro.paciente.id and ap.revogada_em is null)
);
drop policy if exists plano_crise_owner_paciente_vinculo on cadastro.paciente;
create policy plano_crise_owner_paciente_vinculo on cadastro.paciente as restrictive for select to ffcmapp_plano_crise_owner using (
 exists(select 1 from public.usuario u where u.id=(select auth_privado.uid()) and u.ativo and u.perfil='administrador')
 or exists(select 1 from cadastro.acesso_paciente ap where ap.usuario_id=(select auth_privado.uid())
  and ap.paciente_id=cadastro.paciente.id and ap.revogada_em is null)
);

commit;
