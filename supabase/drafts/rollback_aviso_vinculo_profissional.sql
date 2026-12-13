-- Desativa a 3A e preserva o histórico imutável das marcas de leitura e a
-- aceitação do tipo no CHECK. As demais origens e as políticas existentes ficam intactas.
begin;
set local lock_timeout = '5s';

do $$
declare
  projecao text := pg_get_functiondef('cadastro.avisos_pessoa(uuid)'::regprocedure);
  operacao text := pg_get_functiondef('operacao.avisos_privada(jsonb)'::regprocedure);
begin
  projecao := regexp_replace(
    regexp_replace(projecao, '\n  -- inicio origem_aviso_vinculo.*?-- fim origem_aviso_vinculo', ''),
    '\n      -- inicio destino_aviso_vinculo.*?-- fim destino_aviso_vinculo', ''
  );
  if position('origem_aviso_vinculo' in projecao) > 0
    or position('destino_aviso_vinculo' in projecao) > 0 then
    raise exception 'REVERSAO_PROJECAO_AVISOS_DIVERGENTE';
  end if;
  execute projecao;
  execute replace(operacao, ', ' || quote_literal('vinculo_profissional'), '');
end $$;

drop policy if exists avisos_vinculo_config on identidade.configuracao_sistema;
revoke select (chave, tipo, valor) on identidade.configuracao_sistema from ffcmapp_avisos_owner;
drop policy if exists avisos_vinculo_atribuicao on cadastro.tarefa_atribuicao;
revoke select (paciente_id, tarefa_id, versao, responsavel_usuario_id)
  on cadastro.tarefa_atribuicao from ffcmapp_avisos_owner;
revoke select (id, concedido_em) on cadastro.acesso_paciente from ffcmapp_avisos_owner;
alter table cadastro.acesso_paciente drop column if exists projetar_aviso_vinculo;

commit;
