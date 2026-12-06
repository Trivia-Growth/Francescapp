-- J11 · FR-109. O objetivo do plano entra no relatório de um mês pela versão que estava vigente
-- no FIM daquele mês (America/Sao_Paulo), não pela mais recente. Antes, um objetivo revisado
-- depois do mês saía do relatório dele (ou entrava com texto posterior). A visibilidade é avaliada
-- sobre essa versão: despublicado até o fim do mês fica fora; publicado no fim do mês entra, ainda
-- que depois tenha sido retirado. Objetivo cuja primeira versão é posterior ao mês não entra.
-- Só substitui o corpo da função; assinatura, grants e dono ficam como na 20261213200000
-- (a função pertence ao dono do relatório mensal, por isso a troca de papel).

begin;

select set_config('ffcmapp.j11_migrador', current_user, true);
grant ffcmapp_relatorio_mensal_owner to current_user with inherit false, set true granted by current_user;
grant create on schema operacao to ffcmapp_relatorio_mensal_owner;
set local role ffcmapp_relatorio_mensal_owner;

create or replace function operacao.pacote_relatorio_mensal(p_paciente uuid, p_competencia date)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with ligadas as (
    select array_agg(chave) as chaves from identidade.configuracao_sistema where valor = 'true'::jsonb
  ), periodo as (
    select (p_competencia::timestamp at time zone 'America/Sao_Paulo') as inicio,
      ((p_competencia + interval '1 month')::timestamp at time zone 'America/Sao_Paulo') as fim
  ), evolucoes as (
    select r.id as diario_registro_id, v.id as registro_id, v.versao, r.criado_em as instante,
      v.conteudo_cifrado as conteudo
    from cadastro.diario_registro r cross join periodo cross join ligadas
    cross join lateral (
      select x.id, x.versao, x.estado, x.audiencia, x.responde_registro_id, x.conteudo_cifrado
      from cadastro.diario_registro_versao x where x.diario_registro_id = r.id
      order by x.versao desc limit 1
    ) v
    where r.paciente_id = p_paciente and r.tipo = 'evolucao_profissional'
      and 'ffcm.diario.ativo' = any(ligadas.chaves)
      and r.criado_em >= periodo.inicio and r.criado_em < periodo.fim
      and v.estado in ('publicado', 'retificado') and v.audiencia = 'equipe_e_familia'
      and v.responde_registro_id is null
    order by r.criado_em, r.id limit 120
  ), turnos as (
    select t.id as turno_id, g.versao, t.aberto_em as instante, g.tipo_atividade, g.descricao
    from cadastro.turno t join cadastro.turno_registro g on g.turno_id = t.id
    cross join periodo cross join ligadas
    where t.paciente_id = p_paciente and g.compartilhar_com_familia
      and 'ffcm.turno.ativo' = any(ligadas.chaves)
      and t.aberto_em >= periodo.inicio and t.aberto_em < periodo.fim
    order by t.aberto_em, t.id limit 120
  ), objetivos as (
    -- O coração do relatório: objetivos do plano já publicados à família (vigente pública no fim do mês).
    select o.id as objetivo_id, v.id as registro_id, v.versao, v.criado_em as instante,
      v.conteudo_cifrado as conteudo
    from cadastro.objetivo_cuidado o cross join periodo cross join ligadas
    cross join lateral (
      select x.id, x.versao, x.visibilidade, x.conteudo_cifrado, x.criado_em
      from cadastro.objetivo_cuidado_versao x
      where x.objetivo_id = o.id and x.criado_em < periodo.fim
      order by x.versao desc limit 1
    ) v
    where o.paciente_id = p_paciente and v.visibilidade = 'publica'
      and 'ffcm.plano.ativo' = any(ligadas.chaves)
    order by o.id limit 30
  ), publicacoes as (
    select p.id, p.revisao_id, p.tipo, coalesce(p.inicio, p.publicado_em) as instante, p.conteudo
    from cadastro.portal_familia_publicacao p cross join periodo cross join ligadas
    where p.paciente_id = p_paciente and p.visivel and p.tipo in ('recado', 'compromisso')
      and 'ffcm.portal_familia.ativo' = any(ligadas.chaves)
      and coalesce(p.inicio, p.publicado_em) >= periodo.inicio
      and coalesce(p.inicio, p.publicado_em) < periodo.fim
    order by 4, p.id limit 120
  )
  select jsonb_build_object(
    'competencia', p_competencia,
    'evolucoes', coalesce((select jsonb_agg(to_jsonb(e) order by e.instante, e.diario_registro_id) from evolucoes e), '[]'),
    'turnos', coalesce((select jsonb_agg(to_jsonb(t) order by t.instante, t.turno_id) from turnos t), '[]'),
    'objetivos', coalesce((select jsonb_agg(to_jsonb(o) order by o.objetivo_id) from objetivos o), '[]'),
    'publicacoes', coalesce((select jsonb_agg(to_jsonb(p) order by p.instante, p.id) from publicacoes p), '[]')
  );
$$;

select set_config('role', current_setting('ffcmapp.j11_migrador'), true);
revoke create on schema operacao from ffcmapp_relatorio_mensal_owner;

commit;
