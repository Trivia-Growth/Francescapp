-- Prova direta na cópia fictícia. As tabelas permanecem sob RLS e a API passa por RPC.
do $$
declare
  relacao regclass;
  perfil text;
begin
  foreach relacao in array array[
    'cadastro.turno'::regclass, 'cadastro.turno_execucao_registro'::regclass,
    'cadastro.ficha_plantao_rascunho'::regclass, 'financeiro.despesa_lancamento'::regclass,
    'identidade.acesso_gerenciado'::regclass
  ] loop
    if not (select relrowsecurity from pg_class where oid = relacao) then
      raise exception 'RLS ausente em %', relacao;
    end if;
    foreach perfil in array array['anon', 'authenticated'] loop
      if has_any_column_privilege(perfil, relacao, 'SELECT, INSERT, UPDATE, REFERENCES')
        or has_table_privilege(perfil, relacao, 'DELETE, TRUNCATE, TRIGGER') then
        raise exception 'Privilégio direto de % sobre %', perfil, relacao;
      end if;
    end loop;
  end loop;
end $$;
