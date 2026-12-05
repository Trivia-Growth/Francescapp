-- CONSULTA SÓ DE LEITURA — preparação da conversão de 20261205100000_financeiro_perfil_proprio.
-- NÃO foi executada em produção. Rodar só com autorização do dono, em sessão somente leitura:
--   supabase db query --remote=<ref> --read-only -f supabase/drafts/impacto_financeiro_perfil_proprio.sql
--
-- A migration não converte nenhuma conta. Esta consulta lista quem o Administrador pode
-- converter pela tela "Quem vê o financeiro": concessão de profissional vinculada e marcada no
-- financeiro. `vinculos_vigentes` > 0 bloqueia a conversão até a Equipe do caso revogar os
-- vínculos; `marca_crise` bloqueia até a marca de crise ser retirada; conta de acesso
-- gerenciado não é convertível nesta fatia (o perfil vem de `funcao`). Lista também as contas
-- que já são `financeiro`. Só identificadores e contagens: nenhum nome, e-mail ou conteúdo.
select c.id as concessao_id, c.usuario_id, c.perfil, c.metodo, u.ativo,
  c.habilitado_financeiro as marca_financeira, c.habilitado_plano_crise as marca_crise,
  (select count(*) from cadastro.acesso_paciente a where a.usuario_id = c.usuario_id and a.revogada_em is null) as vinculos_vigentes,
  case
    when c.perfil = 'financeiro' then 'ja_convertida'
    when not u.ativo then 'conta_inativa'
    when c.habilitado_plano_crise then 'retirar_marca_de_crise'
    -- Conta de acesso gerenciado: a admissão deriva o perfil de `funcao`; a conversão recusa.
    when exists(select 1 from identidade.acesso_gerenciado g where g.usuario_id = c.usuario_id or g.concessao_id = c.id)
      then 'acesso_gerenciado_nao_convertivel'
    when exists(select 1 from cadastro.acesso_paciente a where a.usuario_id = c.usuario_id and a.revogada_em is null)
      then 'revogar_vinculos_antes'
    else 'pronta_para_converter'
  end as situacao
from identidade.concessao_equipe c
join public.usuario u on u.id = c.usuario_id
where c.estado = 'vinculada' and (c.habilitado_financeiro or c.perfil = 'financeiro')
order by situacao, c.usuario_id;
