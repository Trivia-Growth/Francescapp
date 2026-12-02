-- Verificação no esquema restaurado da pilha local, com a fixture plano carregada.
begin;
do $$
declare
  papel text;
  relacao text;
begin
  foreach papel in array array['anon', 'authenticated'] loop
    foreach relacao in array array[
      'cadastro.objetivo_cuidado',
      'cadastro.objetivo_cuidado_versao',
      'cadastro.orientacao',
      'cadastro.orientacao_versao'
    ] loop
      if has_table_privilege(papel, relacao, 'SELECT') then
        raise exception 'A conta % ganhou acesso direto a %', papel, relacao;
      end if;
    end loop;
  end loop;
end $$;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"10000000-0000-4000-8000-000000000006","session_id":"20000000-0000-4000-8000-000000000006","role":"authenticated","amr":[{"method":"password"}]}',
  true
);
do $$
begin
  if api.consultar_sessao_nativa(gen_random_uuid())#>>'{usuario,perfil}' is distinct from 'familia' then
    raise exception 'A sessão familiar fictícia não chegou à autorização por caso';
  end if;
end $$;
rollback;
