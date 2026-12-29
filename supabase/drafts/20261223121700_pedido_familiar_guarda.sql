-- Mesmo preflight de dados no rascunho e nos negativos da prova.
create or replace function pg_temp.pedido_guarda_reversao() returns void
language plpgsql set search_path='' set row_security=off as $$
begin
  if exists (select 1 from identidade.convite_familiar c join identidade.pedido_familiar p
      on c.id=p.id or c.acesso_preautorizado_id=p.acesso_id)
    or exists (select 1 from identidade.convite_familiar c join auditoria.evento e
      on e.objeto_id=c.id and e.paciente_id=c.paciente_id
      where e.tipo_objeto='pedido_familiar' and e.acao='pedido_familiar.aprovar' and e.resultado='permitido') then
    raise exception 'PEDIDO_CONVITE_PRESENTE' using errcode='P1171';
  end if;
  if exists (select 1 from identidade.pedido_familiar) or exists (select 1 from identidade.recibo_familiar) then
    raise exception 'PEDIDO_DADOS_PRESENTES' using errcode='P1172';
  end if;
end $$;
