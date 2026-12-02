-- RASCUNHO DE REVERSÃO de 20261202140000_coordenacao_plano_exige_vinculo_profissional.
-- Só com autorização do dono, como `postgres`, e somente se a correção causar regressão
-- confirmada. Reabre o defeito: profissional sem vínculo volta a ler e gravar encaminhamento,
-- orientação, plano de cuidado e plano de crise. Não toca nas policies permissivas nem nas
-- funções (a migration não as alterou), nem nas leituras de `acesso_paciente` que orientação e
-- plano já tinham antes (`*_owner_acesso_familiar`). Idempotente.
-- Provada no esquema de produção restaurado: fase C de
-- supabase/tests/coordenacao_plano_vinculo_producao_local.sql.
begin;
set local lock_timeout = '5s';
drop policy if exists encaminhamento_owner_paciente_vinculo on cadastro.paciente;
drop policy if exists orientacao_owner_paciente_vinculo on cadastro.paciente;
drop policy if exists plano_owner_paciente_vinculo on cadastro.paciente;
drop policy if exists plano_crise_owner_paciente_vinculo on cadastro.paciente;
drop policy if exists encaminhamento_owner_acesso on cadastro.acesso_paciente;
drop policy if exists plano_crise_owner_acesso on cadastro.acesso_paciente;
revoke select (usuario_id,paciente_id,revogada_em) on cadastro.acesso_paciente
 from ffcmapp_encaminhamento_owner, ffcmapp_plano_crise_owner;
commit;
