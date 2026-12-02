-- CONSULTA SÓ DE LEITURA — impacto de 20261202150000_financeiro_e_aprovacao_exigem_vinculo.
-- NÃO foi executada em produção. Rodar só com autorização do dono, em sessão somente leitura:
--   supabase db query --remote=<ref> --read-only -f supabase/drafts/impacto_vinculo_financeiro_aprovacao.sql
--
-- Lista quem hoje é profissional e, sem vínculo vigente com o paciente no instante da escrita,
-- registrou ou retificou despesa (financeiro, exceção D1 revogada em 02/12/2026) ou aprovou
-- objetivo do plano. São as escritas que a correção passa a recusar. Diz também se a pessoa
-- tem vínculo vigente agora (se tiver, nada muda para ela daqui em diante).
-- Só identificadores, datas e contagens: nenhum conteúdo cifrado, nome ou e-mail.
-- Limites: o perfil é o atual (`public.usuario.perfil`); leituras (consulta de despesas,
-- comprovante) não deixam linha própria além da auditoria e não entram aqui.
with escrita as (
 select case when d.versao=1 then 'despesa_registro' else 'despesa_retificacao' end::text as modulo,
  d.autor_usuario_id as usuario_id, d.paciente_id, d.registrado_em as em
  from financeiro.despesa_lancamento d
 union all
 select 'objetivo_aprovacao', a.aprovador_usuario_id, o.paciente_id, a.aprovado_em
  from cadastro.objetivo_cuidado_aprovacao a
  join cadastro.objetivo_cuidado_versao v on v.id=a.registro_id
  join cadastro.objetivo_cuidado o on o.id=v.objetivo_id
), sem_vinculo as (
 select e.* from escrita e join public.usuario u on u.id=e.usuario_id and u.perfil='profissional'
 where not exists(select 1 from cadastro.acesso_paciente a where a.usuario_id=e.usuario_id and a.paciente_id=e.paciente_id
   and a.concedido_em<=e.em and (a.revogada_em is null or a.revogada_em>e.em))
)
select s.modulo, s.usuario_id, s.paciente_id, count(*) as escritas, min(s.em) as primeira, max(s.em) as ultima,
 exists(select 1 from cadastro.acesso_paciente a where a.usuario_id=s.usuario_id and a.paciente_id=s.paciente_id and a.revogada_em is null) as vinculo_vigente_agora
from sem_vinculo s
group by s.modulo, s.usuario_id, s.paciente_id
order by s.modulo, s.usuario_id, s.paciente_id;
