-- Decisão do dono (07/12/2026): "Linha de base" (opcional, FR-117) e "Situação inicial"
-- (obrigatória) viram um campo só, "Situação inicial".
--
-- Objetivos do caso: o envelope é cifrado pela aplicação (AAD com registro e versão), então o
-- banco não lê nem reescreve o texto. A junção acontece na leitura
-- (`objetivoGravadoSchema` em packages/contracts/src/plano-cuidado.ts): situação inicial +
-- ' · Linha de base: ' + linha de base. Nenhuma versão gravada é alterada.
--
-- Modelos de plano (FR-119, sem dado de paciente, em claro): a sugestão "Linha de base
-- sugerida" passa a ser "Situação inicial sugerida". Cada modelo cuja última versão tem
-- `medida.linhaBase` em algum objetivo ganha UMA versão nova com o texto em `situacaoInicial`;
-- as versões anteriores ficam como estão, e o arquivamento e a revisão são preservados.
--
-- As versões novas não geram evento de auditoria (migração de dados, sem ator); este arquivo é o
-- registro. Publicação conjunta: os contratos estritos da Edge `api` e da web mudam junto com esta
-- migration (modelo com `situacaoInicial`, progresso com `situacaoInicial`).
--
-- Reversão: apagar as versões criadas aqui (última versão de cada modelo cujo objetivo tem
-- `situacaoInicial` e a anterior tem `medida.linhaBase`) devolve o estado anterior; os
-- contratos precisam voltar junto. Preparação local, sem operação remota.
begin;
set local lock_timeout = '5s';

-- A tabela força RLS até para a dona; a migração (dona) grava sem política própria e devolve
-- a força na mesma transação.
alter table cadastro.modelo_plano no force row level security;

insert into cadastro.modelo_plano (id, versao, conteudo, arquivado)
select u.id, u.versao + 1,
  jsonb_set(u.conteudo, '{objetivos}', (
    select jsonb_agg(case
      when o.objetivo->'medida' ? 'linhaBase' then
        (o.objetivo - 'medida')
        || jsonb_build_object('situacaoInicial', o.objetivo#>>'{medida,linhaBase}')
        || case when (o.objetivo->'medida') - 'linhaBase' = '{}'::jsonb then '{}'::jsonb
          else jsonb_build_object('medida', (o.objetivo->'medida') - 'linhaBase') end
      else o.objetivo end order by o.posicao)
    from jsonb_array_elements(u.conteudo->'objetivos') with ordinality o(objetivo, posicao))),
  u.arquivado
from (select distinct on (m.id) m.* from cadastro.modelo_plano m order by m.id, m.versao desc) u
where u.versao < 2147483646
  and exists (select 1 from jsonb_array_elements(u.conteudo->'objetivos') o(objetivo)
    where jsonb_typeof(o.objetivo->'medida') = 'object' and o.objetivo->'medida' ? 'linhaBase');

-- Conferência ainda sem a força: a dona enxerga todas as linhas mesmo sem BYPASSRLS.
do $$ begin
  if exists (
    select 1 from (select distinct on (m.id) m.* from cadastro.modelo_plano m order by m.id, m.versao desc) u
    cross join lateral jsonb_array_elements(u.conteudo->'objetivos') o(objetivo)
    where o.objetivo->'medida' ? 'linhaBase'
  ) then
    raise exception 'MODELO_PLANO_LINHA_BASE_RESTANTE';
  end if;
end $$;

alter table cadastro.modelo_plano force row level security;
commit;
