-- RLS: contexto de acesso avaliado uma vez por instrução, não por linha (bff-lista, frente A2;
-- coordenação 06/12/2026).
--
-- 20 políticas FOR SELECT de `cadastro.paciente` (uma por owner de domínio) chamavam
-- `identidade.contexto_acesso_vigente(false)` direto no USING, 3 a 6 vezes cada. (As 8 políticas de
-- apoio da carteira já usavam `(select contexto_acesso_vigente(false) ->> …)` e ficam como estão.) Como a chamada não depende da linha, mas também não
-- vinha embrulhada num `(select …)`, o PostgreSQL revalidava a sessão inteira a cada linha lida
-- (~6 consultas, ~1–1,5 ms por linha). Com 200 casos fictícios, sobre o esquema de produção:
-- resumo da Carteira da Administradora 1.047 → 135 ms, enriquecimento do CM 1.232 → 71 ms.
--
-- Única mudança: cada `identidade.contexto_acesso_vigente(false)` dessas políticas vira
-- `(SELECT identidade.contexto_acesso_vigente(false) AS contexto)`, que o PostgreSQL avalia uma vez
-- por instrução (InitPlan). Mesma função, mesmos argumentos, mesmos predicados e papéis; a função
-- não lê a linha e, com `p_admitir = false`, só lê. Nenhuma outra política é tocada.
-- Janela: a decisão de contexto passa a valer para a instrução inteira. Uma sessão expirada ou
-- removida no Auth no meio de UMA instrução só é vista na instrução seguinte (antes, podia ser vista
-- na linha seguinte). As travas compartilhadas da função sobre sessão local, usuário e concessão
-- continuam até o fim da transação, e as políticas mantêm as próprias checagens de sessão por linha.
-- Reversão: o inverso da troca nas mesmas 20 políticas (`supabase/tests/rls_contexto_por_instrucao_producao.sql`
-- exercita a ida e a volta).
begin;
set local lock_timeout = '5s';
-- Expressões das políticas desparseadas com nomes totalmente qualificados e reaplicadas no mesmo
-- caminho de busca.
set local search_path = '';
create temporary table rls_contexto_alvo(esquema text, tabela text, politica text, chamadas int) on commit drop;
insert into rls_contexto_alvo values
  ('cadastro','paciente','anamnese_owner_paciente',3),
  ('cadastro','paciente','audio_transcricao_paciente',3),
  ('cadastro','paciente','carteira_nativa_paciente',3),
  ('cadastro','paciente','contexto_owner_paciente',3),
  ('cadastro','paciente','diario_owner_paciente',6),
  ('cadastro','paciente','documento_owner_paciente',3),
  ('cadastro','paciente','documento_owner_paciente_familiar',3),
  ('cadastro','paciente','encaminhamento_owner_paciente',3),
  ('cadastro','paciente','exportacao_paciente',3),
  ('cadastro','paciente','linha_tempo_leitura_paciente',6),
  ('cadastro','paciente','orientacao_owner_paciente',3),
  ('cadastro','paciente','orientacao_owner_paciente_familiar',3),
  ('cadastro','paciente','pendencia_owner_paciente',3),
  ('cadastro','paciente','plano_crise_owner_paciente',3),
  ('cadastro','paciente','plano_owner_paciente',3),
  ('cadastro','paciente','plano_owner_paciente_familiar',3),
  ('cadastro','paciente','rede_owner_paciente',3),
  ('cadastro','paciente','saude_owner_paciente',3),
  ('cadastro','paciente','tarefa_owner_paciente',3),
  ('cadastro','paciente','turno_owner_paciente',3);


do $$
declare
  chamada constant text := 'identidade.contexto_acesso_vigente(false)';
  embrulho constant text := '( SELECT identidade.contexto_acesso_vigente(false) AS contexto)';
  alvo record;
  pol record;
  novo text;
  feitas int := 0;
begin
  for alvo in select * from pg_temp.rls_contexto_alvo order by esquema, tabela, politica loop
    select p.qual, p.with_check, p.cmd into pol from pg_catalog.pg_policies p
      where p.schemaname = alvo.esquema and p.tablename = alvo.tabela and p.policyname = alvo.politica;
    if not found then raise exception 'RLS_CONTEXTO_POLITICA_AUSENTE %.%.%', alvo.esquema, alvo.tabela, alvo.politica; end if;
    if pol.cmd <> 'SELECT' or pol.with_check is not null
      or (pg_catalog.length(pol.qual) - pg_catalog.length(pg_catalog.replace(pol.qual, chamada, ''))) / pg_catalog.length(chamada) <> alvo.chamadas
      or pg_catalog.strpos(pol.qual, 'SELECT identidade.contexto_acesso_vigente') > 0
      or pol.qual ~ 'contexto_acesso_vigente\((?!false\))' then
      raise exception 'RLS_CONTEXTO_POLITICA_DIVERGENTE %.%.%', alvo.esquema, alvo.tabela, alvo.politica;
    end if;
    novo := pg_catalog.replace(pol.qual, chamada, embrulho);
    execute pg_catalog.format('alter policy %I on %I.%I using (%s)', alvo.politica, alvo.esquema, alvo.tabela, novo);
    feitas := feitas + 1;
  end loop;
  if feitas <> 20 then raise exception 'RLS_CONTEXTO_CONTAGEM %', feitas; end if;
  -- Nenhuma política do banco fica com a chamada direta: toda ocorrência está logo depois de um
  -- `SELECT` de subconsulta escalar (a forma nova, ou a `SELECT (… ->> …)` que as 8 políticas de apoio
  -- da carteira já usavam).
  if exists (select 1 from pg_catalog.pg_policies p,
      lateral (select coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '') as e) x
      where (select pg_catalog.count(*) from pg_catalog.regexp_matches(x.e, 'contexto_acesso_vigente\(', 'g'))
        <> (select pg_catalog.count(*) from pg_catalog.regexp_matches(x.e, 'SELECT \(?identidade\.contexto_acesso_vigente\(', 'g'))) then
    raise exception 'RLS_CONTEXTO_CHAMADA_DIRETA_RESTANTE';
  end if;
end $$;

commit;
