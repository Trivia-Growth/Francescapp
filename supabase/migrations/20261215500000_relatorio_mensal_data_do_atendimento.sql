-- Item 35, defeito A3 (caderno v2, CM-08). O rascunho por IA do relatório à família dizia
-- "No dia 5 de dezembro" para um atendimento de 04/12 registrado em 05/12: a evolução entrava
-- no pacote pela data em que foi REGISTRADA (`diario_registro.criado_em`), e essa era a data
-- passada à IA. A data do atendimento já existe em claro na versão vigente
-- (`diario_registro_versao.aconteceu_em`, 12/11/2026, a mesma usada pela Linha do tempo).
--
-- Agora a evolução pertence ao mês e é datada pelo dia do atendimento (data civil, sem fuso).
-- Versão antiga sem `aconteceu_em` cai na data civil de São Paulo do registro, como antes.
-- Consequência intencional: um atendimento de 30/11 registrado em 01/12 entra em novembro.
-- O texto cifrado continua sendo a fonte de verdade do servidor ao montar o item.
--
-- O formato do pacote não muda (a função de borda valida com `.strict()`), então esta
-- migration e a função podem ir ao ar em qualquer ordem; a data enviada à IA passa a vir do
-- conteúdo decifrado (`data`) na função de borda.
--
-- Só substitui o corpo da função e acrescenta a coluna `aconteceu_em` (data, sem conteúdo
-- clínico) ao que o dono do relatório pode ler. Assinatura, dono e demais grants ficam como
-- em 20261214100000.

begin;

grant select (aconteceu_em) on cadastro.diario_registro_versao to ffcmapp_relatorio_mensal_owner;

select set_config('ffcmapp.a3_migrador', current_user, true);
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
    from cadastro.diario_registro r cross join ligadas
    cross join lateral (
      select x.id, x.versao, x.estado, x.audiencia, x.responde_registro_id, x.conteudo_cifrado,
        coalesce(x.aconteceu_em, (r.criado_em at time zone 'America/Sao_Paulo')::date) as aconteceu_em
      from cadastro.diario_registro_versao x where x.diario_registro_id = r.id
      order by x.versao desc limit 1
    ) v
    where r.paciente_id = p_paciente and r.tipo = 'evolucao_profissional'
      and 'ffcm.diario.ativo' = any(ligadas.chaves)
      and v.aconteceu_em >= p_competencia and v.aconteceu_em < (p_competencia + interval '1 month')::date
      and v.estado in ('publicado', 'retificado') and v.audiencia = 'equipe_e_familia'
      and v.responde_registro_id is null
    order by v.aconteceu_em, r.criado_em, r.id limit 120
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

select set_config('role', current_setting('ffcmapp.a3_migrador'), true);
revoke create on schema operacao from ffcmapp_relatorio_mensal_owner;

commit;
