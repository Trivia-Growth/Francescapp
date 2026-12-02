-- CONSULTA SÓ DE LEITURA — impacto de 20261202140000_coordenacao_plano_exige_vinculo_profissional.
-- NÃO foi executada em produção. Rodar só com autorização do dono, em sessão somente leitura:
--   supabase db query --remote=<ref> --read-only -f supabase/drafts/impacto_vinculo_coordenacao_plano.sql
--
-- Lista quem hoje é profissional e gravou em encaminhamento, orientação, plano de cuidado
-- (objetivo ou reserva da composição) ou plano de crise de um paciente com o qual NÃO tinha
-- vínculo vigente no instante da gravação. São as escritas que a correção passa a recusar.
-- Também diz se a pessoa tem vínculo vigente agora (se tiver, nada muda para ela daqui em diante).
-- Só identificadores e contagens: nenhum conteúdo cifrado, nome ou e-mail sai da consulta.
-- Limite: o perfil é o atual (`public.usuario.perfil`); quem era administrador na época e foi
-- rebaixado aparece como profissional. A reserva usa `operacao.reserva_plano` sem data própria:
-- conta como sem vínculo quando não há vínculo vigente agora nem histórico algum.
with escrita as (
 select 'encaminhamento'::text as modulo, v.criado_por_usuario_id as usuario_id, o.paciente_id, v.criado_em as em
  from cadastro.encaminhamento_versao v join cadastro.encaminhamento o on o.id=v.encaminhamento_id
 union all
 select 'orientacao', v.criado_por_usuario_id, o.paciente_id, v.criado_em
  from cadastro.orientacao_versao v join cadastro.orientacao o on o.id=v.orientacao_id
 union all
 select 'plano_objetivo', v.criado_por_usuario_id, o.paciente_id, v.criado_em
  from cadastro.objetivo_cuidado_versao v join cadastro.objetivo_cuidado o on o.id=v.objetivo_id
 union all
 select 'plano_crise', v.criado_por_usuario_id, v.paciente_id, v.criado_em
  from cadastro.plano_crise_versao v
), sem_vinculo as (
 select e.* from escrita e join public.usuario u on u.id=e.usuario_id and u.perfil='profissional'
 where not exists(select 1 from cadastro.acesso_paciente a where a.usuario_id=e.usuario_id and a.paciente_id=e.paciente_id
   and a.concedido_em<=e.em and (a.revogada_em is null or a.revogada_em>e.em))
 union all
 select 'plano_reserva', r.ator_usuario_id, r.paciente_reservado_id, null::timestamptz
  from operacao.reserva_plano r join public.usuario u on u.id=r.ator_usuario_id and u.perfil='profissional'
 where not exists(select 1 from cadastro.acesso_paciente a where a.usuario_id=r.ator_usuario_id and a.paciente_id=r.paciente_reservado_id)
)
select s.modulo, s.usuario_id, s.paciente_id, count(*) as gravacoes, min(s.em) as primeira, max(s.em) as ultima,
 exists(select 1 from cadastro.acesso_paciente a where a.usuario_id=s.usuario_id and a.paciente_id=s.paciente_id and a.revogada_em is null) as vinculo_vigente_agora
from sem_vinculo s
group by s.modulo, s.usuario_id, s.paciente_id
order by s.modulo, s.usuario_id, s.paciente_id;
