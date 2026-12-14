-- SÓ CONTAGEM, sem conteúdo, IDs ou nomes. Para o release de 20261219950000 (coordenação), como
-- `postgres` (sem RLS), antes e depois da migration; não escreve nada.
-- Registros do Diário cuja versão vigente é `equipe`, mas que já tiveram uma versão publicada
-- (não rascunho) `equipe_e_familia`: são os que a leitura familiar ainda mostra na versão anterior
-- (a RLS escolhe a última versão VISÍVEL). A migration impede novos; não corrige estes.
-- `com_familia_vinculada`: dos acima, quantos são de paciente com ao menos um vínculo familiar
-- vigente (os que de fato aparecem para alguém).
-- Sem ponto e vírgula final de propósito: a prova local (diario_retificacao_audiencia_producao.sql)
-- executa este mesmo texto como subconsulta.
with vigente as (
 select distinct on (v.diario_registro_id) v.diario_registro_id, v.versao, v.audiencia
 from cadastro.diario_registro_versao v
 order by v.diario_registro_id, v.versao desc
), restringidos as (
 select r.paciente_id
 from vigente u join cadastro.diario_registro r on r.id = u.diario_registro_id
 where u.audiencia = 'equipe'
  and exists (select 1 from cadastro.diario_registro_versao a
   where a.diario_registro_id = u.diario_registro_id and a.versao < u.versao
    and a.estado <> 'rascunho' and a.audiencia = 'equipe_e_familia')
)
select count(*) as restringidos,
 count(*) filter (where exists (select 1 from cadastro.acesso_paciente ap join public.usuario us on us.id = ap.usuario_id
  where ap.paciente_id = restringidos.paciente_id and ap.revogada_em is null and us.perfil = 'familia' and us.ativo)) as com_familia_vinculada
from restringidos
