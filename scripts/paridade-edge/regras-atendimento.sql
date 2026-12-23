-- [TESTE] Lote da pilha descartável para testar-regras-atendimento-supabase-local.sh.
-- A referência restaura o esquema sem as quatro linhas públicas do FR-041.
insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, descricao, exposicao)
values
  (gen_random_uuid(), 'ffcm.regras.funcionamento', '"[TESTE] Funcionamento"', 'texto', 'Funcionamento', null, 'publica'),
  (gen_random_uuid(), 'ffcm.regras.periodos', '"[TESTE] Períodos"', 'texto', 'Períodos', null, 'publica'),
  (gen_random_uuid(), 'ffcm.regras.canais', '"[TESTE] Canais"', 'texto', 'Canais', null, 'publica'),
  (gen_random_uuid(), 'ffcm.regras.diario', '"[TESTE] Diário"', 'texto', 'Diário', null, 'publica'),
  (gen_random_uuid(), 'ffcm.prova.interruptor_fixture', 'false', 'booleano',
   'Interruptor fictício da prova', 'Só existe para provar que exposicao=servidor não vaza.', 'servidor')
on conflict (chave) do nothing;
